// AcadXL — Helical path of a charged particle in a uniform magnetic field.
// Interactive metallic 3D (Three.js) + a 9:16 reel: top view shows the circle while
// the charge orbits; after one turn the camera tilts to the side to reveal the helix,
// with the radius r and pitch p labelled. Offline, self-contained.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';

// ---------- palette ----------
const COL = {
  field: 0x36E0FF, charge: 0xFFB02E, chargeNeg: 0x5AC8FF, trail: 0xFFD24A,
  perp: 0x7CF2B0, para: 0x9D8CFF, axis: 0x5a6b96, white: 0xEAF2FF,
  efield: 0xFF6B5C,   // electric field E (warm, contrasts the cyan B)
};

// ---------- helix parameters (world units) ----------
const R = 1.3;            // reel reference radius (across-B motion); marker geometry uses this
const PITCH = 0.95;       // reel reference rise along B per turn
let   Rlive = R;          // LIVE radius — driven by the interactive sliders; reel resets it to R
let   pitchCur = PITCH;   // LIVE pitch: reel morphs 0 → PITCH as it tilts; interactive sets it from physics
let   chiral = 1;         // +1 for +q, −1 for −q — mirrors the handedness / curl direction
const TURNS = 3;          // turns drawn in the reel
const PHI_MAX = 2 * Math.PI * TURNS + Math.PI / 2;   // reel: end at φ≡π/2 (clean side triangle)

// ---------- interactive scenarios ----------
// 'helix'  : uniform B only          → helix (constant pitch)
// 'epar'   : E parallel to B         → helix with pitch growing each turn (v∥ accelerates)
// 'ecross' : E perpendicular to B    → cycloid (from rest) / trochoid (variable v₀)
// 'free'   : FULL 3-D sandbox        → set B, E and v as arbitrary vectors (±, zero); the path
//            is integrated from the Lorentz force  a = (q/m)(E + v×B)  by RK4. Every classic
//            case (helix, anti-parallel, parabola, cycloid, straight drift) falls out of this.
let mode = 'helix';
const SC = 60;            // world units per metre (tuned so default helix radius ≈ 1.2)
const ME = 1.673e-27, QE = 1.602e-19;   // proton-like mass & charge magnitude
// turns / periods drawn in each interactive scenario (fuller diagrams)
const TURNS_I = { helix: 7, epar: 4, ecross: 4, free: 6 };
// v in 10^6 m/s, E in 10^6 V/m, v0 in 10^6 m/s; pace = playback speed multiplier.
// Free-mode vectors are controlled in POLAR form (stretch + rotate): a magnitude and two
// angles — tilt θ (from +y) and spin φ (azimuth in the xz-plane) — which reach EVERY direction
// (so "opposite direction" = a 180° angle). syncVec() derives the xyz components the integrator uses.
const params = { B: 1.0, v: 2.0, thetaDeg: 75, sign: 1, E: 1.0, v0: 0.0, fromRest: true, pace: 1.0,
  Bx: 0, By: 1, Bz: 0, Ex: 0, Ey: 0, Ez: 0, vx: 1.4, vy: 0.6, vz: 0,
  Bmag: 1, Bth: 0, Baz: 0, Emag: 0, Eth: 90, Eaz: 0, vmag: 1.5, vth: 70, vaz: 90, autofit: false, anchor: false };
const FREE_DEF = { Bmag: 1, Bth: 0, Baz: 0, Emag: 0, Eth: 90, Eaz: 0, vmag: 1.5, vth: 70, vaz: 90 };
const FREE_MAX = { B: 3, E: 0.3, v: 3 };                    // magnitude slider maxima
const spin = { B: false, E: false, v: false };             // per-vector auto-rotate flags
// build a vector (x,y,z) from magnitude + tilt θ (from +y) + spin φ (azimuth, z toward x)
function vecFromPolar(mag, thDeg, azDeg) {
  const th = thDeg * Math.PI / 180, az = azDeg * Math.PI / 180, s = Math.sin(th);
  return { x: mag * s * Math.sin(az), y: mag * Math.cos(th), z: mag * s * Math.cos(az) };
}
function syncVec() {                                         // polar → xyz the integrator reads
  const b = vecFromPolar(params.Bmag, params.Bth, params.Baz); params.Bx = b.x; params.By = b.y; params.Bz = b.z;
  const e = vecFromPolar(params.Emag, params.Eth, params.Eaz); params.Ex = e.x; params.Ey = e.y; params.Ez = e.z;
  const v = vecFromPolar(params.vmag, params.vth, params.vaz); params.vx = v.x; params.vy = v.y; params.vz = v.z;
}
let showFull = false;     // draw the entire path at once instead of tracing it
// per-scenario world-space coefficients, filled by recompute()
const geom = { R: R, w: 1, vpa: 0, a: 0, r0: 0.6, b: -0.6, vref: 1 };
let freePts = [];          // free-mode: RK4-integrated trajectory, world coords (filled by buildFreePath)

const phiMax = () => lessonActive ? PHI_MAX : 2 * Math.PI * TURNS_I[mode];
const yOf = phi => (pitchCur / (2 * Math.PI)) * phi;       // helix height along B (reel path)
function posOf(phi) {
  if (mode === 'free') {                                    // sample the integrated trajectory
    if (!freePts.length) return new THREE.Vector3();
    const u = Math.min(1, Math.max(0, phi / (2 * Math.PI * TURNS_I.free)));
    const f = u * (freePts.length - 1), i = Math.floor(f), t = f - i;
    const a = freePts[i], b = freePts[Math.min(i + 1, freePts.length - 1)];
    return a.clone().lerp(b, t);
  }
  if (mode === 'ecross') {                                  // crossed fields: cycloid / trochoid in the xy-plane
    const x = geom.r0 * phi + geom.b * Math.sin(phi);
    const y = chiral * (-geom.b * (1 - Math.cos(phi)));
    return new THREE.Vector3(x, y, 0);
  }
  if (mode === 'epar') {                                    // E ∥ B: circle in xz, accelerating drift along +y
    const t = phi / geom.w;
    const y = SC * (geom.vpa * t + 0.5 * geom.a * t * t);
    return new THREE.Vector3(geom.R * Math.cos(phi), y, chiral * geom.R * Math.sin(phi));
  }
  return new THREE.Vector3(Rlive * Math.cos(phi), yOf(phi), chiral * Rlive * Math.sin(phi)); // helix (reel uses this)
}

// ---------- Free mode: integrate the Lorentz force a = (q/m)(E + v×B) with RK4 ----------
// Works in SI (metres, seconds), then scales positions by SC into world units. q sign comes
// from the +q/−q toggle, so reversing the charge reverses the curl automatically.
function buildFreePath() {
  const q = params.sign * QE, m = ME;
  const B = new THREE.Vector3(params.Bx, params.By, params.Bz);                 // tesla
  const E = new THREE.Vector3(params.Ex, params.Ey, params.Ez).multiplyScalar(1e6); // V/m
  let   v = new THREE.Vector3(params.vx, params.vy, params.vz).multiplyScalar(1e6);  // m/s
  let   x = new THREE.Vector3(0, 0, 0);                                          // m
  const Bm = B.length(), Em = E.length(), vm = v.length();
  // pick a total integration time so the path is a sensible size on screen
  let T_total;
  if (Bm > 1e-9)      T_total = 6 * (2 * Math.PI * m / (QE * Bm));   // ~6 cyclotron turns
  else if (Em > 1e-9) T_total = Math.sqrt(2 * 0.08 * m / (QE * Em)); // accelerate ~0.08 m from rest
  else                T_total = 0.08 / Math.max(vm, 1e4);            // straight drift ~0.08 m
  const N = 1400, dt = T_total / N;
  const acc = vv => E.clone().add(vv.clone().cross(B)).multiplyScalar(q / m);
  // pass 1: integrate the trajectory in metres
  const ptsM = [];
  const mn = new THREE.Vector3(1e30, 1e30, 1e30), mx = new THREE.Vector3(-1e30, -1e30, -1e30);
  for (let i = 0; i <= N; i++) {
    ptsM.push(x.clone()); mn.min(x); mx.max(x);
    const k1v = acc(v),                                  k1x = v.clone();
    const k2v = acc(v.clone().addScaledVector(k1v, dt / 2)), k2x = v.clone().addScaledVector(k1v, dt / 2);
    const k3v = acc(v.clone().addScaledVector(k2v, dt / 2)), k3x = v.clone().addScaledVector(k2v, dt / 2);
    const k4v = acc(v.clone().addScaledVector(k3v, dt)),     k4x = v.clone().addScaledVector(k3v, dt);
    x.addScaledVector(k1x, dt / 6).addScaledVector(k2x, dt / 3).addScaledVector(k3x, dt / 3).addScaledVector(k4x, dt / 6);
    v.addScaledVector(k1v, dt / 6).addScaledVector(k2v, dt / 3).addScaledVector(k3v, dt / 3).addScaledVector(k4v, dt / 6);
  }
  // adaptive world scale: small paths keep the natural SC; large (drift-dominated) paths are
  // compressed so the whole shape always fits ~TARGET world units and never sails off-screen.
  const TARGET = 14, extM = Math.max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z, 1e-12);
  const scaleWorld = Math.min(SC, TARGET / extM);
  freePts = ptsM.map(p => p.clone().multiplyScalar(scaleWorld));
  // pass 2: velocity-arrow length reference = peak |dpos/dφ| in world units
  let vmaxPerRad = 1e-6; const dPhi = (2 * Math.PI * TURNS_I.free) / N;
  for (let i = 1; i <= N; i++) vmaxPerRad = Math.max(vmaxPerRad, freePts[i].distanceTo(freePts[i - 1]) / dPhi);
  geom.vref = vmaxPerRad;
  setGhost();                                             // refresh the faint full-path silhouette
}
// restart the free-mode trace from the start (called on user edits / randomize, NOT on auto-spin)
function restartTrace() {
  state.phi = showFull ? phiMax() : 0;
  if (!showFull) { playing = true; const b = $$('bPlay'); if (b) b.innerHTML = '⏸&nbsp;Pause'; }
}

