// Reads hand.bin and smooths it with two rounds of Loop subdivision, so the
// page downloads about 1,200 vertices and draws about 18,500.
const JOINTS = 25;
const D = 3 + JOINTS; // position, then one weight per joint

function loop(v, count, tris) {
  const edges = new Map();
  const near = Array.from({ length: count }, () => []);
  const rim = Array.from({ length: count }, () => []);
  for (let i = 0; i < tris.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tris[i + k], b = tris[i + ((k + 1) % 3)], c = tris[i + ((k + 2) % 3)];
      const key = a < b ? a * 65536 + b : b * 65536 + a;
      const e = edges.get(key);
      if (e) e.d = c;
      else { edges.set(key, { a, b, c, d: -1, id: 0 }); near[a].push(b); near[b].push(a); }
    }
  }
  for (const e of edges.values()) if (e.d < 0) { rim[e.a].push(e.b); rim[e.b].push(e.a); }
  const out = new Float32Array((count + edges.size) * D);
  const add = (o, i, w) => { for (let d = 0; d < D; d++) out[o * D + d] += v[i * D + d] * w; };
  for (let i = 0; i < count; i++) {
    const n = near[i].length;
    if (rim[i].length === 2) { add(i, i, 0.75); add(i, rim[i][0], 0.125); add(i, rim[i][1], 0.125); continue; }
    if (rim[i].length || n < 3) { add(i, i, 1); continue; }
    const beta = n === 3 ? 3 / 16 : 3 / (8 * n);
    add(i, i, 1 - n * beta);
    for (const j of near[i]) add(i, j, beta);
  }
  let next = count;
  for (const e of edges.values()) {
    e.id = next++;
    const w = e.d < 0 ? 0.5 : 0.375;
    add(e.id, e.a, w); add(e.id, e.b, w);
    if (e.d >= 0) { add(e.id, e.c, 0.125); add(e.id, e.d, 0.125); }
  }
  const id = (a, b) => edges.get(a < b ? a * 65536 + b : b * 65536 + a).id;
  const t = new Uint16Array(tris.length * 4);
  for (let i = 0, o = 0; i < tris.length; i += 3) {
    const a = tris[i], b = tris[i + 1], c = tris[i + 2], ab = id(a, b), bc = id(b, c), ca = id(c, a);
    for (const x of [a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca]) t[o++] = x;
  }
  return [out, next, t];
}

export function buildMesh(buffer, rig, slices) {
  const view = new DataView(buffer);
  let count = rig.vertices;
  let v = new Float32Array(count * D);
  for (let i = 0; i < count; i++) {
    const o = i * 16;
    for (let d = 0; d < 3; d++) v[i * D + d] = (view.getInt16(o + d * 2, true) / 32767) * rig.limit;
    for (let k = 0; k < 4; k++) v[i * D + 3 + view.getUint8(o + 8 + k)] += view.getUint8(o + 12 + k) / 255;
  }
  let tris = new Uint16Array(buffer.slice(count * 16));
  for (let n = 0; n < 2; n++) [v, count, tris] = loop(v, count, tris);

  // Close the wrist with a fan, so the hand is a solid and its cuts can be filled.
  {
    const next = new Map();
    const has = new Set();
    for (let i = 0; i < tris.length; i += 3) for (let k = 0; k < 3; k++) has.add(tris[i + k] * 65536 + tris[i + ((k + 1) % 3)]);
    for (const e of has) { const a = Math.floor(e / 65536), b = e % 65536; if (!has.has(b * 65536 + a)) next.set(b, a); }
    const grown = new Float32Array((count + 1) * D);
    grown.set(v);
    for (const i of next.keys()) for (let d = 0; d < D; d++) grown[count * D + d] += v[i * D + d] / next.size;
    const fan = [...next].flatMap(([a, b]) => [a, b, count]);
    const all = new Uint16Array(tris.length + fan.length);
    all.set(tris); all.set(fan, tris.length);
    v = grown; tris = all; count += 1;
  }

  // Lowest triangles first, so "everything below cut n" is one range from the start.
  const rank = (i) => Math.min(v[tris[i * 3] * D + 1], v[tris[i * 3 + 1] * D + 1], v[tris[i * 3 + 2] * D + 1]);
  const order = Array.from({ length: tris.length / 3 }, (_, i) => [rank(i), i]).sort((a, b) => a[0] - b[0]);
  tris = Uint16Array.from(order.flatMap(([, i]) => [tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]]));
  const upto = Array.from({ length: slices }, (_, k) => {
    const cut = ((k + 1) / slices) * 2 - 1;
    const n = order.findIndex(([y]) => y > cut);
    return (n < 0 ? order.length : n) * 3;
  });

  const normal = new Float32Array(count * 3);
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i] * D, tris[i + 1] * D, tris[i + 2] * D];
    const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    for (let k = 0; k < 3; k++) { const o = tris[i + k] * 3; normal[o] += nx; normal[o + 1] += ny; normal[o + 2] += nz; }
  }

  // Interleaved: position, normal, four joints, four weights.
  const data = new Float32Array(count * 14);
  for (let i = 0; i < count; i++) {
    const o = i * 14;
    data.set(v.subarray(i * D, i * D + 3), o);
    const l = Math.hypot(normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]) || 1;
    for (let d = 0; d < 3; d++) data[o + 3 + d] = normal[i * 3 + d] / l;
    const top = [];
    for (let j = 0; j < JOINTS; j++) if (v[i * D + 3 + j] > 0) top.push([v[i * D + 3 + j], j]);
    top.sort((a, b) => b[0] - a[0]);
    top.length = Math.min(top.length, 4);
    const sum = top.reduce((s, t) => s + t[0], 0);
    top.forEach(([w, j], k) => { data[o + 6 + k] = j; data[o + 10 + k] = w / sum; });
  }

  // One index range per slice: the triangles that touch it.
  const buckets = Array.from({ length: slices }, () => []);
  const slice = (i) => Math.max(0, Math.min(slices - 1, Math.floor(((v[i * D + 1] + 1) / 2) * slices)));
  for (let i = 0; i < tris.length; i += 3) {
    const s = [slice(tris[i]), slice(tris[i + 1]), slice(tris[i + 2])];
    for (let k = Math.min(...s); k <= Math.max(...s); k++) buckets[k].push(tris[i], tris[i + 1], tris[i + 2]);
  }
  const ranges = [];
  let start = tris.length;
  for (const b of buckets) { ranges.push([start, b.length]); start += b.length; }
  const index = new Uint16Array(start);
  index.set(tris);
  buckets.forEach((b, k) => index.set(b, ranges[k][0]));
  return { data, index, count: tris.length, ranges, upto };
}
