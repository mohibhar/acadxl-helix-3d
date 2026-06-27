# AcadXL-Helix-3D — dev notes

## 2026-06-27 — Free mode: dotted x/y/z axes + thicker lines everywhere (Mohit)
- **Dotted reference axes** through the origin (`axesGrp`, shown in free mode): three thick DASHED
  `Line2`s (`fatDashed()` = LineMaterial `dashed:true` + `dashSize/gapSize`, `computeLineDistances`)
  along ±x/±y/±z (half-length 8), muted tints (x warm, y green, z blue) with x/y/z sprite labels.
  Added an **axes** toggle (`#tAxes`, default on); `applyFields` sets `axesGrp.visible = axesOn &&
  mode==='free'`; `enterCap` hides it (reel clean).
- **Thicker lines:** the free-mode **vector arrows are now solid thick arrows** — `makeVecArrow()`
  builds a cylinder shaft + cone head Group (`.setDirection/.setLength`, `.cone` for raycast),
  replacing the old `ArrowHelper` whose 1-px `LineBasicMaterial` shaft ignored linewidth in WebGL.
  Trail width 6.5→**9.5** (free) / 8.5 (other interactive); ghost 2.2→**3.6**. The **reel trail is
  protected** — `enterCap` forces `trail.material.linewidth = 6.5`, `setMode` only bumps the
  interactive value. The manipulator still grabs the tip handles + the new cone heads.
- Verified via `__hx.diag()` (screenshot tool was throwing a protocol error this session):
  axesVisible+dashed, 6 axis children, trailWidth 9.5, ghostWidth 3.6, arrB is a Group with a
  raycastable cone; no JS errors.

## 2026-06-27 — Free mode: "anchor origin" option (Mohit)
Added an **anchor origin** toggle (`params.anchor`, `#tAnchor`, free-mode toggles). When on,
`fitCamera()` frames a sphere about the **world origin (0,0,0)** instead of the path's bbox centre —
so the point where the vectors emanate and the trajectory starts stays put on screen (and is the
orbit/zoom pivot) as you randomize / stretch / spin. Toggling it (or randomize/reset/Fit) re-frames
on the origin. Also added a small glowing **origin marker** (`originDot`) in `freeFieldGrp` so the
anchor point is visible. Verified: origin stays centred across randomizes; no console errors.
- **Fix (Mohit: "origin still not anchored"):** the panel-clearance pan (−14% visW) was also being
  applied to `controls.target`, so the orbit PIVOT was origin+pan, not the origin — orbiting swung
  the origin. Now `pan = anchored ? 0 : …`, so anchored `controls.target = (0,0,0)` exactly and
  OrbitControls' per-frame `lookAt(target)` keeps the origin pinned at screen-centre through orbit
  AND zoom. Verified with a driven orbit (forced `controls.update()` to beat the bg-tab rAF throttle):
  origin moved **0 px**. NB: measuring orbit in a backgrounded tab needs `controls.update()` driven
  manually (added to `__hx.step`) or the camera reads stale.

## 2026-06-27 — Free mode: fix "nothing visible" + drag-to-manipulate vectors (Mohit)
Two issues from Mohit's screenshot/feedback:
**(1) Empty scene after some randomizations.** A drift-dominated combo integrated a helix that
translated ~34 world units (radius only ~1), so framing the whole thing made the coils an
invisible thin line — and paused-at-start it drew only the origin charge/arrows, which the
fit-pan pushed off-screen. Fixes:
- **Adaptive world scale** in `buildFreePath()`: integrate in metres, measure the bbox, then
  `scaleWorld = min(SC, TARGET/extent)` with `TARGET=14`. Small/normal paths keep the natural
  `SC=60` (default look unchanged); only oversized drift paths get compressed to ~14 world so they
  always fit. Physics readouts are SI and unaffected. `geom.vref` now measured from consecutive
  world points.
- **Faint full-path "ghost"** (`ghost` Line2, opacity .16) drawn in free mode only — the COMPLETE
  shape is visible even before/while the bright trail traces, and even when paused. Hidden in the
  reel (`enterCap`) and non-free modes (`applyFields` sets `ghost.visible = mode==='free'`).
