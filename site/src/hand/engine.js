// The hand: raw WebGL2, no library. A skinned mesh, one shadow map, and a
// fragment shader that draws it as banknote engraving: lines that hug the
// skin, stay a constant distance apart on screen, and swell with the light.
// It can be cut into nine slices, one per stage, and it only draws frames while it moves.
import handUrl from "./hand.bin?url";
import rig from "./rig.json";
import { buildMesh } from "./mesh.js";
import { POSES } from "./poses.js";

export const SLICES = 9;
const J = rig.joints.length;
const FOV = 0.42;
const EYE = 9;

const SKIN = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aJ; layout(location=3) in vec4 aW;
uniform mat4 uB[${J}]; uniform mat4 uM; uniform vec4 uSlice;
void skin(out vec3 p, out vec3 n){
  mat4 b = uB[int(aJ.x)]*aW.x + uB[int(aJ.y)]*aW.y + uB[int(aJ.z)]*aW.z + uB[int(aJ.w)]*aW.w;
  p = (b*vec4(aP,1.)).xyz; n = mat3(b)*aN;
  float c = cos(uSlice.y), s = sin(uSlice.y);
  mat3 t = mat3(c,0.,-s, 0.,1.,0., s,0.,c);
  p = t*p + vec3(uSlice.z, uSlice.x, 0.); n = t*n;
  p = (uM*vec4(p,1.)).xyz; n = normalize(mat3(uM)*n);
}`;
const VS = `#version 300 es
precision highp float;${SKIN}
uniform mat4 uVP; uniform mat4 uL;
out vec3 vR; out vec3 vN; out vec3 vP; out vec4 vS;
void main(){ vec3 p,n; skin(p,n); vR=aP; vN=n; vP=p; vS=uL*vec4(p,1.); gl_Position=uVP*vec4(p,1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vR; in vec3 vN; in vec3 vP; in vec4 vS; out vec4 o;
uniform sampler2DShadow uShadow; uniform vec3 uLight, uInk, uPaper, uCut; uniform vec2 uBand; uniform float uPitch, uFlip, uPrint, uGlass, uEye;
float line(float f, float width){
  float w = max(fwidth(f), 1e-6), lv = log2(w*uPitch), l = floor(lv), t = lv-l, k = exp2(-l);
  float u = f*k, id = floor(u+.5), d = abs(u-id), a = w*k;
  float h = width*.5*(mod(id,2.)>.5 ? 1.-t : 1.+.35*t);
  return smoothstep(h+a*.7, h-a*.7, d)*step(.002,h);
}
void main(){
  float s = (vR.y+1.)*${(SLICES / 2).toFixed(1)};
  if (s < uBand.x || s >= uBand.y) discard;
  vec3 n = normalize(vN), v = normalize(vec3(0.,0.,uEye)-vP);
  float f1 = dot(vR, vec3(.10,.90,.55)), f2 = dot(vR, vec3(.74,.42,-.5));
  if (uPrint > .5) {
    float press = smoothstep(-.16, .16, vP.z-uGlass)*smoothstep(.35,.85,n.z);
    float ink = line(f1, .16+.8*press)*smoothstep(.04,.2,press);
    if (ink < .02) discard;
    o = vec4(uCut, 1.)*ink; return;
  }
  bool inside = !gl_FrontFacing || vR.y < -.9985;
  if (inside) {
    float r = line(vR.x*.8+vR.z*.6, .16);
    o = vec4(mix(uCut, uCut*.62, r), 1.); return;
  }
  vec3 q = vS.xyz/vS.w*.5+.5; float sh = 0.;
  for (int i=0;i<4;i++) sh += texture(uShadow, vec3(q.xy+vec2(float(i&1)-.5, float(i>>1)-.5)*.0022, q.z-.004));
  sh *= .25;
  vec3 L = normalize(uLight-vP);
  float lam = max(dot(n,L),0.), wrap = max(dot(n,L)*.5+.5,0.);
  float rim = pow(1.-max(dot(n,v),0.), 3.);
  float spec = pow(max(dot(reflect(-L,n),v),0.), 18.);
  float lum = .015+.10*wrap*wrap + .80*pow(lam,1.25)*sh + .34*spec*sh + .30*rim*smoothstep(.0,.8,-n.x*.7+n.y*.5);
  lum = clamp(lum,0.,1.);
  float tone = mix(lum, 1.-lum, uFlip);
  float a = line(f1, .10+.84*tone);
  float b = line(f2, clamp((tone-.60)*1.7,0.,.62));
  float ink = max(a,b);
  float edge = smoothstep(.34,.16,dot(n,v));
  ink = max(ink, edge*.85*mix(1.,.9,uFlip));
  o = vec4(mix(uPaper, uInk, ink), 1.);
}`;
// The solid face of a cut: a quad on the slice's top plane, drawn only where the
// stencil says the ray went into the hand.
const CVS = `#version 300 es
precision highp float; uniform mat4 uM, uVP; uniform vec4 uSlice; uniform float uTop; out vec2 vQ;
void main(){ vec2 q = vec2(gl_VertexID&1, gl_VertexID>>1)*2.8-1.4; vQ=q;
  float c=cos(uSlice.y), s=sin(uSlice.y); vec3 p = mat3(c,0.,-s, 0.,1.,0., s,0.,c)*vec3(q.x,uTop,q.y)+vec3(uSlice.z,uSlice.x,0.);
  gl_Position = uVP*uM*vec4(p,1.); }`;
const CFS = `#version 300 es
precision highp float; in vec2 vQ; out vec4 o; uniform vec3 uCut; uniform float uPitch;
void main(){ float f=(vQ.x*.8+vQ.y*.6), w=fwidth(f), k=w*uPitch*1.25, u=f/k, d=abs(fract(u)-.5);
  o = vec4(mix(uCut, uCut*.66, smoothstep(.13+.1,.13-.02,d)), 1.); }`;
const DVS = `#version 300 es
precision highp float;${SKIN}
uniform mat4 uL; out float vY;
void main(){ vec3 p,n; skin(p,n); vY=aP.y; gl_Position=uL*vec4(p,1.); }`;
const DFS = `#version 300 es
precision highp float; in float vY; uniform vec2 uBand;
void main(){ float s=(vY+1.)*${(SLICES / 2).toFixed(1)}; if(s<uBand.x||s>=uBand.y) discard; }`;

// Column-major 4x4 helpers.
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
const mat = (r, p) => new Float32Array([r[0], r[1], r[2], 0, r[3], r[4], r[5], 0, r[6], r[7], r[8], 0, p[0], p[1], p[2], 1]);
const inv = (m) => { const o = new Float32Array(16); for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) o[c * 4 + r] = m[r * 4 + c]; for (let r = 0; r < 3; r++) o[12 + r] = -(m[r * 4] * m[12] + m[r * 4 + 1] * m[13] + m[r * 4 + 2] * m[14]); o[15] = 1; return o; };
const euler = (x, y, z) => { const [a, b, c, d, e, f] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)]; return [c * e, a * f + b * d * e, b * f - a * d * e, -c * f, a * e - b * d * f, b * e + a * d * f, d, -b * c, a * c]; };
const perspective = (fov, aspect, n, f) => { const t = 1 / Math.tan(fov / 2); return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); };
const ortho = (s, n, f) => new Float32Array([1 / s, 0, 0, 0, 0, 1 / s, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]);
function look(eye, at) {
  const z = eye.map((e, i) => e - at[i]); const lz = Math.hypot(...z); z.forEach((_, i) => (z[i] /= lz));
  const x = [z[2], 0, -z[0]]; const lx = Math.hypot(...x) || 1; x.forEach((_, i) => (x[i] /= lx));
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return inv(mat([...x, ...y, ...z], eye));
}

// The skeleton: bind matrices, parents, and local rests.
const bind = rig.joints.map((j) => mat(j.r, j.p));
const unbind = bind.map(inv);
const parent = rig.joints.map((j, i) => (i === 0 ? -1 : i === 1 ? 0 : /metacarpal/.test(j.name) ? 0 : i - 1));
const local = bind.map((b, i) => (parent[i] < 0 ? b : mul(unbind[parent[i]], b)));
// Pose slots: [joint, finger, segment]. Thumb bends at its first three joints, fingers at the knuckles.
const bends = [[1, 0, 0], [2, 0, 1], [3, 0, 2], ...[0, 1, 2, 3].flatMap((k) => [0, 1, 2].map((s) => [6 + k * 5 + s, k + 1, s]))];
const bendOf = Object.fromEntries(bends.map(([j, fi, s]) => [j, [fi, s]]));

function skeleton(pose, out) {
  const world = [];
  for (let i = 0; i < J; i++) {
    let m = local[i];
    const b = bendOf[i];
    if (b) {
      const o = b[0] * 5;
      const first = b[1] === 0;
      m = mul(m, mat(euler(-pose[o + b[1]], first ? pose[o + 3] : 0, first ? pose[o + 4] : 0), [0, 0, 0]));
    }
    world[i] = parent[i] < 0 ? m : mul(world[parent[i]], m);
    out.set(mul(world[i], unbind[i]), i * 16);
  }
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

// Everything that moves is one spring in a flat array, so a pose, a place and
// a cut all settle the same way and can be interrupted at any point.
const FIELDS = ["x", "y", "size", "rx", "ry", "rz", "z", "lx", "ly"];
const P0 = FIELDS.length;
const S0 = P0 + 25;
const COUNT = S0 + SLICES * 3;

// On a machine without a real GPU this throws, and the page shows its still prints instead of a slideshow.
export async function createHand(canvas, { still = false, software = false } = {}) {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true, stencil: true, premultipliedAlpha: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: !software });
  if (!gl) throw new Error("no WebGL2");
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "";
  if (!software && /swiftshader|llvmpipe|softpipe|basic render/i.test(card)) throw new Error("software renderer");
  const buffer = await (await fetch(handUrl)).arrayBuffer();
  const mesh = buildMesh(buffer, rig, SLICES);
  const main = program(gl, VS, FS);
  const depth = program(gl, DVS, DFS);
  const cap = program(gl, CVS, CFS);
  const none = gl.createVertexArray();

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
  [[3, 0], [3, 12], [4, 24], [4, 40]].forEach(([n, at], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 56, at); });
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.index, gl.STATIC_DRAW);

  const SM = 1024;
  const shadow = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shadow);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.enable(gl.DEPTH_TEST);

  const now = new Float32Array(COUNT), vel = new Float32Array(COUNT), goal = new Float32Array(COUNT), stiff = new Float32Array(COUNT).fill(90);
  goal[2] = now[2] = 1;
  const colour = { ink: [1, 1, 1], paper: [0, 0, 0], cut: [1, 0.3, 0.1], print: [0, 0, 0], flip: 0 };
  const bones = new Float32Array(J * 16);
  const pose = new Float32Array(25);
  let w = 1, h = 1, dpr = 1, frame = 0, last = 0, frames = 0, stopped = false, tick = null, slow = 0;

  function size() {
    dpr = Math.min(devicePixelRatio || 1, slow ? 1 : 2);
    w = canvas.clientWidth || 1; h = canvas.clientHeight || 1;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    wake();
  }

  // Cut faces: count surfaces below the cut without depth, then paint the plane where the count is not zero.
  function caps(M, VP, set) {
    gl.enable(gl.STENCIL_TEST);
    for (let i = 0; i < SLICES - 1; i++) {
      const o = S0 + i * 3;
      gl.useProgram(depth.p);
      gl.uniformMatrix4fv(depth.u.uL, false, VP);
      gl.uniform4f(depth.u.uSlice, now[o], now[o + 1], now[o + 2], 0); gl.uniform2f(depth.u.uBand, -9, i + 1);
      gl.bindVertexArray(vao);
      gl.colorMask(false, false, false, false); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
      gl.stencilFunc(gl.ALWAYS, 0, 255);
      gl.stencilOpSeparate(gl.BACK, gl.KEEP, gl.KEEP, gl.INCR_WRAP); gl.stencilOpSeparate(gl.FRONT, gl.KEEP, gl.KEEP, gl.DECR_WRAP);
      gl.drawElements(gl.TRIANGLES, mesh.upto[i], gl.UNSIGNED_SHORT, 0);
      gl.colorMask(true, true, true, true); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      gl.useProgram(cap.p);
      gl.uniformMatrix4fv(cap.u.uM, false, M); gl.uniformMatrix4fv(cap.u.uVP, false, VP);
      gl.uniform4f(cap.u.uSlice, now[o], now[o + 1], now[o + 2], 0); gl.uniform1f(cap.u.uTop, ((i + 1) / SLICES) * 2 - 1);
      gl.uniform3fv(cap.u.uCut, colour.cut); gl.uniform1f(cap.u.uPitch, set);
      gl.stencilFunc(gl.NOTEQUAL, 0, 255); gl.stencilOp(gl.ZERO, gl.ZERO, gl.ZERO);
      gl.bindVertexArray(none);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.STENCIL_TEST);
  }

  function slices(u, whole) {
    if (whole) {
      gl.uniform4f(u.uSlice, 0, 0, 0, 0); gl.uniform2f(u.uBand, -9, 99);
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
      return;
    }
    for (let i = 0; i < SLICES; i++) {
      const o = S0 + i * 3;
      gl.uniform4f(u.uSlice, now[o], now[o + 1], now[o + 2], 0);
      gl.uniform2f(u.uBand, i === 0 ? -9 : i, i === SLICES - 1 ? 99 : i + 1);
      gl.drawElements(gl.TRIANGLES, mesh.ranges[i][1], gl.UNSIGNED_SHORT, mesh.ranges[i][0] * 2);
    }
  }

  function draw({ print = false, bg = null } = {}) {
    // Screen pixels to world units at z = 0.
    const half = Math.tan(FOV / 2) * EYE, unit = (2 * half) / h;
    const scale = (now[2] * unit) / 2;
    const world = [(now[0] - w / 2) * unit, -(now[1] - h / 2) * unit, now[6]];
    const r = euler(now[3], now[4], now[5]);
    const M = mat(r.map((x) => x * scale), world);
    const VP = mul(perspective(FOV, w / h, 0.5, 40), look([0, 0, EYE], [0, 0, 0]));
    const light = [world[0] + (now[7] - 0.55) * scale * 3, world[1] + (now[8] + 0.95) * scale * 3, world[2] + scale * 3.4];
    const reach = scale * (1.5 + Math.abs(now[S0 + (SLICES - 1) * 3]));
    const L = mul(ortho(reach, 0.1, scale * 12), look(light, world));
    pose.set(now.subarray(P0, P0 + 25));
    if (tick) tick(pose, performance.now() / 1000);
    skeleton(pose, bones);
    let whole = true;
    for (let i = S0; i < COUNT; i++) if (Math.abs(now[i]) > 0.0008) { whole = false; break; }

    gl.bindVertexArray(vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, SM, SM);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(depth.p);
    gl.uniformMatrix4fv(depth.u.uB, false, bones); gl.uniformMatrix4fv(depth.u.uM, false, M); gl.uniformMatrix4fv(depth.u.uL, false, L);
    slices(depth.u, whole);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(...(bg || [0, 0, 0, 0]));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.useProgram(main.p);
    const u = main.u;
    gl.uniformMatrix4fv(u.uB, false, bones); gl.uniformMatrix4fv(u.uM, false, M); gl.uniformMatrix4fv(u.uL, false, L); gl.uniformMatrix4fv(u.uVP, false, VP);
    gl.uniform3fv(u.uLight, light); gl.uniform3fv(u.uInk, colour.ink); gl.uniform3fv(u.uPaper, colour.paper); gl.uniform3fv(u.uCut, print ? colour.print : colour.cut);
    gl.uniform1f(u.uFlip, colour.flip); gl.uniform1f(u.uEye, EYE); gl.uniform1f(u.uPrint, print ? 1 : 0);
    gl.uniform1f(u.uGlass, now[6]);
    gl.uniform1f(u.uPitch, Math.max(4.6, Math.min(9, now[2] / 100)) * dpr);
    slices(u, whole);
    if (!whole && !print) caps(M, VP, Math.max(4.6, Math.min(9, now[2] / 100)) * dpr);
    frames++;
  }

  // Semi-implicit springs in fixed steps; critically damped.
  function step(dt) {
    let moving = false;
    for (let i = 0; i < COUNT; i++) {
      const k = stiff[i], c = 2 * Math.sqrt(k) * (i >= S0 ? 0.62 : 0.9);
      vel[i] += (k * (goal[i] - now[i]) - c * vel[i]) * dt;
      now[i] += vel[i] * dt;
      const eps = i < 3 ? 0.05 : 0.0004;
      if (Math.abs(vel[i]) > eps * 4 || Math.abs(goal[i] - now[i]) > eps) moving = true;
      else { now[i] = goal[i]; vel[i] = 0; }
    }
    return moving;
  }

  let late = 0;
  function loop(t) {
    frame = 0;
    const gap = last ? t - last : 16;
    let dt = Math.min(0.12, gap / 1000);
    last = t;
    let moving = true;
    for (; dt > 0; dt -= 1 / 120) moving = step(Math.min(dt, 1 / 120));
    draw();
    // A machine that can't keep up drops to one pixel per pixel, once.
    late = gap > 40 && gap < 400 ? late + 1 : Math.max(0, late - 1);
    if (late > 12 && !slow) { slow = 1; size(); }
    if ((moving || tick) && !stopped) frame = requestAnimationFrame(loop);
    else last = 0;
  }
  function wake() { if (!frame && !stopped && !still) frame = requestAnimationFrame(loop); }

  const api = {
    // Set targets. Unknown keys are ignored; { snap: true } jumps there.
    set(t) {
      FIELDS.forEach((k, i) => { if (t[k] != null) goal[i] = t[k]; });
      if (t.pose) goal.set(typeof t.pose === "string" ? POSES[t.pose] : t.pose, P0);
      if (t.slices) t.slices.forEach((s, i) => goal.set(s, S0 + i * 3));
      if (t.stiff) stiff.fill(t.stiff);
      if (t.follow) stiff.fill(t.follow, 0, 3);
      if (t.colour) Object.assign(colour, t.colour);
      if ("tick" in t) tick = t.tick;
      if (t.snap) { now.set(goal); vel.fill(0); }
      if (still || t.freeze) { now.set(goal); vel.fill(0); draw(); } else wake();
    },
    kick(field, v) { vel[FIELDS.indexOf(field)] += v; wake(); },
    // The ink the palm leaves on the glass, as a picture the size of the canvas with the hand in
    // its middle, so the print is whole even when the hand itself is partly off screen.
    print() {
      const [x, y] = now;
      now[0] = w / 2; now[1] = h / 2;
      draw({ print: true });
      const c = document.createElement("canvas");
      c.width = canvas.width; c.height = canvas.height;
      c.getContext("2d").drawImage(canvas, 0, 0);
      now[0] = x; now[1] = y;
      draw();
      return { picture: c, w, h };
    },
    draw, size, wake,
    stop() { stopped = true; cancelAnimationFrame(frame); frame = 0; last = 0; },
    start() { stopped = false; wake(); },
    get frames() { return frames; },
    get moving() { return Boolean(frame); },
    get at() { return Object.fromEntries(FIELDS.map((k, i) => [k, now[i]])); },
  };
  size();
  return api;
}
