# AcadXL · Helix 3D

Offline, self-contained **Three.js** simulation + vertical reel of a charged particle moving in
electromagnetic fields — built for JEE/NEET physics teaching.

## Interactive sim (`dist/index.html`)

A single offline HTML file (Three.js + assets inlined — no internet needed). Drag to orbit,
scroll/pinch to zoom. A draggable control panel drives three scenarios:

| Scenario | Field setup | Path |
|----------|-------------|------|
| **B only** | uniform **B** | helix — constant pitch (`r = mv⊥/qB`, `T = 2πm/qB`, `p = v∥T`) |
| **E ∥ B** | E parallel to B | helix with **growing pitch** (v∥ accelerates, Δv∥/turn = 2πE/B) |
| **E ⊥ B** | crossed fields | **cycloid** from rest, or **trochoid** (curtate / straight drift / prolate loops) with a v₀ slider |

Controls: B / v / θ / E / v₀ sliders, **+q / −q** (mirrors the path), live readouts, play-pace,
fit/recenter, full-path, and velocity / component / field toggles. The crossed-field velocity
vector varies in length with the real (changing) speed — zero at the cusps, maximum at the arch tops.

## Reel

`AcadXL-Helix3D.mp4` — a 1080×1920 explainer of the helical path (top-view circle → tilt → pitch & radius).

## Build

```sh
node build.mjs          # → self-contained index.html + dist/index.html
open dist/index.html    # run it
```

Requires Three.js + esbuild (see `package.json`). `node_modules` is shared via a sibling symlink.

---
*AcadXL — Education with Discipline.*