// ---------- renderer / scene ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x141a30, 0.55));
const key = new THREE.DirectionalLight(0xffffff, 1.7);
key.position.set(5, 9, 7); key.castShadow = true;
key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004;
key.shadow.camera.near = 1; key.shadow.camera.far = 40;
key.shadow.camera.left = -8; key.shadow.camera.right = 8;
key.shadow.camera.top = 8; key.shadow.camera.bottom = -8;
scene.add(key);
const rim = new THREE.DirectionalLight(0x8fb0ff, 0.5); rim.position.set(-6, 3, -5); scene.add(rim);

const lineMats = [];   // every LineMaterial — keep their .resolution in sync
function setRes() {
  const w = renderer.domElement.width, h = renderer.domElement.height;
  lineMats.forEach(m => m.resolution.set(w, h));
}
function fatLine(points, color, width, opacity = 1) {
  const geo = new LineGeometry();
  geo.setPositions(points.flatMap(p => [p.x, p.y, p.z]));
  const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, dashed: false });
  lineMats.push(mat);
  const l = new Line2(geo, mat); l.computeLineDistances();
  return l;
}
// thick DOTTED/DASHED fat line (Line2 with screen-space width + world-space dashes)
function fatDashed(points, color, width, dashSize, gapSize, opacity = 1) {
  const geo = new LineGeometry();
  geo.setPositions(points.flatMap(p => [p.x, p.y, p.z]));
  const mat = new LineMaterial({ color, linewidth: width, transparent: true, opacity, dashed: true, dashSize, gapSize });
  lineMats.push(mat);
  const l = new Line2(geo, mat); l.computeLineDistances();
  return l;
}
// a THICK solid vector arrow (cylinder shaft + cone head), built unit-length along +Y.
// .setDirection(dir)/.setLength(len) drive it; .cone is the head (used for raycast picking).
function makeVecArrow(hex, shaftR = 0.06) {
  const grp = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.4,
    metalness: 0.35, roughness: 0.38, transparent: true });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, 1, 20), mat);
  shaft.geometry.translate(0, 0.5, 0);                 // base at origin, tip at +1
  const HEAD = 0.36, head = new THREE.Mesh(new THREE.ConeGeometry(shaftR * 2.7, HEAD, 24), mat);
  head.geometry.translate(0, HEAD / 2, 0);
  grp.add(shaft, head); grp.cone = head; grp.shaft = shaft; grp.mat = mat;
  grp.setDirection = dir => grp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  grp.setLength = len => { const sh = Math.max(0.001, len - HEAD); shaft.scale.set(1, sh, 1); head.position.set(0, sh, 0); };
  return grp;
}

// ---------- uniform B field: clean vertical arrows on a grid (round cones, no pentagon) ----------
const fieldGrp = new THREE.Group(); scene.add(fieldGrp);
const yB0 = -0.5, fieldLen = 11.0;   // tall enough to span the interactive 5-turn helix
// a proper vector arrow: thin shaft + a smooth 20-sided cone head (reads as an arrow from any
// angle — unlike ArrowHelper's 5-sided cone, which stares down the top view as a pentagon).
function fieldArrow(x, z, color, op) {
  const g = new THREE.Group();
  const shaftH = fieldLen * 0.85, headH = fieldLen * 0.15;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.02, 0.02, shaftH, 12),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op }));
  shaft.position.y = shaftH / 2;
  const head = new THREE.Mesh(
    new THREE.ConeGeometry(0.075, headH, 20),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: Math.min(1, op * 1.4) }));
  head.position.y = shaftH + headH / 2;
  g.add(shaft, head); g.position.set(x, yB0, z);
  return g;
}
for (const gx of [-1.85, 0, 1.85]) for (const gz of [-1.85, 0, 1.85]) {
  if (gx === 0 && gz === 0) continue;            // skip the centre arrow — it was the top-view "pentagon"
  fieldGrp.add(fieldArrow(gx, gz, COL.field, 0.32));
}
// the helix axis (the drift direction) — doubles as the central field line
const axisLine = fatLine([new THREE.Vector3(0, yB0, 0), new THREE.Vector3(0, yB0 + fieldLen, 0)],
  COL.field, 1.8, 0.5);
scene.add(axisLine);

// ---------- sprite label helper (bright fill + dark halo, always faces camera) ----------
function makeLabel(text, hex, scale = 0.62, italic = true) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `${italic ? 'italic ' : ''}bold 150px Georgia, "Times New Roman", serif`;
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(0,0,0,0.9)'; ctx.shadowBlur = 16;
  ctx.lineWidth = 16; ctx.strokeStyle = '#05070b'; ctx.strokeText(text, 128, 138);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#' + hex.toString(16).padStart(6, '0'); ctx.fillText(text, 128, 138);
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4; tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, opacity: 1 });
  const sp = new THREE.Sprite(mat); sp.scale.set(scale, scale, 1);
  return sp;
}
// velocity label: italic "v" + a subscript (⊥ / ∥) drawn in a sans font that actually
// carries those glyphs (no tofu), bright fill + dark halo, always faces the camera.
function velLabel(main, sub, hex) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 160;
  const ctx = cv.getContext('2d');
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const fill = '#' + hex.toString(16).padStart(6, '0');
  ctx.font = 'italic bold 112px Arial, Helvetica, sans-serif';
  const mw = ctx.measureText(main).width; const x0 = 46, y0 = 78;
  ctx.shadowColor = 'rgba(0,0,0,0.92)'; ctx.shadowBlur = 16;
  ctx.lineWidth = 14; ctx.strokeStyle = '#05070b'; ctx.strokeText(main, x0, y0);
  ctx.shadowBlur = 0; ctx.fillStyle = fill; ctx.fillText(main, x0, y0);
  if (sub) {
    ctx.font = 'bold 66px Arial, Helvetica, sans-serif';
    const sx = x0 + mw + 4, sy = y0 + 36;
    ctx.shadowColor = 'rgba(0,0,0,0.92)'; ctx.shadowBlur = 14;
    ctx.lineWidth = 11; ctx.strokeStyle = '#05070b'; ctx.strokeText(sub, sx, sy);
    ctx.shadowBlur = 0; ctx.fillStyle = fill; ctx.fillText(sub, sx, sy);
  }
  const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4; tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(0.62, 0.39, 1);
  return sp;
}
const bLabel = makeLabel('B', COL.field, 0.85, true);
bLabel.position.set(1.95, 5.35, 1.95); scene.add(bLabel);   // fixed (unchanged from the reel)

