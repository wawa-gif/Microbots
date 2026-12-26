# SWARM — Gesture-Controlled Programmable Matter

An experimental 3D human-computer interaction system built with **React**, **TypeScript**, **Vite**, **Three.js**, **WebGL/GLSL**, **MediaPipe Tasks Vision**, **Zustand**, and **IndexedDB**.

## Architecture

- **`src/engine/particles/ParticleBuffer.ts`** — Structure-of-Arrays (SoA) TypedArray pool for up to 50,000 simulated microbots with zero-GC per-frame updates.
- **`src/engine/physics/`** — Frame-rate-independent semi-implicit Euler physics, O(n) chained `SpatialHash` boids flocking, curl-like turbulence, vortex, gravity, spring-target assembly, and 9 gesture force handlers.
- **`src/engine/geometry/`** — Procedural organic sphere, 8 construction primitives, articulated 21-landmark hand volume sampler, and `.OBJ` / `.GLB` / `.GLTF` surface sampler (`MeshSurfaceSampler`).
- **`src/engine/rendering/` & `src/shaders/`** — Single-draw-call GPU point cloud, ASCII glyph texture atlas, and Hybrid dot+ASCII rendering with depth attenuation, 4×4 Bayer dithering, motion trails, glitch pulses, bounding boxes, and optional 3D tracking diagnostics.
- **`src/tracking/`** — Local-only MediaPipe `HandLandmarker` (up to 2 hands, 21 landmarks/hand, GPU→CPU fallback, ~30 Hz throttling), palm-size calibration, hysteresis gesture recognition, priority state machine, and full-parity mouse/keyboard fallback.
- **`src/modes/`** — `01 SANDBOX`, `02 CONSTRUCT`, `03 MIRROR`, `04 RECONSTRUCT`, `05 PHYSICS`.

## Running Locally

```bash
npm install
npm run dev
```

Build & typecheck:

```bash
npm run typecheck
npm run build
```

## Controls

### Hand Gestures (local webcam processing only)
| Gesture | Effect |
| --- | --- |
| Open Palm | Summon / attract swarm |
| Closed Fist | Compress into dense core |
| Pinch (thumb + index) | Grab and drag matter |
| Index Finger | Draw / construct trajectories |
| Two Hands | Stretch, compress, rotate, deform |
| Two Fingers | Split into two independent groups |
| Fast Swipe | Disperse directionally |
| Wrist Rotation | Spin held structure with momentum |
| Rapid Fist Release | Radial burst explosion |

### Mouse & Keyboard Fallback
- **Left-drag**: Pinch / Draw (in Construct Draw tool)
- **Hold `A`**: Open palm attraction
- **Hold `C` / release**: Compress / radial burst
- **Hold `T` + drag**: Virtual two-hand stretch & rotate
- **`Q` / `E`**: Wrist rotate
- **`S` / `D`**: Split / swipe disperse
- **Right-drag**: Orbit camera
- **Scroll / `Shift`+Scroll**: Cursor depth / camera zoom
- **`1–5` / `H` / `R`**: Switch mode / cinematic mode / reset swarm
- **`Ctrl+Z` / `Ctrl+Y`**: Undo / Redo (Construct mode)
