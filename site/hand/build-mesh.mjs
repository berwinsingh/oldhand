#!/usr/bin/env node
// Turns the MIT-licensed WebXR generic hand (right.glb, see LICENSE) into the
// small binary the page loads: welded, and turned so the fingers point up (+y),
// the palm faces the viewer (+z), and the hand is two units tall. The page
// smooths it (src/hand/mesh.js). Run by hand after changing it: node hand/build-mesh.mjs
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const glb = readFileSync(path.join(here, "right.glb"));
const jsonLength = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength));
const bin = glb.subarray(28 + jsonLength);
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const READ = { 5121: ["readUInt8", 1], 5123: ["readUInt16LE", 2], 5125: ["readUInt32LE", 4], 5126: ["readFloatLE", 4] };

function accessor(i) {
  const a = gltf.accessors[i];
  const v = gltf.bufferViews[a.bufferView];
  const n = SIZE[a.type];
  const [fn, bytes] = READ[a.componentType];
  const stride = v.byteStride || n * bytes;
  const start = (v.byteOffset || 0) + (a.byteOffset || 0);
  return Array.from({ length: a.count }, (_, r) => Array.from({ length: n }, (_, c) => bin[fn](start + r * stride + c * bytes)));
}

const prim = gltf.meshes[0].primitives[0];
const skin = gltf.skins[0];
const pos = accessor(prim.attributes.POSITION);
const joints = accessor(prim.attributes.JOINTS_0);
const weights = accessor(prim.attributes.WEIGHTS_0);
const index = accessor(prim.indices).flat();
const J = skin.joints.length;

// Weld the UV seams: same position, one vertex.
const seen = new Map();
const verts = [];
const remap = pos.map((p, i) => {
  const key = p.map((x) => Math.round(x * 1e5)).join();
  if (!seen.has(key)) {
    seen.set(key, verts.length);
    const w = new Float64Array(J);
    joints[i].forEach((j, k) => { w[j] += weights[i][k]; });
    verts.push([...p, ...w]);
  }
  return seen.get(key);
});
const tris = [];
for (let i = 0; i < index.length; i += 3) {
  const t = [remap[index[i]], remap[index[i + 1]], remap[index[i + 2]]];
  if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) tris.push(t);
}

// Canonical axes from the joints.
const node = Object.fromEntries(gltf.nodes.map((n) => [n.name, n]));
const names = skin.joints.map((j) => gltf.nodes[j].name);
const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
const at = (n) => node[n].translation;
const Y = norm(sub(at("middle-finger-tip"), at("wrist")));
let X = sub(at("index-finger-phalanx-proximal"), at("pinky-finger-phalanx-proximal"));
X = norm(X.map((x, i) => x - dot(X, Y) * Y[i]));
const Z = cross(X, Y);
const axes = [X, Y, Z];
const ys = verts.map((v) => dot(v.slice(0, 3), Y));
const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
const scale = 2 / (hi - lo);
const mid = at("middle-finger-metacarpal");
const turn = (p) => [dot(sub(p, mid), X) * scale, (dot(p, Y) - lo) * scale - 1, dot(sub(p, mid), Z) * scale];

// Joint frames in the new axes: rotation matrix columns = joint x, y, z.
const quat = ([x, y, z, w]) => [
  [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
  [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
  [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
];
const rig = names.map((n) => ({
  name: n,
  p: turn(at(n)).map((x) => +x.toFixed(5)),
  r: quat(node[n].rotation).flatMap((c) => axes.map((a) => +dot(a, c).toFixed(5))),
}));

const P = verts.map((v) => turn(v.slice(0, 3)));

// 16 bytes a vertex: position 3 x int16 + pad, joints 4 x uint8, weights 4 x uint8.
const LIMIT = 1.4;
const vb = Buffer.alloc(verts.length * 16);
verts.forEach((v, i) => {
  const o = i * 16;
  P[i].forEach((x, d) => vb.writeInt16LE(Math.round((x / LIMIT) * 32767), o + d * 2));
  const top = v.slice(3).map((w, j) => [w, j]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const sum = top.reduce((s, [w]) => s + w, 0);
  const q = top.map(([w]) => Math.round((w / sum) * 255));
  q[0] += 255 - q.reduce((a, b) => a + b, 0);
  top.forEach(([, j], k) => { vb.writeUInt8(j, o + 8 + k); vb.writeUInt8(q[k], o + 12 + k); });
});
const ib = Buffer.alloc(tris.length * 6);
tris.flat().forEach((x, i) => ib.writeUInt16LE(x, i * 2));
const out = path.join(here, "..", "src", "hand");
writeFileSync(path.join(out, "hand.bin"), Buffer.concat([vb, ib]));
writeFileSync(path.join(out, "rig.json"), JSON.stringify({ vertices: verts.length, triangles: tris.length, limit: LIMIT, joints: rig }) + "\n");
const zs = P.map((p) => p[2]), xs = P.map((p) => p[0]);
console.log(`${verts.length} vertices, ${tris.length} triangles, ${vb.length + ib.length} bytes; x ${Math.min(...xs).toFixed(2)}..${Math.max(...xs).toFixed(2)} z ${Math.min(...zs).toFixed(2)}..${Math.max(...zs).toFixed(2)}`);