// ---------- extra field viz for the new scenarios (hidden until that mode is picked) ----------
// a simple vertical vector arrow (shaft + round head) at base (x,y0,z) of length len
function vArrow(x, y0, z, len, color, op = 0.6) {
  const g = new THREE.Group();
  const shaftH = len * 0.82, headH = len * 0.18;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, shaftH, 12),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op }));
  shaft.position.y = shaftH / 2;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.09, headH, 20),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: Math.min(1, op * 1.4) }));
  head.position.y = shaftH + headH / 2;
  g.add(shaft, head); g.position.set(x, y0, z);
  return g;
}
// a ⊗ symbol (B into the page): ring + diagonal cross, drawn on a canvas → no glyph/tofu risk
function crossSymbol(hex, scale = 0.5) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const c = cv.getContext('2d'); const col = '#' + hex.toString(16).padStart(6, '0');
  c.strokeStyle = col; c.lineWidth = 9; c.beginPath(); c.arc(64, 64, 44, 0, 2 * Math.PI); c.stroke();
  const d = 44 * Math.SQRT1_2; c.lineWidth = 8;
  c.beginPath(); c.moveTo(64 - d, 64 - d); c.lineTo(64 + d, 64 + d);
  c.moveTo(64 + d, 64 - d); c.lineTo(64 - d, 64 + d); c.stroke();
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.5, depthTest: false }));
  sp.scale.set(scale, scale, 1); return sp;
}

// E ∥ B : a few warm vertical E arrows alongside the cyan B arrows
const eParGrp = new THREE.Group(); eParGrp.visible = false; scene.add(eParGrp);
for (const gx of [-1.0, 1.0]) for (const gz of [-1.0, 1.0])
  eParGrp.add(vArrow(gx, yB0, gz, fieldLen, COL.efield, 0.5));
const ePLabel = makeLabel('E', COL.efield, 0.8, true); ePLabel.position.set(-1.7, 5.35, -1.7); eParGrp.add(ePLabel);

// E ⊥ B : B into the page (grid of ⊗ on z=0) + vertical E arrows (+y), shown face-on
const crossGrp = new THREE.Group(); crossGrp.visible = false; scene.add(crossGrp);
for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
  const s = crossSymbol(COL.field, 0.46); s.position.set(-1 + i * 2.2, -1.4 + j * 1.6, -0.4); crossGrp.add(s);
}
for (let i = 0; i < 7; i++) crossGrp.add(vArrow(-1 + i * 2.2, -1.9, 0, 4.6, COL.efield, 0.34));
const bCrossLabel = makeLabel('B', COL.field, 0.7, true); bCrossLabel.position.set(-1.8, 2.4, 0); crossGrp.add(bCrossLabel);
const eCrossLabel = makeLabel('E', COL.efield, 0.7, true); eCrossLabel.position.set(13.0, 2.6, 0); crossGrp.add(eCrossLabel);

// ---------- FREE mode: live B / E / v₀ vector arrows from the origin (the path's start) ----------
// They point in the actual chosen directions and their length tracks the magnitude, so the
// physics is read straight off the screen: B cyan, E warm, v₀ green. Hidden unless mode==='free'.
const freeFieldGrp = new THREE.Group(); freeFieldGrp.visible = false; scene.add(freeFieldGrp);
function mkVec(hex) { const a = makeVecArrow(hex, 0.06); a.visible = false; freeFieldGrp.add(a); return a; }
const arrB = mkVec(COL.field), arrE = mkVec(COL.efield), arrV0 = mkVec(0x7CF2B0);
const lblB = makeLabel('B', COL.field, 0.62), lblE = makeLabel('E', COL.efield, 0.62), lblV0 = velLabel('v', '0', 0x7CF2B0);
[lblB, lblE, lblV0].forEach(s => { s.visible = false; freeFieldGrp.add(s); });
// invisible but raycastable grab-handle at each arrow's tip (drag it to reorient + resize)
function mkTip() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 12),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthTest: false }));
  m.visible = false; freeFieldGrp.add(m); return m;
}
const tipB = mkTip(), tipE = mkTip(), tipV0 = mkTip();
// a small marker at the world origin — where the vectors emanate and the path begins
const originDot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 20),
  new THREE.MeshStandardMaterial({ color: 0xEAF2FF, emissive: 0xEAF2FF, emissiveIntensity: 0.7, metalness: 0.2, roughness: 0.4 }));
originDot.position.set(0, 0, 0); freeFieldGrp.add(originDot);
// dotted reference axes through the origin (shown in Free mode) — thick dashed Line2s + x/y/z labels
const axesGrp = new THREE.Group(); axesGrp.visible = false; scene.add(axesGrp);
let axesOn = true;
const AXL = 8;                                            // half-length of each axis
function addAxis(dir, hex, lab) {
  const a = dir.clone().multiplyScalar(-AXL), b = dir.clone().multiplyScalar(AXL);
  axesGrp.add(fatDashed([a, b], hex, 2.6, 0.16, 0.16, 0.65));
  const L = makeLabel(lab, hex, 0.42, true); L.position.copy(dir.clone().multiplyScalar(AXL + 0.45)); axesGrp.add(L);
}
addAxis(new THREE.Vector3(1, 0, 0), 0xE08B8B, 'x');
addAxis(new THREE.Vector3(0, 1, 0), 0x8BE0A8, 'y');
addAxis(new THREE.Vector3(0, 0, 1), 0x8BA8E0, 'z');
// per-vector arrow geometry: base length 0.8 + magnitude·wpu, capped at maxLen; keep the
// inverse handy so a dragged tip maps screen distance → magnitude. max = slider maximum.
const ARRMAP = {
  B: { arr: arrB, lbl: lblB, tip: tipB, comp: ['Bx', 'By', 'Bz'], wpu: 2.1, maxLen: 7,   max: 3 },
  E: { arr: arrE, lbl: lblE, tip: tipE, comp: ['Ex', 'Ey', 'Ez'], wpu: 14,  maxLen: 6,   max: 0.3 },
  v: { arr: arrV0, lbl: lblV0, tip: tipV0, comp: ['vx', 'vy', 'vz'], wpu: 1.4, maxLen: 6.5, max: 3 },
};
function setFreeArrow(k) {
  const c = ARRMAP[k];
  const vec = new THREE.Vector3(params[c.comp[0]], params[c.comp[1]], params[c.comp[2]]);
  const m = vec.length();
  if (m < 1e-6) { c.arr.visible = false; c.lbl.visible = false; c.tip.visible = false; return; }
  const len = Math.min(c.maxLen, 0.8 + m * c.wpu), dir = vec.clone().normalize();
  c.arr.visible = true; c.arr.position.set(0, 0, 0);
  c.arr.setDirection(dir);
  c.arr.setLength(len);
  c.lbl.visible = true; c.lbl.position.copy(dir.clone().multiplyScalar(len + 0.3));
  c.tip.visible = true; c.tip.position.copy(dir.clone().multiplyScalar(len));
}
function updateFreeArrows() { setFreeArrow('B'); setFreeArrow('E'); setFreeArrow('v'); }

// ---------- the charged particle (+q) ----------
const charge = new THREE.Mesh(
  new THREE.SphereGeometry(0.17, 40, 40),
  new THREE.MeshStandardMaterial({ color: COL.charge, metalness: 0.3, roughness: 0.32,
    emissive: COL.charge, emissiveIntensity: 0.55 }));
charge.castShadow = true; scene.add(charge);
// glow halo
const glowCv = document.createElement('canvas'); glowCv.width = glowCv.height = 128;
{ const g = glowCv.getContext('2d'); const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(255,200,90,0.9)'); rg.addColorStop(0.4, 'rgba(255,170,60,0.35)');
  rg.addColorStop(1, 'rgba(255,160,50,0)'); g.fillStyle = rg; g.fillRect(0, 0, 128, 128); }