- `restartTrace()` now also resumes play (so an edit/randomize never leaves a frozen scene).
**(2) Direct manipulation — "resize & reorient vectors by touching/swiping them".**
- Each arrow gets an invisible raycastable **tip handle** (`mkTip`, r=0.7) at its head; `ARRMAP`
  centralises per-vector geometry (wpu, maxLen, max, comp keys) so the same length law both draws
  the arrow and inverts a dragged screen-distance → magnitude.
- `vectorDrag()` IIFE: capture-phase `pointerdown` on window (so it **preempts OrbitControls** via
  `stopPropagation` + `controls.enabled=false` only when a tip/arrowhead is hit). Drag projects the
  pointer onto a plane through the origin facing the camera → direction sets tilt θ/spin φ
  (reorient), distance sets magnitude (resize), live via `syncFreeSliders→recompute→restartTrace`.
  Grabbing a vector cancels its auto-spin. Works for mouse AND finger (PointerEvents + setPointerCapture;
  canvas already `touch-action:none`). Hover shows a grab cursor. Footer gains a free-mode hint.
- Added `window.__hx.tipScreen(k)` (projects a tip to screen) as a permanent QA aid.
- **Verified** (real browser): the old 34→14-world path now frames + renders; B-arrow drag
  reoriented (θ60→118, φ30→319) AND resized (|B|2→3T) in one gesture with sliders/readout following;
  reset/fit clean; no console errors.

## 2026-06-27 — Free-mode polar controls: stretch + rotate + randomize + auto-spin (Mohit)
Reworked the Free-3D inputs from raw xyz sliders into intuitive **per-vector polar controls** and
added playground polish. Each of **B, E, v₀** now has: a **magnitude (stretch)** slider, **tilt θ**
(0–180° from +y) and **spin φ** (0–360° azimuth) — together they reach EVERY direction, so
"opposite" is just a 180° angle (negative components no longer needed). `vecFromPolar()` +
`syncVec()` convert polar → the xyz the RK4 integrator reads; `recompute('free')` calls `syncVec`
first so components are always fresh.
- **🎲 randomize** per vector (`randomizeVec`) + a global **🎲 Randomize all** (`randomizeAll`) that
  also `fitCamera()`s; v keeps a min magnitude so there's always motion, B/E may roll to 0.
- **⟳ auto-rotate** per vector (`spin.{B,E,v}`): the render loop calls `freeSpin()` which advances
  that vector's φ ~0.7°/frame, re-integrates and updates the arrow LIVE — the trajectory morphs as
  the field sweeps a cone. The ⟳ button gets a spinning `.on` indicator. NOTE: φ on a vector at
  θ=0 is degenerate (no visible change) — auto-rotate reads best with θ≠0.
- **↺ Reset** (`resetFree`) restores `FREE_DEF` + clears spins. **auto-fit** toggle reframes while
  spinning/stretching.
- **Trace decoupling:** removed the `state.phi` reset from `buildFreePath()` (it froze the trace at
  0 when auto-spin rebuilt every frame). Now `restartTrace()` is called explicitly on user
  edits/randomize/mode-switch ONLY — auto-spin morphs the path while the particle keeps tracing.
- Panel: `#pbody` is now scrollable (`max-height:calc(100vh-96px)`, slim scrollbar) since the free
  controls make it tall. Section headers carry the 🎲/⟳ tools (`.vtools/.vbtn`).
- **Verified** (real browser): all controls present; stretch B→2T halves the period (32.8 ns);
  Randomize-all ×6 all-finite (no NaN); Reset→B-only restores exact original defaults; reel
  capture-entry still forces helix; no console errors.

## 2026-06-27 — "Free 3D" full vector sandbox (Mohit: set B, E, v incl. zero & negative)
Added a **4th interactive scenario `free`** — a general charged-particle sandbox where **B, E and
the initial velocity v₀ are each arbitrary 3-vectors** (every component a slider from −3…+3, so
zero and "opposite direction" are first-class). Instead of an analytic `posOf`, the path is
**integrated numerically from the Lorentz force** `a = (q/m)(E + v×B)` by classic **RK4**
(`buildFreePath()` in `src/main.js`): SI units (m, s), 1400 steps, then ×`SC` into world units.
Every textbook case now falls out of the one engine — helix, anti-parallel B, E∥B growing-pitch,
E⊥B cycloid/drift, B=0 parabola, all-zero rest.
- **Timescale heuristic** so the path is always framable: B≠0 → 6 cyclotron periods; B=0,E≠0 →
  time to accelerate ~0.08 m from rest; else straight drift ~0.08 m. `controls.maxDistance`
  raised 26→120 for big parabola/drift paths.
