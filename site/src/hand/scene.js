// The director: decides where the hand is and what it does. Every section that
// wants the hand has an empty [data-hand="name"] box; the hand flies to the box
// nearest the middle of the screen and takes that section's pose.
import { createHand, SLICES } from "./engine.js";
import { POSES } from "./poses.js";

const FLAT = Array.from({ length: SLICES }, () => [0, 0, 0]);
const TWIST = [0.5, -0.65, 0.8, -0.45, 0.6, -0.75, 0.5, -0.6, 0.7, -0.5];
const GAP = 0.085;

const ROLE = {
  hero: { pose: "open", rx: -0.02, ry: -0.4, rz: 0.05, lean: 1 },
  claim: { pose: "fist", rx: 0.08, ry: 0.28, rz: -0.08, lean: 0.5, grow: 1.15 },
  how: { pose: "open", rx: 0.52, ry: -0.5, rz: 0.04, lean: 0.35 },
  verdict: { pose: "drum", rx: -1, ry: 3.9, rz: 3.6, lean: 0.12, grow: 1.5 },
  install: { pose: "point", rx: 0.2, ry: -0.5, rz: 1.5, lean: 0.25, grow: 1.12 },
  foot: { pose: "thumb", rx: 0.1, ry: -0.7, rz: 1, lean: 0.5 },
};
// Where each fingertip sits across the hand, thumb first, for the ripple under the pointer.
const TIPS = [-0.7, -0.22, 0, 0.25, 0.46];

export function rgb(name) {
  const probe = document.createElement("i");
  probe.style.cssText = `color:var(${name});position:absolute`;
  document.body.append(probe);
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = getComputedStyle(probe).color;
  ctx.fillRect(0, 0, 1, 1);
  probe.remove();
  return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3).map((x) => x / 255);
}

// Ten cuts: the first `locked` are closed and straight, the rest hang apart, twisted.
export function cuts(locked) {
  const open = SLICES - locked;
  return FLAT.map((_, i) => {
    const n = Math.max(0, i - locked + 1);
    return [n * GAP - (open * GAP) / 2, i < locked ? 0 : TWIST[i], i < locked ? 0 : TWIST[i] * 0.05];
  });
}