const glow = new THREE.Sprite(new THREE.SpriteMaterial({
  map: new THREE.CanvasTexture(glowCv), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
glow.scale.set(1.25, 1.25, 1); scene.add(glow);
// the charge sign on the particle ("+" or "−"); swapped by setChargeSign()
const plusPos = makeLabel('+', COL.white, 0.25, false); scene.add(plusPos);
const plusNeg = makeLabel('–', COL.white, 0.34, false); plusNeg.visible = false; scene.add(plusNeg);
let plus = plusPos;

// ---------- velocity & its components: v⊥ (across B → circle), v∥ (along B → drift), v (resultant) ----------
const velGrp = new THREE.Group(); velGrp.visible = false; scene.add(velGrp);
const VPERP_LEN = 1.15, VPARA_MAX = 0.95;
function mkVel(hex) {
  const a = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, hex, 0.28, 0.16);
  a.line.material.transparent = true; a.cone.material.transparent = true; a.visible = false;
  velGrp.add(a); return a;
}
const velPerpArr = mkVel(COL.perp), velParaArr = mkVel(COL.para), velTotArr = mkVel(COL.white);
const lblPerp = velLabel('v', '⊥', COL.perp), lblPara = velLabel('v', '∥', COL.para), lblTot = velLabel('v', '', COL.white);
[lblPerp, lblPara, lblTot].forEach(s => { s.visible = false; velGrp.add(s); });
const vel = { perp: false, para: false, tot: false };
function setVelArr(arr, origin, dir, len) {
  const ok = len > 0.03 && dir.lengthSq() > 1e-7; arr.visible = ok;
  if (!ok) return;
  arr.position.copy(origin); arr.setDirection(dir.clone().normalize());
  arr.setLength(len, Math.min(0.32, len * 0.4), Math.min(0.18, len * 0.32));
}
const velAt = phi => posOf(phi + 1e-3).sub(posOf(phi - 1e-3));   // ∝ velocity (numeric tangent), any mode
function updateVel() {
  // crossed fields: no v⊥/v∥ split — show only the total velocity vector. Its LENGTH tracks the
  // real (variable) speed: 0 at the cusps, up to 2·v_d at the top of each cycloid arch.
  if (!lessonActive && (mode === 'ecross' || mode === 'free')) {
    velGrp.visible = vel.tot;
    velPerpArr.visible = velParaArr.visible = lblPerp.visible = lblPara.visible = false;
    if (!vel.tot) return;
    const p = charge.position, vvec = velAt(state.phi);
    const speedPerRad = vvec.length() / 2e-3;              // |dpos/dφ| (world per rad)
    const len = mode === 'free'
      ? Math.min(2.6, speedPerRad / Math.max(geom.vref, 1e-3) * 2.0)  // scaled by the path's peak speed
      : Math.min(2.6, speedPerRad / Math.max(geom.r0, 1e-3) * 0.95);  // crossed: scaled by drift v_d
    const dir = vvec.clone().normalize();
    setVelArr(velTotArr, p, dir, len);                      // hidden automatically when len→0 (cusp)
    lblTot.visible = len > 0.05;
    if (lblTot.visible) lblTot.position.copy(p).addScaledVector(dir, len + 0.24).add(new THREE.Vector3(0, 0.12, 0));
    return;
  }
  const showAny = vel.perp || vel.para || vel.tot;
  velGrp.visible = showAny; if (!showAny) return;
  const p = charge.position, phi = state.phi;

  // ---- interactive: honest decomposition, lengths set by the angle θ only ----
  if (!lessonActive) {
    const th = params.thetaDeg * Math.PI / 180, VLEN = 1.5;
    const perpDir = new THREE.Vector3(-Math.sin(phi), 0, chiral * Math.cos(phi)).normalize(); // circle tangent
    const perpLen = VLEN * Math.sin(th), paraLen = VLEN * Math.cos(th);
    setVelArr(velPerpArr, p, perpDir, vel.perp ? perpLen : 0);
    lblPerp.visible = vel.perp;
    if (vel.perp) lblPerp.position.copy(p).addScaledVector(perpDir, perpLen + 0.26).add(new THREE.Vector3(0, 0.16, 0));
    setVelArr(velParaArr, p, new THREE.Vector3(0, 1, 0), vel.para ? paraLen : 0);
    lblPara.visible = vel.para;
    if (vel.para) lblPara.position.copy(p).add(new THREE.Vector3(0.28, paraLen + 0.12, 0));
    const totVec = perpDir.clone().multiplyScalar(perpLen).add(new THREE.Vector3(0, paraLen, 0));
    setVelArr(velTotArr, p, totVec, vel.tot ? totVec.length() : 0);
    lblTot.visible = vel.tot;
    if (vel.tot) lblTot.position.copy(p).add(totVec).addScaledVector(totVec.clone().normalize(), 0.24);
    return;
  }

  const perpDir = new THREE.Vector3(-Math.sin(phi), 0, Math.cos(phi));   // tangent to the circle
  const Lpara = VPARA_MAX * (pitchCur / PITCH);                          // grows as the pitch is revealed
  const perpVec = perpDir.clone().multiplyScalar(VPERP_LEN);
  const paraVec = new THREE.Vector3(0, Lpara, 0);
  setVelArr(velPerpArr, p, perpDir, vel.perp ? VPERP_LEN : 0);
  lblPerp.visible = vel.perp;
  if (vel.perp) lblPerp.position.copy(p).add(perpVec).addScaledVector(perpDir, 0.2).add(new THREE.Vector3(0, 0.2, 0));
  const showPara = vel.para && Lpara > 0.04;
  setVelArr(velParaArr, p, new THREE.Vector3(0, 1, 0), showPara ? Lpara : 0);
  lblPara.visible = showPara;
  if (showPara) lblPara.position.copy(p).add(paraVec).add(new THREE.Vector3(0.3, 0.12, 0));
  const totVec = perpVec.clone().add(paraVec);
  setVelArr(velTotArr, p, totVec, vel.tot ? totVec.length() : 0);
  lblTot.visible = vel.tot;
  if (vel.tot) lblTot.position.copy(p).add(totVec).addScaledVector(totVec.clone().normalize(), 0.22).add(new THREE.Vector3(-0.05, 0.22, 0));
}

// ---------- faint full-path "ghost" (free mode only) — the whole shape is always visible ----------
let ghost = fatLine([new THREE.Vector3(), new THREE.Vector3(0, 0, 0.001)], COL.trail, 3.6, 0.18);
ghost.visible = false; scene.add(ghost);
function setGhost() {
  if (!freePts.length) return;
  const geo = new LineGeometry(); geo.setPositions(freePts.flatMap(p => [p.x, p.y, p.z]));
  ghost.geometry.dispose(); ghost.geometry = geo; ghost.computeLineDistances();
}

// ---------- the helical trail (revealed progressively) ----------
let trail = fatLine([posOf(0), posOf(0.001)], COL.trail, 6.5, 1); scene.add(trail);
function setTrail(phiEnd) {
  const n = Math.max(2, Math.ceil(phiEnd / (Math.PI / 48)) + 1);
  const pts = [];
  for (let i = 0; i < n; i++) pts.push(posOf(phiEnd * i / (n - 1)));
  const geo = new LineGeometry(); geo.setPositions(pts.flatMap(p => [p.x, p.y, p.z]));
  trail.geometry.dispose(); trail.geometry = geo; trail.computeLineDistances();
}

// ---------- radius marker (shown in top view) ----------
const radiusGrp = new THREE.Group(); radiusGrp.visible = false; scene.add(radiusGrp);
let radiusLine = fatLine([new THREE.Vector3(0, 0, 0), new THREE.Vector3(R, 0, 0)], COL.trail, 3, 1);
radiusGrp.add(radiusLine);
const rLabel = makeLabel('r', COL.trail, 0.6); radiusGrp.add(rLabel);
function setRadius(phi) {
  const p = posOf(phi); const c = new THREE.Vector3(0, p.y, 0);
  const geo = new LineGeometry(); geo.setPositions([c.x, c.y, c.z, p.x, p.y, p.z]);
  radiusLine.geometry.dispose(); radiusLine.geometry = geo; radiusLine.computeLineDistances();
  const mid = c.clone().lerp(p, 0.5); mid.y += 0.28;
  rLabel.position.copy(mid);
}

// ---------- pitch marker (shown in side view) ----------
const pitchGrp = new THREE.Group(); pitchGrp.visible = false; scene.add(pitchGrp);
const px = 1.95, ya = PITCH * 1, yb = PITCH * 2;    // one full pitch, mid-helix, on the RIGHT (v⊥ points left)
// vertical double-arrow
const pArrUp = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(px, ya, 0), yb - ya, COL.trail, 0.22, 0.13);
const pArrDn = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(px, yb, 0), yb - ya, COL.trail, 0.22, 0.13);
[pArrUp, pArrDn].forEach(a => { a.line.material.transparent = a.cone.material.transparent = true; });
pitchGrp.add(pArrUp, pArrDn);
// guide ticks connecting the bracket to the front of the helix (z = 0 face)
pitchGrp.add(fatLine([new THREE.Vector3(px, ya, 0), new THREE.Vector3(R + 0.05, ya, 0)], COL.axis, 1.4, 0.55));
pitchGrp.add(fatLine([new THREE.Vector3(px, yb, 0), new THREE.Vector3(R + 0.05, yb, 0)], COL.axis, 1.4, 0.55));
const pLabel = makeLabel('p', COL.trail, 0.62); pLabel.position.set(px + 0.32, (ya + yb) / 2, 0);
pitchGrp.add(pLabel);

// fade helper for a group's line/sprite materials
function fadeGroup(grp, to, dur) {
  if (to > 0) grp.visible = true;
  const mats = [];
  grp.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.push(m)); });
  const from = mats.map(m => m.opacity);
  return tween(dur, k => { mats.forEach((m, i) => { m.transparent = true; m.opacity = from[i] + (to - from[i]) * k; }); },
    easeIO).then(() => { if (to === 0) grp.visible = false; });
}

