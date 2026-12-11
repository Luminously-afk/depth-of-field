# Depth Of Field Simulator

A web application that allows you to figure out the depth of field of a camera lens. You can adjust the aperture, focal length, and distance to the subject to see how the depth of field changes. The application also shows the hyperfocal distance and the near and far limits of the depth of field. [Live Demo](https://jherr.github.io/depth-of-field/)

Built with React, TypeScript, Vite, and Chakra UI.

## Credits and improvements

Based on [Depth of Field by Jack Herrington](https://github.com/jherr/depth-of-field). Credit for the original application and design belongs to Jack Herrington and the original contributors. The original MIT license and copyright notice are retained in [LICENSE.txt](./LICENSE.txt).

This version is improved and extended by **[Benedict (Luminously-afk)](https://github.com/Luminously-afk)**. Added features and improvements include:

- Independent camera configuration comparison.
- Saved camera configurations and photography presets with browser storage.
- Optional educational explanations, formulas, and worked examples.
- Integrated Three.js scene with camera height, tilt, horizontal rotation, and a live camera POV.
- Shared optical calculation utilities, input validation, and regression tests.

Source and contributions for this version: [Luminously-afk/depth-of-field](https://github.com/Luminously-afk/depth-of-field).

## Features

- Interactive 3D DoF scene with a draggable subject and a 2D fallback
- Near focus, far focus, total DoF, and hyperfocal readouts
- Metric / Imperial units
- Preset sensor sizes (webcam → medium format) plus a **Custom** sensor option
- 35mm-equivalent focal length for cropped sensors
- Diffraction warning when the aperture is small enough to soften the image
- Quick presets for common camera/lens setups
- Light and dark modes

## Integrated 3D visualization

### Camera scene presets

The **Camera scene preset** selector beside the monitor applies Portrait, Landscape, Street, Close-up, Environmental Portrait, Sports / Action, or Low Light settings with one selection. These starting points follow familiar [camera scene-mode conventions](https://onlinemanual.nikonimglib.com/d7500/en/07_scene_mode_01.html); they do not guarantee a photographic result.

Each preset sets focal length, aperture, sample focus distance, shutter speed, ISO, and auto white balance in photo/manual exposure mode. Focal length adapts to the current sensor crop factor, and the selected lens's zoom and aperture limits are respected. Exposure uses the existing lighting calculations with the current light, filters, and picture-profile ISO floor. Gear, subject, lighting, filters, and viewpoint remain as chosen. When exposure targets cannot be met, the preset reports the limitation.

Settings apply once: manual edits remain available and **Reapply** recalculates for changed lighting. The selection records the last applied preset rather than enabling continuous automation. Existing saved configurations continue to store optical settings; they do not store the exposure settings added by these scene presets.

### Scene and monitor

The scene editor and monitor render the **same scene** through separate cameras. The existing height, tilt, subject distance, focal length, aperture, sensor, and subject controls drive the photography camera. Horizontal rotation adds left/right composition. The existing distance control also sets focus distance; moving or rotating the camera does not change the optical readouts. Reset camera position restores height, tilt, and rotation.

Drag empty space to orbit the editor, right-drag to pan, and scroll to zoom. Touch supports orbit and two-finger pan/zoom; arrow keys pan when the editor is focused. Drag the subject to change its distance. **Reset editor view** frames the current setup. Editor navigation never changes the photography camera or its POV.

Green, blue, and orange planes mark the near, focus, and far distances calculated by `optics.ts`. Guides rotate with the photography camera. Infinite far limits have no closing plane, and finite limits beyond 50 m are identified as outside the guide range. These are acceptable-sharpness guides, not physical sharpness boundaries.

The monitor retains exposure, white balance, filters, log/LUT preview, grain, and HUD controls. Its image comes from the actual photography camera, with the optical engine's vertical FOV and the sensor aspect ratio; non-3:2 sensors are letterboxed instead of stretched. Presets retain their existing nominal heights with conventional format aspect ratios; custom sensors use both entered dimensions. The preview adds bounded thin-lens defocus using the original monitor's blur formula, now shared in `optics.ts`.

The implementation uses [Three.js](https://threejs.org/) and its [OrbitControls](https://threejs.org/docs/pages/OrbitControls) directly, with no additional React renderer dependency. Renderers load separately from the main UI, render on changes, cap pixel density, resize with their containers, and dispose of GPU resources on unmount. If WebGL 2 is unavailable or a context is lost, both views use the existing SVG visualization. Horizontal rotation requires 3D; other controls remain available.

Limitations: models are procedural illustrations; blur is capped at a 12-pixel radius and can soften object edges. This is not a physically complete lens, diffraction, motion blur, or lighting simulation. Camera positioning is session-only, as before; saved configurations and comparison continue to use optical settings, with comparison retaining its compact 2D diagrams.

## Getting Started

These instructions will get you a copy of the project up and running on your local machine for development and testing purposes.

### Prerequisites

- [Node.js](https://nodejs.org/) 18 or newer
- npm (bundled with Node). Yarn or pnpm work equally well.

### Install & run

```bash
npm install
npm run dev
```

Vite prints a local URL (default `http://localhost:5173`). Open it in a browser; edits hot-reload automatically.

### Build for production

```bash
npm run build
```

The optimized output is written to `dist/`. Preview the production build with:

```bash
npm run preview
```

### Scripts

| Command           | What it does                                |
| ----------------- | ------------------------------------------- |
| `npm run dev`     | Start the Vite dev server with hot reload   |
| `npm run build`   | Type-check (`tsc`) and build to `dist/`     |
| `npm run preview` | Serve the production build locally          |
| `npm run lint`    | Run ESLint over the `ts`/`tsx` sources      |
| `npm test`        | Run unit and Playwright browser tests      |

Browser tests need Chromium (`npx playwright install chromium`) or a local Chrome executable specified by `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`. Tests cover optical results, camera projection, independent editor navigation, live preview pixels, exposure controls, responsive sizing, WebGL failure, comparison, and saved configurations.

## How the values are calculated

All optics are computed in `src/optics.ts` from four inputs — **focal length** (`f`, mm), **aperture** (`N`, the f-number), **subject distance** (`s`), and the selected **sensor** — plus a **circle of confusion** derived from that sensor. Distances are tracked internally in millimeters and converted to feet/inches or centimeters for display (`src/utils/units.ts`).

### Circle of Confusion (CoC)

The circle of confusion is the largest blur spot that still looks "in focus" to the viewer at normal viewing size. It scales with the sensor: a larger sensor tolerates a larger blur circle because the image is enlarged less to reach final viewing size.

Each preset sensor ships with a fixed CoC (in mm), e.g. 0.029 mm for 35mm full frame and 0.019 mm for APS-C. For a **Custom** sensor the CoC is estimated from the sensor diagonal:

```
CoC = √(width² + height²) / 1500
```

This is the common "diagonal ÷ 1500" rule of thumb (the full-frame diagonal of ~43.3 mm gives ~0.029 mm, matching the full-frame preset).

### Crop factor and 35mm-equivalent focal length

The crop factor compares a sensor's diagonal to the 35mm full-frame diagonal (≈ 43.27 mm). For a custom sensor:

```
cropFactor = 43.27 / √(width² + height²)
```

Preset sensors carry their own crop factor. The 35mm-equivalent focal length (shown for non-full-frame sensors) is simply:

```
equivalentFocalLength = focalLength × cropFactor
```

### Hyperfocal distance

The hyperfocal distance `H` is the focus distance at which everything from half that distance out to infinity is acceptably sharp. It is computed as:

```
H = f + f² / (N × CoC)
```

where `f` is focal length, `N` is the f-number (aperture), and `CoC` is the circle of confusion — all in millimeters.

### Depth of field (near and far limits)

Given the hyperfocal distance `H`, the subject distance `s`, and focal length `f`, the near and far sharp limits are:

```
near = (H × s) / (H + s − 2f)
far  = (H × s) / (H − s), for s < H
```

- **Total DoF** = `far − near`.
- When the subject is at or beyond the hyperfocal distance (`s ≥ H`), the far limit is **infinity (∞)**. The diagram clips displayed distances to its scene range.
- Values are clamped to the diagram's range so the visualization stays sane.

The **Set Hyperfocal** button focuses the subject exactly at `H`, the setting that maximizes depth of field for the current lens and aperture.

### Vertical field of view

The vertical angle of view comes from the sensor height and focal length:

```
FoV = 2 × atan( sensorHeight / (2 × f) )   // converted to degrees
```

This drives how wide the cone is drawn in the scene diagram.

### Diffraction limit

Stopping the aperture down (large f-number) eventually softens the image because the Airy diffraction disk grows larger than the circle of confusion. The Airy disk diameter is approximated as `0.001342 × N` mm, so the aperture at which diffraction begins to matter is:

```
diffractionLimitFStop = CoC / 0.001342
```

Above this f-number a warning badge is shown. Because the threshold scales with CoC, smaller sensors hit diffraction at wider apertures than larger ones.

### Units

Internally everything is inches/millimeters; `src/utils/units.ts` formats the output:

- **Imperial** → feet and inches (`12 in = 1 ft`)
- **Metric** → centimeters (`1 in = 2.54 cm`)

> These formulas use the standard thin-lens depth-of-field model. They are excellent for understanding and comparing setups, but real lenses (breathing, pupil magnification, etc.) can differ slightly from the idealized math.

## Project structure

```
src/
  App.tsx                # Shared inputs and application state
  optics.ts              # Optical engine and shared defocus math
  PhotographyScene.ts    # Shared 3D world, cameras, resources, and editor controls
  PhotographySceneProvider.tsx # React lifecycle and scene updates
  PhotographySceneContext.ts  # Typed scene context
  SceneViewport.tsx      # Editor/POV mounting and fallback
  sceneModel.ts          # Projection, unit mapping, and focus guide data
  DepthPreview.ts        # Bounded GPU defocus pass
  MonitorView.tsx        # Live POV with existing exposure effects and HUD
  PhotographyGraphic.tsx # SVG fallback and compact comparison diagrams
  selectStyles.ts        # Theme-aware styling for native selects
  utils/units.ts         # Imperial/metric formatting
  assets/                # Lens illustrations
```

## Contributing

Issues and pull requests are welcome at [github.com/jherr/depth-of-field](https://github.com/jherr/depth-of-field). Please run `npm run lint` and `npm test` before opening a PR.

## License

[MIT](./LICENSE.txt) © Jack Herrington