export async function createScene(canvas, { onStage = () => {}, onLost = () => {}, quiet = false, software = false } = {}) {
  const hand = await createHand(canvas, { software });
  const state = { quiet, open: false, locked: 0, sealed: false, busy: false, turn: 0, px: 0.5, py: 0.5, near: false, role: null };
  hand.set({ colour: { ink: rgb("--hand-ink"), paper: rgb("--hand-paper"), cut: rgb("--hand-cut"), print: rgb("--hand-print") } });
  let slots = [];
  const find = () => { slots = [...document.querySelectorAll("[data-hand]")]; };
  find();

  function drum(pose, t) {
    const beat = (t / 1.25) % 1;
    for (let k = 0; k < 4; k++) {
      const at = beat - k * 0.095;
      const up = at > 0 && at < 0.26 ? Math.sin((at / 0.26) * Math.PI) : 0;
      const o = (4 - k) * 5;
      pose[o] -= up * 0.42;
      pose[o + 1] -= up * 0.12;
    }
  }

  function howProgress() {
    const el = document.getElementById("how-track");
    if (!el || state.quiet) return 0;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(1, -r.top / Math.max(1, r.height - innerHeight)));
  }

  function place() {
    if (state.busy) return;
    const mid = innerHeight / 2;
    let best = null, far = Infinity;
    for (const el of slots) {
      const r = el.getBoundingClientRect();
      const d = Math.max(0, r.top - mid, mid - r.bottom) + Math.abs((r.top + r.bottom) / 2 - mid) * 0.001;
      if (d < far) { far = d; best = [el, r]; }
    }
    if (!best) return;
    const [el, r] = best;
    const name = el.dataset.hand;
    const role = ROLE[name];
    const away = r.bottom < -innerHeight * 0.4 || r.top > innerHeight * 1.4;
    canvas.style.visibility = away || (name === "verdict" && state.sealed) ? "hidden" : "";
    if (away || (name === "verdict" && state.sealed)) { hand.set({ tick: null, freeze: true }); state.role = null; return; }

    const p = howProgress();
    const locked = p < 0.06 ? 0 : Math.min(SLICES, Math.floor(((p - 0.06) / 0.86) * SLICES) + 1);
    if (name === "how" && locked !== state.locked) { state.locked = locked; onStage(locked); }

    const lean = state.quiet ? 0 : role.lean;
    const dx = state.px - r.left - r.width / 2, dy = state.py - r.top - r.height / 2;
    const nx = Math.max(-1, Math.min(1, dx / innerWidth)) * lean, ny = Math.max(-1, Math.min(1, dy / innerHeight)) * lean;
    const pose = [...POSES[name === "hero" && !state.open ? "fist" : role.pose]];
    const size = Math.min(r.width * 1.25, r.height) * (innerWidth > 900 ? role.grow || 1 : name === "verdict" ? 1.2 : 1) * (name === "how" ? 0.98 - 0.027 * (SLICES - (state.quiet ? 0 : locked)) : 1);
    if (name === "hero" && state.open && state.near && !state.quiet) {
      const at = dx / (size / 2), reach = Math.abs(dy) / size < 0.75;
      if (reach) TIPS.forEach((tip, i) => { const g = Math.exp(-((at - tip) ** 2) / 0.018); pose[i * 5] += g * 0.5; pose[i * 5 + 1] += g * 0.55; pose[i * 5 + 2] += g * 0.3; });
    }
    const arrive = name !== state.role;
    state.role = name;
    hand.set({
      pose,
      x: r.left + r.width / 2, y: r.top + r.height / 2, size,
      rx: role.rx + ny * 0.5, ry: role.ry + nx * 0.95, rz: role.rz - nx * 0.08, z: 0,
      lx: nx * 1.6, ly: -ny * 1.4,
      slices: name === "how" ? cuts(state.quiet ? 0 : locked) : FLAT,
      tick: name === "verdict" && !state.quiet ? drum : null,
      stiff: arrive ? 60 : undefined, follow: arrive ? 90 : 260,
      freeze: state.quiet,
    });
  }

  // Slap the inside of the screen, leave the print. Resolves at the moment of contact,
  // or with null when unseal() or a newer slap overtook it.
  async function slap() {
    const turn = ++state.turn;
    const el = document.querySelector('[data-hand="verdict"]');
    const r = el.getBoundingClientRect();
    const size = Math.min(r.width * 1.2, r.height * 1.04);
    const x = r.left + r.width / 2, y = r.top + r.height * 0.5;
    const flat = { pose: "slap", rx: 0, ry: 0, rz: -0.12, x, y, slices: FLAT, tick: null, lx: 0, ly: 0 };
    canvas.style.visibility = "";
    if (state.quiet) {
      hand.set({ ...flat, size, z: 0, freeze: true });
    } else {
      state.busy = true;
      hand.set({ ...flat, size: size * 0.72, z: -1.5, stiff: 210 });
      await new Promise((ok) => setTimeout(ok, 430));
      if (turn !== state.turn) return null;
      hand.set({ size, z: 1.1, stiff: 900 });
      await new Promise((ok) => setTimeout(ok, 120));
      if (turn !== state.turn) return null;
      hand.set({ snap: true });
    }
    const print = hand.print();
    state.sealed = true;
    state.busy = false;
    update();
    return { ...print, x, y };
  }

  let queued = 0;
  const update = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; place(); }); };
  const onMove = (e) => { if (e.pointerType === "touch") return; state.px = e.clientX; state.py = e.clientY; state.near = true; update(); };
  const onLeave = () => { state.near = false; state.px = innerWidth / 2; state.py = innerHeight / 2; update(); };
  const onSize = () => { hand.size(); find(); update(); };
  const onHide = () => (document.hidden ? hand.stop() : hand.start());
  addEventListener("scroll", update, { passive: true });
  addEventListener("resize", onSize);
  addEventListener("pointermove", onMove, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", onHide);
  canvas.addEventListener("webglcontextlost", onLost);
  const watch = new ResizeObserver(update);
  watch.observe(document.body);
  state.px = innerWidth / 2; state.py = innerHeight / 2;
  place();
  hand.set({ snap: true });

  return {
    hand, state, update, slap,
    open(yes = !state.open) { state.open = yes; if (yes && !state.quiet) hand.kick("ry", -2.2); update(); return yes; },
    unseal() { state.turn++; state.busy = false; state.sealed = false; update(); },
    quiet(yes) { state.quiet = yes; if (yes) state.open = true; update(); },
    destroy() {
      removeEventListener("scroll", update); removeEventListener("resize", onSize); removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave); document.removeEventListener("visibilitychange", onHide);
      canvas.removeEventListener("webglcontextlost", onLost);
      watch.disconnect(); hand.stop();
    },
  };
}