// ---------- camera control (spherical with a continuous, non-degenerate up) ----------
const CAM = { az: -0.6, el: Math.PI / 2, rad: 8.2, ty: 0.8 };
function setCam() {
  const ce = Math.cos(CAM.el), se = Math.sin(CAM.el), ca = Math.cos(CAM.az), sa = Math.sin(CAM.az);
  camera.position.set(CAM.rad * ce * sa, CAM.ty + CAM.rad * se, CAM.rad * ce * ca);
  camera.up.set(-se * sa, ce, -se * ca);
  camera.lookAt(0, CAM.ty, 0);
}
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 4; controls.maxDistance = 120;   // free-mode paths (parabola / strong drift) can be large
controls.target.set(0, 5.0, 0);
controls.enabled = true;
// default interactive 3/4 view framing the whole 5-turn coil (idle uses OrbitControls; reel overrides via setCam)
camera.position.set(12, 10, 15);
controls.update();

// ---------- tween / sleep helpers (wall-clock) ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const easeIO = k => (k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
function tween(dur, onU, ease) {
  return new Promise(res => { const t0 = performance.now();
    (function s(now) { let k = Math.min(1, (now - t0) / dur); onU(ease ? ease(k) : k);
      if (now - t0 < dur) requestAnimationFrame(s); else { onU(1); res(); } })(performance.now()); });
}
const camTween = (to, dur) => {
  const f = { az: CAM.az, el: CAM.el, rad: CAM.rad, ty: CAM.ty };
  return tween(dur, k => {
    CAM.az = f.az + (to.az - f.az) * k; CAM.el = f.el + (to.el - f.el) * k;
    CAM.rad = f.rad + (to.rad - f.rad) * k; CAM.ty = f.ty + (to.ty - f.ty) * k;
  }, easeIO);
};
// constant angular speed (uniform |v⊥|) and constant climb (uniform v∥) — physically honest
const animatePhi = (from, to, dur) =>
  tween(dur, k => { state.phi = from + (to - from) * k; }, null);

// ---------- live state + render loop ----------
const state = { phi: 0, idle: true };
let playing = true;            // interactive play/pause (the reel ignores this)
function applyState() {
  const p = posOf(state.phi);
  charge.position.copy(p); glow.position.copy(p); plus.position.copy(p);
  setTrail(state.phi);
  if (radiusGrp.visible) setRadius(state.phi);
  updateVel();
}
addEventListener('resize', onResize);
function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  setRes();
}
function animate() {
  requestAnimationFrame(animate);
  if (state.idle && !lessonActive) {
    if (mode === 'free' && (spin.B || spin.E || spin.v)) freeSpin();   // auto-rotate vectors, morph live
    if (playing && !showFull) {
      state.phi += 0.024 * params.pace;
      if (state.phi > phiMax() + 0.8) state.phi = 0;
    }
    controls.update();
  } else {
    if (!camFree) setCam();        // camFree: a reel beat drives camera.position/up directly
  }
  applyState();
  renderer.render(scene, camera);
}
onResize(); animate();
// small QA handle (harmless; reel doesn't depend on it) — drive a frame in a throttled/bg tab
window.__hx = { step(p){ if(p!=null) state.phi = p; if(!lessonActive) controls.update(); applyState(); renderer.render(scene, camera); },
  get phi(){ return state.phi; }, posOf, freeLen: () => freePts.length,
  tipScreen(k){ const t = {B:tipB,E:tipE,v:tipV0}[k]; if(!t.visible) return null;
    const v = t.getWorldPosition(new THREE.Vector3()).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    return [ (v.x*0.5+0.5)*r.width + r.left, (-v.y*0.5+0.5)*r.height + r.top ]; },
  originScreen(){ const v = new THREE.Vector3(0,0,0).project(camera);
    const r = renderer.domElement.getBoundingClientRect();
    return [ (v.x*0.5+0.5)*r.width + r.left, (-v.y*0.5+0.5)*r.height + r.top ]; },
  target(){ return controls.target.toArray(); },
  diag(){ return { axesVisible: axesGrp.visible, axesKids: axesGrp.children.length,
    axisDashed: axesGrp.children[0]?.material?.dashed, axisWidth: axesGrp.children[0]?.material?.linewidth,
    trailWidth: trail.material.linewidth, ghostWidth: ghost.material.linewidth, ghostVisible: ghost.visible,
    arrBType: arrB.type, arrBcone: !!arrB.cone, arrBVisible: arrB.visible }; } };

// ===================== DIRECT VECTOR MANIPULATION =====================
// In Free 3D, grab a vector's arrowhead (mouse or finger) and drag: the direction follows the
// pointer (reorient) and the distance from the origin sets the magnitude (resize). Live.
(function vectorDrag() {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2(), plane = new THREE.Plane(), camDir = new THREE.Vector3(), hitP = new THREE.Vector3();
  let grab = null;                                   // ARRMAP key currently dragged ('B'|'E'|'v')
  const POL = { B: { mag: 'Bmag', th: 'Bth', az: 'Baz' }, E: { mag: 'Emag', th: 'Eth', az: 'Eaz' }, v: { mag: 'vmag', th: 'vth', az: 'vaz' } };
  const setNDC = e => { const r = canvas.getBoundingClientRect();
    ndc.x = ((e.clientX - r.left) / r.width) * 2 - 1; ndc.y = -((e.clientY - r.top) / r.height) * 2 + 1; };
  function pick(e) {                                  // which vector (tip or arrowhead) is under the pointer
    setNDC(e); ray.setFromCamera(ndc, camera);
    const objs = [], map = new Map();
    for (const k of ['B', 'E', 'v']) { const c = ARRMAP[k];
      if (c.tip.visible) { objs.push(c.tip); map.set(c.tip, k); }
      if (c.arr.visible) { objs.push(c.arr.cone); map.set(c.arr.cone, k); } }
    const hits = ray.intersectObjects(objs, false);
    return hits.length ? map.get(hits[0].object) : null;
  }
  function applyDrag(e) {
    setNDC(e); ray.setFromCamera(ndc, camera);
    camera.getWorldDirection(camDir);
    plane.setFromNormalAndCoplanarPoint(camDir, freeFieldGrp.position);   // drag plane through origin, facing camera
    if (!ray.ray.intersectPlane(plane, hitP)) return;
    const c = ARRMAP[grab], P = POL[grab];
    const L = Math.min(c.maxLen, Math.max(0, hitP.length()));
    const mag = Math.min(c.max, Math.max(0, (L - 0.8) / c.wpu));
    if (hitP.lengthSq() > 1e-6) {
      const dir = hitP.clone().normalize();
      params[P.th] = Math.round(Math.acos(THREE.MathUtils.clamp(dir.y, -1, 1)) * 180 / Math.PI);
      params[P.az] = Math.round((Math.atan2(dir.x, dir.z) * 180 / Math.PI + 360) % 360);
    }
    params[P.mag] = +mag.toFixed(grab === 'E' ? 2 : 1);
    syncFreeSliders(); recompute(); restartTrace();
  }
  addEventListener('pointerdown', e => {             // capture-phase: preempt OrbitControls when a tip is grabbed
    if (mode !== 'free' || lessonActive || e.target !== canvas) return;
    const k = pick(e); if (!k) return;
    grab = k; controls.enabled = false; canvas.style.cursor = 'grabbing';
    if (spin[k]) { spin[k] = false; const sb = $$('spin' + k.toUpperCase()); if (sb) sb.classList.remove('on'); }
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    e.stopPropagation(); e.preventDefault(); applyDrag(e);
  }, true);
  addEventListener('pointermove', e => {
    if (grab) { applyDrag(e); e.preventDefault(); return; }
    if (mode === 'free' && !lessonActive && e.target === canvas) canvas.style.cursor = pick(e) ? 'grab' : '';
  }, true);
  const end = () => { if (!grab) return; grab = null; controls.enabled = !lessonActive; canvas.style.cursor = ''; };
  addEventListener('pointerup', end, true);
  addEventListener('pointercancel', end, true);
})();

// ===================== REEL =====================
let lessonActive = false;
let camFree = false;     // when true, the active beat sets camera.position/up itself (setCam paused)
const $ = id => document.getElementById(id);
const show = id => { const e = $(id); if (e) e.classList.add('show'); };
const hide = id => { const e = $(id); if (e) e.classList.remove('show'); };
const setHeader = t => { const e = $('rheader'); if (!e) return; if (t) { e.innerHTML = t; e.classList.add('show'); } else e.classList.remove('show'); };
const setCap = t => { const e = $('rcap'); if (!e) return; if (t) { e.innerHTML = t; e.classList.add('show'); } else e.classList.remove('show'); };

