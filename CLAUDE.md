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
- **`free`** (full 3-D sandbox) — **B, E, v₀ each an arbitrary vector** (per-component sliders
  −3…+3, so zero/negative are first-class). NOT analytic: `buildFreePath()` integrates the
  Lorentz force `a=(q/m)(E+v×B)` with **RK4** → `freePts[]`, then `posOf` interpolates it. Live
  origin arrows show B (cyan) / E (warm) / v₀ (green). Every classic case emerges from this one.

`posOf(phi)` and `recompute()` branch on `mode`; `fitCamera()` frames + pans each path.
Physics uses proton-like m,q so readouts are realistic. Charge sign flips handedness/curl.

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