- **`posOf('free')`** linearly interpolates the precomputed `freePts[]` by `u = φ/(2π·TURNS_I.free)`
  so all existing machinery (idle trace, `setTrail`, `fitCamera`, numeric-tangent `velAt`) just works.
- **Live vector arrows** from the origin (`freeFieldGrp`): cyan **B**, warm **E**, green **v₀**,
  length ∝ magnitude, hidden when ≈0 — so the inputs are read straight off the screen.
- **Charge sign** flips `q` in the integrator (curl reverses) and re-integrates; `recompute()` for
  free also rebuilds the path + arrows and writes a per-mode readout (|B|, |v₀|, gyro-radius,
  period, E×B drift, or parabola/straight for B=0). `v⊥/v∥` toggles hidden in free (no split).
- **Panel**: 4th mode chip "Free 3D"; 9 vector sliders grouped under colour-coded section labels
  (`.row.m-free`, shown only for `[data-mode=free]`; the scalar-B row hidden there).
- **Reel untouched**: `enterCap()` already forces `mode='helix'` + now hides `freeFieldGrp`.
- Added a tiny permanent QA handle `window.__hx.step(φ)` (drives one frame in a throttled bg tab).
- **Verified** (node integrator + real browser): default helix r=14.6 mm/65.6 ns climb 14 world;
  −q & anti-parallel-B mirror handedness; B=0 → clean parabola; tilted B(0.6,1,0.4) exercises all
  3 axes (true 3D); all-zero stays at origin; B-only regression clean; no console errors.


Helical path of a charged particle in a **uniform magnetic field**, built with the
`acadxl-threejs-reels` skill. Deliverable = the 9:16 reel `AcadXL-Helix3D.mp4`.

## The physics shown
- Velocity splits: `v∥ = v cosθ` (along **B**) and `v⊥ = v sinθ` (across **B**).
- Across **B** → circle, **radius `r = m v⊥ / (qB)`**.
- Period `T = 2πm/(qB)` (same for every turn, independent of speed).
- Along **B** → uniform drift → **pitch `p = v∥ T = 2π m v∥ /(qB)`** (rise per turn).
- Circle + drift = a **helix**.

## Reel beats (~29.7 s, constant angular speed = physically honest)
1. title card →
2. **top view** (camera straight down **B**): charge enters, goes round **one full circle**; radius `r` marked →
3. camera **slowly tilts top→side** while the charge keeps going (helix revealed, "drifts upward") →
4. **side view**: it's a helix; **pitch `p`** marked with a double-arrow + guide ticks (one turn) →
5. result card (r, T, pitch formulas, staged) →
6. AcadXL outro lock-up.

## Key implementation notes (`src/main.js`)
- **Camera** = spherical `setCam()` with a *continuous, non-degenerate up* vector
  `up = (-sinEl·sinAz, cosEl, -sinEl·cosAz)` → a true straight-down top view (perfect
  circle) at `el = π/2` with no gimbal flip, smoothly tilting to side at `el ≈ 0.14`.
  Reel owns the camera (`setCam`); interactive uses OrbitControls.
- Helix `posOf(phi) = (R cosφ, (PITCH/2π)φ, R sinφ)`; trail = a **Line2/LineMaterial**
  fat line rebuilt each frame up to `state.phi` (revealed progressively).