function enterCap() {
  if (document.body.classList.contains('cap')) return;
  document.body.classList.add('cap');
  lessonActive = true; controls.enabled = false; state.idle = false;
  // start state: top view, particle at entry, FLAT circle (pitchCur 0 → closes on itself), markers hidden
  state.phi = 0; pitchCur = 0;
  // undo any interactive overrides so the reel always renders its tuned geometry
  mode = 'helix'; Rlive = R; chiral = 1;
  plus = plusPos; plusPos.visible = true; plusNeg.visible = false;
  charge.material.color.set(COL.charge); charge.material.emissive.set(COL.charge);
  glow.material.color.set(0xffffff); fieldGrp.visible = true; axisLine.visible = true;
  eParGrp.visible = false; crossGrp.visible = false; freeFieldGrp.visible = false; ghost.visible = false;
  axesGrp.visible = false; trail.material.linewidth = 6.5;     // reel trail width unchanged
  Object.assign(CAM, { az: -0.6, el: Math.PI / 2, rad: 9.0, ty: 0.0 });
  radiusGrp.visible = false; pitchGrp.visible = false;
  vel.perp = vel.para = vel.tot = false; velGrp.visible = false;
}
// enter capture mode the instant the harness flips __capture (clean poster frame)
(function watch(n) { if (window.__capture) return enterCap();
  if (n < 260) requestAnimationFrame(() => watch(n + 1)); })(0);

// look straight along −Z (az 0) so v∥ is vertical and v⊥ horizontal on screen; ty centres the helix
const SIDE = { az: 0, el: 0.14, rad: 12.0, ty: 1.5 };

window.__playReel = async function () {
  enterCap();
  applyState();

  // 1 — title
  show('titleCard'); await sleep(2700); hide('titleCard'); await sleep(550);

  // 2 — top view: the charge enters and goes round ONE full circle. pitchCur = 0 here,
  //     so from straight above the path closes exactly — the end meets the start.
  setHeader('Looking straight down the field&nbsp;B');
  setCap('A charge <i>+q</i> enters a uniform field <b style="color:#36E0FF">B</b>');
  await sleep(1900);
  setCap('across&nbsp;<b style="color:#36E0FF">B</b>, the velocity&nbsp;<b class="perp">v<sub>⊥</sub></b> bends it into a <b class="perp">circle</b>');
  fadeGroup(radiusGrp, 1, 700);
  vel.perp = true;                                       // show the perpendicular component
  await animatePhi(0, 2 * Math.PI, 5200);                // one revolution — closes on itself
  await sleep(1500);

  // 3 — tilt top→side; the flat circle MORPHS into a helix as the along-B drift (v∥) appears
  setHeader('Now slowly tilt to the side');
  setCap('along&nbsp;<b style="color:#36E0FF">B</b>, the component&nbsp;<b class="para">v<sub>∥</sub></b> makes it <b class="para">drift</b>');
  vel.para = true; vel.tot = true;                       // reveal v∥ and the resultant v
  await Promise.all([
    camTween(SIDE, 4300),
    tween(4300, k => { pitchCur = PITCH * k; }, easeIO),  // circle → helix, smoothly
    animatePhi(2 * Math.PI, 4 * Math.PI, 4300),           // exactly one turn during the tilt
  ]);
  fadeGroup(radiusGrp, 0, 600);

  // 4 — orbit about a TILTED axis through B. A flat spin about vertical B just rotated the
  //     helix on itself (dead). Here the field axis tips on screen and the camera circles
  //     that tilted axis, so the 3D coiling reads. One orbit = one particle revolution.
  setHeader('Orbit the tilted field axis');
  setCap('circle&nbsp;+&nbsp;drift&nbsp;=&nbsp;a <b class="tr">helix</b>');
  const orbTarget = new THREE.Vector3(0, SIDE.ty, 0);
  const beta = 0.46;                                       // ~26° tilt of the orbit axis off B (+y)
  const orbAxis = new THREE.Vector3(Math.sin(beta), Math.cos(beta), 0).normalize();
  const off0 = camera.position.clone().sub(orbTarget);    // current side-view offset from target
  const up0  = camera.up.clone();                          // side-view up (≈ +y)
  camFree = true;                                          // take the camera off setCam() for this beat
  // (a) roll into the tilt — up eases from vertical to the tilted axis
  await tween(600, k => {
    camera.position.copy(orbTarget).add(off0);
    camera.up.copy(up0).lerp(orbAxis, k).normalize();
    camera.lookAt(orbTarget);
  }, easeIO);
  // (b) one full revolution about the tilted axis, synced to the particle
  await tween(6200, k => {
    const off = off0.clone().applyAxisAngle(orbAxis, -2 * Math.PI * k);
    camera.position.copy(orbTarget).add(off);
    camera.up.copy(orbAxis);
    camera.lookAt(orbTarget);
    state.phi = 4 * Math.PI + 2 * Math.PI * k;
  }, null);
  // (c) level the horizon back so setCam() resumes without a roll snap
  await tween(600, k => {
    camera.position.copy(orbTarget).add(off0);
    camera.up.copy(orbAxis).lerp(up0, k).normalize();
    camera.lookAt(orbTarget);
  }, easeIO);
  camFree = false;
  Object.assign(CAM, SIDE);                                // clean side view for the pitch beat

  // 5 — back to the side view: mark the pitch
  setHeader('');
  fadeGroup(pitchGrp, 1, 700);
  await animatePhi(6 * Math.PI, PHI_MAX, 2600);
  await sleep(1400);
  setCap('<b class="perp">v<sub>⊥</sub></b> sets the <b class="tr">radius</b>&nbsp;·&nbsp;<b class="para">v<sub>∥</sub></b> sets the <b class="tr">pitch</b>');
  await sleep(2000);

  // 6 — radius & pitch result
  setHeader(''); setCap('');
  vel.perp = vel.para = vel.tot = false;                 // declutter for the formula card
  await sleep(350);
  show('resultCard');
  const eqs = document.querySelectorAll('#resultCard .eqL');
  for (let i = 0; i < eqs.length; i++) { await sleep(750); eqs[i].classList.add('on'); }
  await sleep(2600);
  hide('resultCard'); await sleep(550);

  // 7 — outro (opaque cover, then the AcadXL lock-up alone)
  fadeGroup(pitchGrp, 0, 500);
  show('coverBg'); await sleep(650);
  show('outro');
  await sleep(2700);
};

// ===================== INTERACTIVE CONTROLS =====================
// Sliders drive the real physics; radius/pitch/cycloid (world units) follow, with proton-like
// m,q so the numeric readouts are realistic. Three scenarios: helix, E∥B, E⊥B.
const $$ = id => document.getElementById(id);
const E_RANGES = { epar: { min: 0.02, max: 0.25, step: 0.01, def: 0.06 },
                   ecross: { min: 0.3, max: 3, step: 0.1, def: 1.0 } };
let fieldsOn = true;
const ro = (label, val) => `<div><span>${label}</span><span>${val}</span></div>`;
const setReadout = h => { const el = $$('readout'); if (el) el.innerHTML = h; };

