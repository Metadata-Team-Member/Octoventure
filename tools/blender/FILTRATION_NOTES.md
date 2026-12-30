# River-mouth filtration station model notes

Generator: `tools/blender/filtration_unit.py` (Blender 4.5, headless). It reuses the mesh builder and palette from `tools/blender/factory_exterior.py` and the oriented shape helpers and GLB sanitiser from `tools/blender/factory_interior.py`.
Model: `src/assets/models/filtration_unit.glb`.
Not wired into the game. Phase 5 does the wiring.

Rebuild from the repository root:

    blender --background --python tools/blender/filtration_unit.py -- --out src/assets/models/filtration_unit.glb

Add `--previews <folder>` to also render `filtration_assembled.png` and `filtration_closeup.png`.

## Coordinates

glTF / Three.js, Y up, metres.

- Origin: centre of the plinth footprint. y = 0 is the ground the station stands on.
- -X: river side. The intake pipe reaches out toward -X and ends in a brass grate at about (-4.05, 0.0, -0.17), near the water's edge.
- +X: land side. The sealed waste canister stands on its cradle at (3.05, 0, 0.55).
- +Z: front. The progress dial, the rotor window and the clean outflow chute all face +Z.
- -Z: back.
- The plinth skirt reaches down to y = -0.8, so the station never hovers on a gentle slope. Nothing else goes below y = -0.8.

Overall bounds, fully assembled, including the intake pipe and the canister: x -4.14..3.59, y -0.80..3.08, z -2.01..2.19.
Plinth footprint (stone skirt): x -2.47..2.47, z -1.72..1.72, top of the deck 0.75.

## Nodes

    filtration_unit              root empty at the origin
      filter_base                plinth, brick band, brass mounting frame, intake pipe and grate, outflow chute, progress dial face and milestone marks, rotor window ring
      filter_housing             brass filter chamber, pivot (-0.55, 0.92, -0.17), matches part_filter_housing from Wing 1
      filter_rotor               brass paddle rotor in the front window, pivot (-0.55, 1.62, 0.66), matches part_pump_rotor from Wing 2
      filter_seal                ringed pressure cap on top of the housing, pivot (-0.55, 2.56, -0.17), matches part_pressure_seal from Wing 3
      filter_gauge_needle        needle on the dial, pivot (1.42, 1.20, 1.30)
      filter_water_stream        clean blue-teal outflow ribbon, sparkles and splash pool, pivot (-0.55, 0.80, 1.25)
      waste_canister             riveted dark teal and brass canister with hazard triangle and carry handle, on a brass cradle, pivot (3.05, 0.0, 0.55)
      filter_site_marker         empty marker at the origin (0, 0, 0)

Each part node has its mesh as a child whose geometry is placed in model space around the pivot, so rotating or scaling the named node moves the part about its own pivot. 7 mesh nodes, so 7 draw calls fully assembled (fewer while parts are hidden).

## Suggested visibility by story state

- Before the factory shutdown: show `filter_base` only (weathered foundation), or hide the whole model and show nothing. Hide `filter_housing`, `filter_rotor`, `filter_seal`, `filter_water_stream` and `waste_canister`. The needle can stay hidden or rest at 0%.
- Built: show `filter_housing`, `filter_rotor`, `filter_seal` and `filter_water_stream`; spin the rotor; move the needle with progress.
- Waste packaged: show `waste_canister`.

## Animation

- `filter_rotor`: spin axis is local **Z** (the rotor faces +Z, toward the front). Rotate `filter_rotor.rotation.z`. About 2.5 to 4 rad/s reads well. With reduced motion, keep it still or very slow.
- `filter_gauge_needle`: rotate around local **Z**. The dial faces +Z.
  - As modelled, the needle points at 0%: 220 degrees in standard maths angles (0 = +X, counter-clockwise), which is down and to the left when seen from the front.
  - Sweep: **clockwise** when seen from the front, **-260 degrees** in total, to 100%.
  - In Three.js, `filter_gauge_needle.rotation.z = -Math.PI * 260 / 180 * (progress / 100)`, where progress is 0..100. Negative rotation.z is clockwise when looking at the dial from +Z.
  - Milestone needle directions (seen from the front): 0% down-left, 25% left and slightly up (circle mark), 50% straight up (triangle mark), 75% up-right (square mark), 100% down-right (diamond mark). Checked with renders at 0, 25, 50, 75 and 100.
- `filter_water_stream`: hidden until the station is built. A gentle bob (about 0.02 m) or a slight scale pulse makes it sparkle. With reduced motion, keep it still.
- Parts can pop in with a short scale from 0.6 to 1 when the station is built.

## Progress dial (colour-blind safe)

Dial centre (1.42, 1.20, 1.30), face radius about 0.52, on the front (+Z). Milestone marks, each a different shape plus a bold rim tick:

| Progress | Mark |
| --- | --- |
| 0% | small bar at the start (down-left) |
| 25% | circle (left) |
| 50% | triangle (top) |
| 75% | square (right) |
| 100% | diamond (lower right) |

## Waste canister

Pivot (3.05, 0, 0.55), bounds x 2.51..3.59, y 0..1.93 (handle top), z 0.04..1.07. The hazard triangle emblem is embossed on the +Z side. Hidden until Vesper packages the waste at 100%.

## Colliders (axis-aligned boxes, local, x0 x1 y0 y1 z0 z1)

    filter_plinth        -2.47  2.47  -0.8  0.75  -1.72  1.72
    filter_intake_pipe   -4.14 -2.30  -0.3  1.40  -0.45  0.12
    waste_canister        2.51  3.59   0.0  1.93   0.04  1.07    (only while the canister is visible)
    outflow_lip          -1.00 -0.10   0.0  0.42   1.77  2.13

The intake pipe is optional as a collider; it lies low on the river side.

## Recommended seed-45 river-mouth site

Derived from the river geometry, so it works on any seed:

1. Take the main river nodes `world.creek` that still carry a width (`p.r != null`) and pick the node whose progress `p.s` is closest to **0.965**. On seed 45 that node is (217.96, 402.70), width r 5.98, water height H 0.14.
2. Estimate the downstream tangent from the nodes two before and two after it, and take the horizontal normal that points to the **east bank** (positive x).
3. Place the station origin **11.0 m** from that node along the east normal.
4. Yaw: `rotation.y = Math.atan2(-nz, nx)`, where (nx, nz) is that east normal, so local -X points back toward the river.

Seed 45 result: origin **(228.96, 403.00)**, ground height 0.27, yaw **-0.028 rad** (-1.6 degrees). The intake grate tip lands near (224.9, 402.7), about 7.0 m from the river centre line (river half-width about 6.0 plus the drawn ribbon edge), on ground at 0.11, right at the water's edge. The footprint height span is about 0.16 m, and no collider, prop, hide or gather item lies within 7 m.

Other seeds: the same rule gives a flat east-bank spot, but on some seeds a crab pot, pipe, shell hide or tree stands within about 5 m (for example seeds 2 and 77). If the spot is blocked, slide it along the east bank by trying offsets of the anchor `s` (0.955, 0.96, 0.97) and small changes of the distance (10.5 to 12.5 m), and pick the first clear, dry, gently sloping candidate. Keep the intake pointing at the river.

## Materials and size

- One material, `FactoryToon`, double sided, vertex colours in COLOR_0 (normalized unsigned bytes, VEC4), no textures, no images.
- 193,036 bytes, 5,470 triangles.
- glTF metadata: generator "Octoventure", copyright "Octoventure", no extras.