- Uniform **B** = 3×3 grid of faint vertical `ArrowHelper`s + dashed axis; from the
  top they foreshorten to faint marks, from the side they read as vertical field arrows
  (kept faint, small cones, so head-on cones don't read as solid polygons).
- Framing: TOP `rad 9.0, ty 0.8`; SIDE `rad 11.5, ty 2.3` (the wider side rad keeps the
  pitch arrow + `p` label inside the 9:16 visible width — they were clipped at 9.8).

## Build & render
- `node build.mjs` → self-contained offline `dist/index.html` (Three.js + logo inlined).
- Render: no local puppeteer — borrow it from `../AcadXL-ScrewGauge-3D`
  (`RHEO_DIR=… node render.mjs` from there) → `dist/reel.webm`.
- **Slow-motion guard:** the screencast webm is tagged at ~45 s PTS for a ~29.7 s real
  capture. The skill's `render-mp4.sh` CFR-intermediate guard *under-corrected* here
  (gave 36 s), so transcode straight from the webm:
  `setpts=(captured/webm_last_pts)*PTS, fps=30, …` → exact 29.7 s realtime. Always
  ffprobe the final file.

## 2026-06-25 — v3 (Mohit reel feedback)
- **Pentagon at centre removed.** It was the B-field `ArrowHelper` at grid (0,0): its
  5-sided cone, seen straight down the field in the top beat, read as a pentagon. Fix =
  skip the centre arrow + replace ALL field arrows with a custom `fieldArrow()` (thin
  cylinder shaft + 20-sided `ConeGeometry` head) → round arrowheads, no polygon from any
  angle. Field opacity raised 0.16→0.32; central axis line recoloured to the field cyan.
- **One full camera orbit during the helix.** After the top→side tilt, a single linear
  `tween(6000)` sweeps `CAM.az` a full −2π while `state.phi` advances exactly 2π — so the
  camera orbits once, synced to one particle revolution, then `CAM.az` is normalised back
  to the side view to mark the pitch. Phi budget retimed: tilt now 2π→4π (one turn),
  orbit 4π→6π (one turn), pitch settle 6π→PHI_MAX.
- Re-rendered: captured 40.4 s, webm last-pts 48.12 → setpts factor 0.8396; final
  `AcadXL-Helix3D.mp4` = 1080×1920, **40.40 s** (video+audio+container all match).

## 2026-06-25 — render-pipeline trap (cost several wrong mp4s)
**The "borrow puppeteer from ScrewGauge" technique silently broke.** ScrewGauge's
`render.mjs` was edited since the original build — it now loads its OWN `dist/index.html`
(the screw gauge) and writes `dist/lesson.webm`, ignoring `RHEO_DIR` for the URL. So
`cd ScrewGauge && RHEO_DIR=Helix node render.mjs` rendered the **screw gauge**, not the
helix, and left `Helix/dist/reel.webm` as a STALE original-session file. Transcoding that
stale webm produced mp4s with the OLD helix content (pentagon, old field, no orbit) even
though src + dist were correct. Symptom: frame-0 extract showed *"Meet the screw gauge."*
**Fix / correct recipe:** run HELIX's OWN `render.mjs` (it uses `DIR=RHEO_DIR` for both the
URL and the `reel.webm` output) but from a folder where puppeteer resolves:
`cp render.mjs ../AcadXL-ScrewGauge-3D/helix-render.mjs && cd ../AcadXL-ScrewGauge-3D &&
RHEO_DIR=~/Downloads/AcadXL-Helix-3D node helix-render.mjs`. ALWAYS verify by extracting
frame 0 of the actual webm/mp4 and eyeballing it BEFORE declaring done — `rm dist/reel.webm`
first so a stale file can't masquerade as a fresh render. v3 reel = 38.4 s.

## 2026-06-25 — tilted-axis orbit (Mohit: vertical-B spin "not a good effect")
The orbit beat orbited the camera about vertical B (az sweep at fixed el) — that's spinning
the helix on its own axis, reads flat. Replaced with an orbit about a TILTED axis: a new
`camFree` flag pauses `setCam()` so the beat sets `camera.position/up` directly. Orbit axis
`orbAxis = (sin β, cos β, 0)`, β≈0.46 (~26° off +y); the camera offset is rotated about it
via `applyAxisAngle` for one full turn (synced to one particle rev), with `camera.up = orbAxis`
so B visibly tips on screen. Short eased roll-in (up: vertical→orbAxis) and roll-out
(orbAxis→vertical) bracket the orbit so `setCam()` resumes with no roll snap. Reel ≈ 39.7 s.

## node
`node` lives at `~/.local/node-current/bin/node` (not on the non-interactive PATH —
`export PATH="$HOME/.local/node-current/bin:$PATH"` first). `node_modules` is symlinked
to `../AcadXL-Solenoid-3D/node_modules` (three + esbuild).

## 2026-06-24 — v2 (Mohit feedback)
- **Top-view circle now closes on itself.** The top beat traces a FLAT circle: a live
  `pitchCur` starts at 0, so straight down the end meets the start. As the camera tilts
  it MORPHS into the helix — `tween(pitchCur: 0→PITCH)` runs inside the tilt `Promise.all`
  (smooth, no hard cut). `yOf`/`posOf` read `pitchCur` (not the const).