function recompute() {
  if (mode === 'free') {                              // full vector sandbox — integrate + read off the physics
    syncVec();                                        // refresh xyz components from the polar sliders
    const B = new THREE.Vector3(params.Bx, params.By, params.Bz);
    const E = new THREE.Vector3(params.Ex, params.Ey, params.Ez).multiplyScalar(1e6);
    const v = new THREE.Vector3(params.vx, params.vy, params.vz).multiplyScalar(1e6);
    const Bm = B.length();
    let rows = ro('|<i>B</i>|', Bm.toFixed(2) + ' T') +
               ro('|<i>v</i>₀|', (v.length() / 1e6).toFixed(2) + '×10⁶');
    if (Bm > 1e-9) {
      const bh = B.clone().normalize();
      const vPerp = v.clone().sub(bh.clone().multiplyScalar(v.dot(bh))).length();
      const r_m = ME * vPerp / (QE * Bm), T_s = 2 * Math.PI * ME / (QE * Bm);
      rows += ro('radius <i>r</i>', (r_m * 1000).toFixed(1) + ' mm') +
              ro('period <i>T</i>', (T_s * 1e9).toFixed(1) + ' ns');
      if (E.length() > 1) rows += ro('drift <i>E×B/B</i>²', (E.clone().cross(B).length() / (Bm * Bm) / 1e6).toFixed(2) + '×10⁶');
    } else {
      rows += ro('|<i>E</i>|', (E.length() / 1e6).toFixed(2) + '×10⁶ V/m') +
              ro('path', E.length() > 1 ? 'parabola' : 'straight line');
    }
    setReadout(rows);
    buildFreePath(); updateFreeArrows();
    return;
  }
  const B = params.B, v = params.v * 1e6, th = params.thetaDeg * Math.PI / 180;
  const w = QE * B / ME;                              // ω = qB/m
  const T_s = 2 * Math.PI / w;
  if (mode === 'ecross') {
    const E = params.E * 1e6, vd = E / B;             // drift speed v_d = E/B
    const v0 = params.fromRest ? 0 : params.v0 * 1e6;
    geom.r0 = SC * vd / w;                            // cyclotron-scale radius r₀ = v_d/ω
    geom.b  = SC * (v0 - vd) / w;
    const ratio = Math.abs(v0 - vd) / vd;
    const type = params.fromRest ? 'cycloid (cusps)'
      : ratio < 0.04 ? 'straight drift'
      : ratio < 0.97 ? 'curtate (smooth)'
      : ratio < 1.03 ? 'cycloid (cusps)' : 'prolate (loops)';
    setReadout(
      ro('drift <i>v</i><sub>d</sub>=E/B', (vd / 1e6).toFixed(2) + '×10⁶') +
      ro('period <i>T</i>', (T_s * 1e9).toFixed(1) + ' ns') +
      ro('path', type));
  } else if (mode === 'epar') {
    const vPerp = v * Math.sin(th), vPara = v * Math.cos(th);
    const r_m = ME * vPerp / (QE * B);
    geom.R = SC * r_m; geom.w = w; geom.vpa = vPara; geom.a = QE * (params.E * 1e6) / ME;
    const dvturn = 2 * Math.PI * (params.E * 1e6) / B;   // Δv∥ gained per turn = 2πE/B
    setReadout(
      ro('radius <i>r</i>', (r_m * 1000).toFixed(1) + ' mm') +
      ro('period <i>T</i>', (T_s * 1e9).toFixed(1) + ' ns') +
      ro('Δ<i>v</i><sub>∥</sub> / turn', (dvturn / 1e6).toFixed(2) + '×10⁶'));
  } else {                                            // helix
    const vPerp = v * Math.sin(th), vPara = v * Math.cos(th);
    const r_m = ME * vPerp / (QE * B), p_m = vPara * T_s;
    Rlive = SC * r_m; pitchCur = SC * p_m;
    setReadout(
      ro('radius <i>r</i>', (r_m * 1000).toFixed(1) + ' mm') +
      ro('period <i>T</i>', (T_s * 1e9).toFixed(1) + ' ns') +
      ro('pitch <i>p</i>', (p_m * 1000).toFixed(1) + ' mm'));
  }
}

function applyFields() {
  const f = fieldsOn;
  // the fixed 3×3 vertical-B grid only suits the B-only / E∥B scenarios (B along +y)
  fieldGrp.visible = f && (mode === 'helix' || mode === 'epar');
  axisLine.visible = fieldGrp.visible; bLabel.visible = fieldGrp.visible;
  eParGrp.visible = f && mode === 'epar';
  crossGrp.visible = f && mode === 'ecross';
  freeFieldGrp.visible = f && mode === 'free';     // live B/E/v₀ arrows in their real directions
  ghost.visible = mode === 'free';                 // faint full-path silhouette (independent of field toggle)
  axesGrp.visible = axesOn && mode === 'free';     // dotted x/y/z reference axes
}

// frame the whole path big: sample posOf, fit the camera tight to its bounding box, and pan the
// content left so the control panel (right side) doesn't cover it. 3/4 view, or face-on for cycloid.
function fitCamera() {
  const N = 160, mn = new THREE.Vector3(1e9, 1e9, 1e9), mx = new THREE.Vector3(-1e9, -1e9, -1e9);
  const top = phiMax();
  let maxR = 2.5;
  for (let i = 0; i <= N; i++) { const p = posOf(top * i / N); mn.min(p); mx.max(p); maxR = Math.max(maxR, p.length()); }
  // anchored: keep the world origin (where the vectors live) at the pivot, frame a sphere about it,
  // so the origin stays put on screen as the path is randomized / stretched. Else frame the bbox.
  const anchored = mode === 'free' && params.anchor;
  const center = anchored ? new THREE.Vector3(0, 0, 0) : mn.clone().add(mx).multiplyScalar(0.5);
  const size = anchored ? 2 * maxR : Math.max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z, 2.5);
  const dist = (size * 0.5) / Math.tan(camera.fov * Math.PI / 360) * 1.08 + 1.2;  // tight → fills the frame
  const dir = (mode === 'ecross') ? new THREE.Vector3(0, 0, 1)
    : new THREE.Vector3(0.6, 0.4, 0.8).normalize();
  camera.up.set(0, 1, 0);
  // pan: shift target + camera along screen-right so the path sits LEFT of the panel.
  // screen-right = (center−camPos)×up = (−dir)×up, so use −(dir×up). When anchored we pan ZERO so
  // the orbit pivot is the origin EXACTLY — orbiting/zooming then keeps the origin pinned in place.
  const right = new THREE.Vector3().crossVectors(dir, camera.up).normalize();
  const visW = 2 * dist * Math.tan(camera.fov * Math.PI / 360) * (innerWidth / innerHeight);
  const pan = right.multiplyScalar(anchored ? 0 : -visW * 0.14);
  controls.target.copy(center).add(pan);
  camera.position.copy(center).add(pan).addScaledVector(dir, dist);
  controls.update();
}

function applyFull() {
  if (showFull) { playing = false; state.phi = phiMax(); }
  else { playing = true; state.phi = 0; }
  if ($$('bPlay')) $$('bPlay').innerHTML = playing ? '⏸&nbsp;Pause' : '▶&nbsp;Play';
}

function setMode(m) {
  mode = m;
  const panel = $$('panel');
  if (panel) { panel.dataset.mode = m; panel.dataset.rest = params.fromRest ? '1' : '0'; }
  ['helix', 'epar', 'ecross', 'free'].forEach((mm, i) => {
    const el = $$(['mHelix', 'mEpar', 'mEcross', 'mFree'][i]); if (el) el.classList.toggle('on', mm === m);
  });
  if (E_RANGES[m]) {                                  // E slider takes the scenario's range + default
    const r = E_RANGES[m], s = $$('sE');
    if (s) { s.min = r.min; s.max = r.max; s.step = r.step; params.E = r.def; s.value = r.def; }
    if ($$('vE')) $$('vE').innerHTML = params.E.toFixed(2) + '×10⁶';
  }
  if (m === 'free') syncFreeSliders();                // reflect the polar params on the sliders
  trail.material.linewidth = m === 'free' ? 9.5 : 8.5;   // thicker interactive trail (reel stays 6.5)
  applyFields();
  state.phi = 0; playing = true; if ($$('bPlay')) $$('bPlay').innerHTML = '⏸&nbsp;Pause';
  recompute(); fitCamera();
  if (showFull) applyFull();
}

function setChargeSign(s) {
  params.sign = s; chiral = s;
  const pos = s > 0;
  plus = pos ? plusPos : plusNeg;
  plusPos.visible = pos; plusNeg.visible = !pos;
  const c = pos ? COL.charge : COL.chargeNeg;
  charge.material.color.set(c); charge.material.emissive.set(c);
  glow.material.color.set(pos ? 0xffffff : 0x7fd8ff);
  if ($$('sgPos')) $$('sgPos').classList.toggle('on', pos);
  if ($$('sgNeg')) $$('sgNeg').classList.toggle('on', !pos);
  if (mode === 'free') recompute();         // free mode: flipping q reverses the curl → re-integrate
}

