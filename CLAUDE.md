# AcadXL-Helix-3D — project guide

Offline, self-contained Three.js project: a **9:16 reel** *and* an **interactive sim** of a
charged particle moving in electromagnetic fields. Built with the `acadxl-threejs-reels` skill.

## Two deliverables, one codebase
- **Reel** — `AcadXL-Helix3D.mp4` (1080×1920, ~39.7 s). The finished, tuned animation.
- **Interactive sim** — `dist/index.html` (offline, OrbitControls). A teaching playground with a
  draggable control panel.

The two share the scene. **The reel must never break.** All interactive code is gated
`if (!lessonActive)`, and `enterCap()` (the reel/capture entry) resets every interactive override
(`mode='helix'`, `Rlive`, `chiral`, charge colour/glyph, field groups) so a capture always renders
the original tuned geometry.

## Interactive scenarios (`mode`)
- **`helix`** (B only) — uniform B → helix, constant pitch. `r=mv⊥/qB`, `T=2πm/qB`, `p=v∥T`.
- **`epar`** (E ∥ B) — E accelerates v∥ → helix with **growing pitch**. Readout Δv∥/turn=2πE/B.
- **`ecross`** (E ⊥ B) — B into page, E up → **cycloid** (from rest) or **trochoid**
  (curtate/straight/prolate-loops) via a v₀ slider. Drift v_d=E/B. The velocity "v" arrow length
  tracks the **variable** speed (0 at cusps, ~2v_d at arch tops).
- **`free`** (full 3-D sandbox) — **B, E, v₀ each an arbitrary vector**. NOT analytic:
  `buildFreePath()` integrates the Lorentz force `a=(q/m)(E+v×B)` with **RK4** → `freePts[]` (with
  an **adaptive world scale** so drift-dominated paths still fit ~14 world units), then `posOf`
  interpolates it. Every classic case (helix, anti-parallel, parabola, cycloid, drift) emerges here.
  The Free-3D **toolbox**:
  - per-vector **polar controls** — magnitude (stretch) + tilt θ + spin φ (rotate); spherical
    angles reach every direction incl. "opposite". `vecFromPolar`/`syncVec` derive xyz.
  - **🎲 randomize** (per-vector + global), **⟳ auto-rotate** (spins φ, morphs the path live via
    `freeSpin`), **↺ reset**, **auto-fit**.
  - **drag a vector** (mouse/finger) to aim+resize it — `vectorDrag()` raycasts tip handles /
    cone heads, capture-phase pointer to preempt OrbitControls.
  - **anchor origin** (`fitCamera` targets (0,0,0) exactly, no pan → origin pinned through orbit),
    a small **origin marker**, and **dotted x/y/z axes** (`fatDashed` + toggle).
  - thick lines: vectors are solid `makeVecArrow` shafts (not 1px); trail 9.5 / ghost 3.6; a faint
    full-path **ghost** so the whole shape is always visible.

`posOf(phi)` and `recompute()` branch on `mode`; `fitCamera()` frames each path (origin when
anchored). Physics uses proton-like m,q so readouts are realistic. Charge sign flips handedness/curl.
`window.__hx` is a small QA handle (`step(φ)`, `diag()`, `tipScreen`/`originScreen`) — drives a
frame in a throttled bg tab (rAF freezes there) and runs `controls.update()` so orbit reads fresh.

## Build & run
- `node build.mjs` → writes self-contained `index.html` + `dist/index.html` (Three.js + logos inlined).
- Open `dist/index.html` in a real browser (`open dist/index.html`). **node** lives at
  `~/.local/node-current/bin` (not on the non-interactive PATH — export it first).
- `node_modules` is a symlink to `../AcadXL-Solenoid-3D/node_modules` (three + esbuild).

## Render the reel
See `DEVNOTES.md` → "Build & render". Borrow puppeteer from a peer project; **run Helix's own
`render.mjs`**, `rm dist/reel.webm` first, verify frame 0. ffprobe both stream & format durations.

## Gotchas (full detail in DEVNOTES.md)
- **Backgrounded tab freezes `requestAnimationFrame`** → animated sims look frozen in headless QA
  but are fine in a focused tab. Drive a frame manually to verify.
- Render slow-motion guard / silent-audio tail; the "borrow ScrewGauge puppeteer" stale-webm trap.

DEVNOTES.md is the running changelog — append to it at each session end.