- **Pitch reduced** `PITCH 1.55 → 0.95` (tighter coils).
- **Velocity components shown** — `velLabel()` + a `velGrp` of three `ArrowHelper`s on the
  particle: `v⊥` (across B, drives the circle, shown from the top beat), `v∥` (along B, the
  drift — its length grows with `pitchCur` so it appears as the helix forms), and the
  resultant `v`. Toggled by the `vel{perp,para,tot}` flags per beat; `updateVel()` in
  `applyState`. Subscripts ⊥/∥ drawn in Arial (no tofu).
- Side camera now `az = 0` (look along −Z) + `PHI_MAX` ends at `φ ≡ π/2`, so at rest `v∥`
  is vertical and `v⊥` horizontal → a clean right-triangle decomposition; pitch bracket
  moved to the RIGHT (`px = +1.95`) so it doesn't collide with the left-pointing `v⊥`.
  `SIDE = {az:0, el:0.14, rad:12, ty:1.5}`. Final reel ≈ 32.4 s.
- Interactive sim HTML chrome deliberately left as-is ("html is poor, work on it later").

## 2026-06-26 — interactive UI polish (the "work on it later" chrome)
Turned the looping demo into a real playground. The reel (`__playReel`/`AcadXL-Helix3D.mp4`)
is untouched — all new code is gated `if (!lessonActive)` and `enterCap()` resets every
interactive override (`Rlive=R`, `chiral=1`, charge glyph/colour, field visible) so a capture
always renders the tuned reel geometry.

- **Draggable glass control panel** (`#panel`) — grip-header drag (pointer-capture, free-roams
  the page), minimise-to-pill via `#pmin`. Hidden during capture (`body.cap #panel`).
- **Live physics sliders**: Field `B` (0.5–3 T), Speed `v` (0.5–3 ×10⁶ m/s), Angle `θ` (15–85°),
  and a `+q / −q` segmented toggle. `recompute()` uses a proton-like m,q so the readouts are
  honest: `r=mv⊥/qB`, `T=2πm/qB`, `p=v∥T` shown in mm / ns / mm (default 1 T, 2×10⁶, 75° ⇒
  20.2 mm, 65.6 ns, 34.0 mm). World units = `SC·metres`, `SC=60` (tuned so default r≈1.2 world).
  `R`/`pitch` are now LIVE: `Rlive` + `pitchCur` drive `posOf`; the ratio `p/r=2π cotθ` is
  physically honest, so θ visibly stretches/tightens the coil.
- **Charge sign** flips `chiral` → mirrors the helix handedness in `posOf` (`chiral·R sinφ`),
  swaps the `+`/`−` sprite, and recolours the particle+glow (orange→`chargeNeg` cyan-blue).
- **Play/Pause** (`playing` flag gates the idle `phi` advance), **Replay** (phi→0, resumes),
  and **v⊥ / v∥ / field** checkboxes. Interactive `updateVel()` branch draws an honest
  right-triangle decomposition whose arm lengths are set by θ only (`VLEN·sinθ`, `VLEN·cosθ`).
- Default interactive camera set explicitly (idle uses OrbitControls): `pos(8.5,6.5,10.5)`,
  `target(0,2.6,0)` frames ~2.6 turns; `TURNS_I=2.6`.

## 2026-06-26 — three scenarios (B only / E∥B / E⊥B) + turn count
Added a **scenario selector** (`mode` = `helix` | `epar` | `ecross`) at the top of the panel;
rows show/hide per mode via `#panel[data-mode]` / `[data-rest]` CSS. `posOf()` branches by mode;
`recompute()` fills a per-mode `geom` + the dynamic `#readout`. `fitCamera()` samples the path's
bbox and frames it (3/4 view for helix/epar, face-on for ecross). The reel is untouched —
`enterCap()` forces `mode='helix'`, resets `Rlive/chiral`, and hides the new field groups.

- **Turns**: `TURNS_I = {helix:5, epar:3, ecross:3}` (was a single 2.6 — Mohit: "very few").
  Field arrows lengthened to 11 to span the taller helix; idle step 0.018→0.024.
- **helix (B only)** — unchanged constant-pitch helix; readouts r, T, p.
- **E ∥ B** — circle in xz, v∥ uniformly accelerates → helix with **growing pitch**. SI-honest:
  `y = SC·(v∥·t + ½·a·t²)`, `a=qE/m`, `t=φ/ω`. Warm `eParGrp` E-arrows beside the B arrows.
  Readout r, T, **Δv∥/turn = 2πE/B**. E range small (0.02–0.25 ×10⁶ V/m) so it stays framable.