// ---- free-mode vector control descriptors (stretch + rotate + randomize + auto-spin) ----
const VEC = [
  { k: 'B', mag: 'Bmag', th: 'Bth', az: 'Baz', sMag: 'sBmag', sTh: 'sBth', sAz: 'sBaz',
    vMag: 'vBmag', vTh: 'vBth', vAz: 'vBaz', max: 3,   magFmt: x => x.toFixed(1) + ' T' },
  { k: 'E', mag: 'Emag', th: 'Eth', az: 'Eaz', sMag: 'sEmag', sTh: 'sEth', sAz: 'sEaz',
    vMag: 'vEmag', vTh: 'vEth', vAz: 'vEaz', max: 0.3, magFmt: x => x.toFixed(2) + '×10⁶' },
  { k: 'v', mag: 'vmag', th: 'vth', az: 'vaz', sMag: 'sVmag', sTh: 'sVth', sAz: 'sVaz',
    vMag: 'vVmag', vTh: 'vVth', vAz: 'vVaz', max: 3,   magFmt: x => x.toFixed(2) + '×10⁶' },
];
const degFmt = x => Math.round(x) + '°';
const rnd = (a, b) => a + (b - a) * Math.random();
const stepRound = (x, st) => Math.round(x / st) * st;
function syncFreeSliders() {                            // push params → every free slider + its value label
  for (const c of VEC) {
    const setSV = (sid, vid, val, fmt) => { const s = $$(sid), v = $$(vid); if (s) s.value = val; if (v) v.innerHTML = fmt(val); };
    setSV(c.sMag, c.vMag, params[c.mag], c.magFmt);
    setSV(c.sTh, c.vTh, params[c.th], degFmt);
    setSV(c.sAz, c.vAz, params[c.az], degFmt);
  }
}
function freeSpin() {                                   // advance the azimuth of any auto-rotating vector, morph the path
  const d = 0.7;                                        // degrees per frame
  for (const c of VEC) if (spin[c.k]) {
    params[c.az] = (params[c.az] + d) % 360;
    const s = $$(c.sAz), v = $$(c.vAz); if (s) s.value = params[c.az]; if (v) v.innerHTML = degFmt(params[c.az]);
  }
  recompute();                                          // re-integrate + refresh arrows/readout (does NOT reset the trace)
  if (params.autofit) fitCamera();
}
function randomizeVec(k) {
  const c = VEC.find(x => x.k === k), magMin = k === 'v' ? 0.6 : 0;   // keep some speed; B/E may roll to 0
  params[c.mag] = stepRound(rnd(magMin, c.max), k === 'E' ? 0.02 : 0.1);
  params[c.th] = Math.round(rnd(0, 180));
  params[c.az] = Math.round(rnd(0, 360));
  syncFreeSliders(); recompute(); restartTrace();
}
function randomizeAll() { VEC.forEach(c => {
    const magMin = c.k === 'v' ? 0.6 : 0;
    params[c.mag] = stepRound(rnd(magMin, c.max), c.k === 'E' ? 0.02 : 0.1);
    params[c.th] = Math.round(rnd(0, 180)); params[c.az] = Math.round(rnd(0, 360));
  });
  syncFreeSliders(); recompute(); restartTrace(); fitCamera();
}
function resetFree() {
  Object.assign(params, FREE_DEF); spin.B = spin.E = spin.v = false;
  ['spinB', 'spinE', 'spinV'].forEach(id => { const e = $$(id); if (e) e.classList.remove('on'); });
  syncFreeSliders(); recompute(); restartTrace(); fitCamera();
}

(function bindControls() {
  if (!$$('panel')) return;                           // capture harness may strip the UI — stay safe
  $$('sB').addEventListener('input', e => { params.B = +e.target.value; $$('vB').textContent = params.B.toFixed(1) + ' T'; recompute(); });
  $$('sV').addEventListener('input', e => { params.v = +e.target.value; $$('vV').innerHTML = params.v.toFixed(1) + '×10⁶'; recompute(); });
  $$('sTh').addEventListener('input', e => { params.thetaDeg = +e.target.value; $$('vTh').textContent = params.thetaDeg + '°'; recompute(); });
  $$('sgPos').addEventListener('click', () => setChargeSign(1));
  $$('sgNeg').addEventListener('click', () => setChargeSign(-1));
  const setPlay = () => { $$('bPlay').innerHTML = playing ? '⏸&nbsp;Pause' : '▶&nbsp;Play'; };
  $$('bPlay').addEventListener('click', () => { playing = !playing; setPlay(); });
  $$('bReplay').addEventListener('click', () => { state.phi = 0; playing = true; setPlay(); });
  $$('tPerp').addEventListener('change', e => { vel.perp = e.target.checked; });
  $$('tPara').addEventListener('change', e => { vel.para = e.target.checked; });
  $$('tTot').addEventListener('change', e => { vel.tot = e.target.checked; });
  $$('tField').addEventListener('change', e => { fieldsOn = e.target.checked; applyFields(); });
  $$('tFull').addEventListener('change', e => { showFull = e.target.checked; applyFull(); });
  $$('sPace').addEventListener('input', e => { params.pace = +e.target.value; $$('vPace').textContent = params.pace.toFixed(2) + '×'; });
  $$('bFit').addEventListener('click', () => fitCamera());

  // scenario selector + crossed/parallel-field controls
  $$('mHelix').addEventListener('click', () => setMode('helix'));
  $$('mEpar').addEventListener('click', () => setMode('epar'));
  $$('mEcross').addEventListener('click', () => setMode('ecross'));
  if ($$('mFree')) $$('mFree').addEventListener('click', () => setMode('free'));

  // free-mode polar controls per vector: magnitude (stretch) + tilt θ + spin φ (rotate),
  // plus a 🎲 randomize and a ⟳ auto-rotate toggle. Reach every direction incl. "opposite".
  const bindPolar = c => {
    const b = (sid, key, vid, fmt) => { const s = $$(sid); if (!s) return;
      s.addEventListener('input', e => { params[key] = +e.target.value; $$(vid).innerHTML = fmt(params[key]); recompute(); restartTrace(); }); };
    b(c.sMag, c.mag, c.vMag, c.magFmt); b(c.sTh, c.th, c.vTh, degFmt); b(c.sAz, c.az, c.vAz, degFmt);
    const K = c.k.toUpperCase();
    const rb = $$('rnd' + K); if (rb) rb.addEventListener('click', () => randomizeVec(c.k));
    const sb = $$('spin' + K); if (sb) sb.addEventListener('click', () => { spin[c.k] = !spin[c.k]; sb.classList.toggle('on', spin[c.k]); });
  };
  VEC.forEach(bindPolar);
  if ($$('bRand'))   $$('bRand').addEventListener('click', randomizeAll);
  if ($$('bResetF')) $$('bResetF').addEventListener('click', resetFree);
  if ($$('tAutofit')) $$('tAutofit').addEventListener('change', e => { params.autofit = e.target.checked; });
  if ($$('tAnchor')) $$('tAnchor').addEventListener('change', e => { params.anchor = e.target.checked; if (mode === 'free') fitCamera(); });
  if ($$('tAxes')) $$('tAxes').addEventListener('change', e => { axesOn = e.target.checked; applyFields(); });
  $$('sE').addEventListener('input', e => { params.E = +e.target.value; $$('vE').innerHTML = params.E.toFixed(2) + '×10⁶'; recompute(); });
  $$('sV0').addEventListener('input', e => { params.v0 = +e.target.value; $$('vV0').innerHTML = params.v0.toFixed(1) + '×10⁶'; recompute(); });
  $$('tRest').addEventListener('change', e => {
    params.fromRest = e.target.checked;
    const panel = $$('panel'); if (panel) panel.dataset.rest = params.fromRest ? '1' : '0';
    state.phi = 0; recompute();
  });

  // draggable, free-roaming panel (grip header) + minimise to a pill
  const panel = $$('panel'), phead = $$('phead');
  let drag = null;
  phead.addEventListener('pointerdown', e => {
    if (e.target.closest('#pmin')) return;
    const r = panel.getBoundingClientRect();
    panel.style.left = r.left + 'px'; panel.style.top = r.top + 'px'; panel.style.right = 'auto';
    drag = { x: e.clientX, y: e.clientY, l: r.left, t: r.top };
    phead.classList.add('drag'); phead.setPointerCapture(e.pointerId);
  });
  phead.addEventListener('pointermove', e => {
    if (!drag) return;
    panel.style.left = Math.max(4, Math.min(innerWidth - 56, drag.l + e.clientX - drag.x)) + 'px';
    panel.style.top  = Math.max(4, Math.min(innerHeight - 40, drag.t + e.clientY - drag.y)) + 'px';
  });
  const endDrag = () => { drag = null; phead.classList.remove('drag'); };
  phead.addEventListener('pointerup', endDrag);
  phead.addEventListener('pointercancel', endDrag);
  $$('pmin').addEventListener('click', () => {
    $$('pmin').textContent = panel.classList.toggle('min') ? '+' : '–';
  });

  // initial state: components on (matching the checked boxes), default charge, helix scenario
  vel.perp = true; vel.para = true;
  setChargeSign(1);
  setMode('helix');
})();