- **E ⊥ B** — B into the page (`crossGrp` = ⊗ canvas-sprite grid, no glyph/tofu) + vertical E
  arrows; motion in the xy-plane. Trochoid `x=r₀φ+b·sinφ`, `y=chiral·(−b(1−cosφ))`,
  `r₀=v_d/ω`, `b=(v₀−v_d)/ω`, `v_d=E/B`. **From rest** (v₀=0 ⇒ b=−r₀) → cycloid with cusps;
  uncheck it to reveal the **v₀ slider**: v₀<v_d curtate, =v_d straight drift, >v_d **prolate
  (loops)**. Charge sign mirrors the humps (−q humps the other way); drift is charge-independent.
  Readout v_d=E/B, T, path-type.
- Verified all four shapes in-browser (driven frames): growing-pitch helix, cusped cycloid,
  prolate loops, −q mirror; helix regression clean; no console errors.

## 2026-06-26 — bigger diagrams, more loops, more features
- **More loops**: `TURNS_I = {helix:7, epar:4, ecross:4}`.
- **Bigger**: `fitCamera()` margin tightened (1.08×, +1.2) so the path fills the frame, plus a
  horizontal **pan** (−14% of visible width along screen-right = −(dir×up)) so it sits LEFT of the
  panel. Trail width 5→6.5, charge sphere 0.135→0.17, glow 0.95→1.25, sign sprites bigger.
- **Pace slider** (`params.pace`, 0.25–3×) scales the idle `phi` step.
- **⤢ Fit button** re-runs `fitCamera()` (recover after orbit/zoom).
- **Full-path toggle** (`showFull` → `applyFull()`): draws the entire curve at once + pauses;
  `setMode()` re-applies it. Idle loop skips advancing when `showFull`.
- **Total-velocity arrow** ("v" toggle, `vel.tot`): in crossed fields it's the only velocity shown,
  drawn from a numeric tangent `velAt(φ)=posOf(φ+ε)−posOf(φ−ε)`; in helix/epar it's the resultant.
  **Fix (Mohit):** in the cycloid the speed is variable, so the arrow LENGTH must vary too — it was
  fixed at 1.5. Now `len = min(2.6, |dpos/dφ|/r₀ · 0.95)` where `|dpos/dφ| = |velAt|/2ε` and `r₀`
  (=v_d/ω world) is the drift scale. Gives 0 at the cusps, ~2·v_d (len≈1.9) at the arch tops,
  scale-independent of E/B. Verified: 0 / 1.34 / 1.9 / 1.34 / 0 over one arch.

### QA gotcha — backgrounded tab freezes rAF
Claude-in-Chrome drives a **background** tab, where the browser throttles
`requestAnimationFrame` to zero — so `state.phi` advances exactly one frame then "freezes" and
the trail looks missing. The sim is fine; it only animates in a focused tab. To QA the path in
a bg tab, drive a frame manually (temp `window.__hx.step(phi)` calling `applyState()` +
`renderer.render()`), screenshot, then remove the hook before the final build. Verified: coil
renders cleanly, B↑ halves r/T/p, −q mirrors handedness + turns blue, no console errors.

## 2026-06-24 — ownership moved to the interactive session + audio-tail fix
First built via the Telegram bridge; ownership was then moved to the interactive Claude
session. The bridge was stopped cleanly (`launchctl bootout gui/501/com.acadxl.telegram-bridge`,
reversible via `launchctl bootstrap`) to avoid a two-driver race on these files.
Source reviewed (physics + beats correct) and re-rendered clean (NO_CONSOLE_ERRORS).

Final render note: `render-mp4.sh`'s setpts guard DID land the **video stream** at realtime
(889 frames @ 30 fps = 29.63 s ✓), but `-shortest` left a ~5.6 s **silent-audio tail**, so the
container probed 35.2 s (frozen tail on the outro). Fix = remux keeping the corrected video and
a length-matched silent track: `ffmpeg -i in.mp4 -f lavfi -i anullsrc=… -map 0:v -map 1:a
-c:v copy -c:a aac -t 29.64 …`. Always ffprobe BOTH the video-stream and format durations; if
format >> stream, trim the audio tail. Final = `AcadXL-Helix3D.mp4`, 29.64 s.
