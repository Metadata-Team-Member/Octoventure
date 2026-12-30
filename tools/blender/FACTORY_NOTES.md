# Factory exterior model notes

Generator: `tools/blender/factory_exterior.py` (Blender 4.5, headless).
Model: `src/assets/models/factory_exterior.glb`.
Not wired into the game. Phase 2 does the wiring.

Rebuild from the repository root:

    blender --background --python tools/blender/factory_exterior.py -- --out src/assets/models/factory_exterior.glb

Add `--previews <folder>` to also render three preview images.

## Coordinates

glTF / Three.js, Y up, metres, same local frame as the existing `factory` prop.

- Origin: centre of the footprint, at ground level (y = 0). The plinth skirt runs down to y = -1.5, like the old prop, so it sits on the levelled yard pad.
- +Z: front. The big door with the combination lock faces +Z.
- +X: river side. -X: left side. -Z: back, where the chimneys stand.
- The existing prop is placed with `rot: 0`, so +Z faces south (toward the sea) and +X faces east.

## River-facing side

+X (local east). On the fixed world (seed 45) the factory stands at about (-159.6, -580.8) and the nearest point of the river is about 188 m to the east (dx about +184, dz about -40). Other seeds checked put the river 250 m to the east as well. The outflow pipe, its murky drips and the channel all sit on the +X side and run outward along +X.

## Size

- Building walls: 22.0 x 14.0 (x -11..11, z -7..7), same as the old factory. Plinth: 22.9 x 14.9.
- Wall top y = 8.0. Sawtooth ridges reach about y = 10.4.
- Chimney tops are kept at the old `FACTORY_STACKS`: (-6, 19.0, -4) and (-1.5, 15.2, -4.5).
- Yard props spread out to about x -13.7..18.2 and z -11..10.4 (fence, sign, barrels, crates, channel).
- Old collider: `_addBox(f.x, f.z, 11.2, 7.2)` with half extents 11.2 x 7.2, i.e. the 22.4 x 14.4 footprint.

## Existing factory in code

- `src/world/areas.js` (around line 917): the wasteland block picks `flatSpot(-170, -585, ...)`, levels a 24 x 16 yard pad, places `prop('factory', f.x, f.z, { rot: 0, y, collide: false, extra: { fixedY: true } })`, adds the box collider, pushes `landmarks` kind `factory`, and sets `w.smoke` from `FACTORY_STACKS`.
- `src/world/props.js`: `factory` geometry comes from `blenderPropFarm('factory')` in `props_farm.glb`, with a procedural fallback. `FACTORY_STACKS = [[-6, 19.0, -4], [-1.5, 15.2, -4.5]]`.
- `src/world/propsFarmModel.js`: loads `props_farm.glb` and merges the `factory` node into one vertex-coloured geometry. That loader flattens nodes, so it cannot keep the door, wheels or fan as separate moving parts.
- `src/world/worldView.js` (around line 1227): smoke puffs rise from `w.smoke`.
- `scripts/bands.mjs`: checks that the factory landmark exists and that `w.smoke` has 2 entries.

## Nodes

    factory_exterior            root empty at the origin
      factory_body              everything static: walls, roof, chimneys, pipes, puddles, channel, weeds, sign, fence, barrels, crates, warning lights, door frame
      factory_fan               pivot at the cog centre (0.9, 6.35, 7.2); spin around local Z
        factory_fan_mesh
      factory_fan_bracket       static bracket behind the cog
      factory_oil_drips         pivot at the downpipe spout (-10.6, 0.95, 8.04), front-left; animate falling drops
        factory_oil_drips_mesh
      factory_outflow_drips     pivot at the outflow mouth (13.66, 1.0, 2.6), river side
        factory_outflow_drips_mesh
      factory_smoke             pivot at the tall chimney top (-6, 19.0, -4)
        factory_smoke_puffs
      factory_smoke_small       pivot at the short chimney top (-1.5, 15.2, -4.5)
        factory_smoke_small_puffs
      lock_door                 hinge pivot at the left edge of the door (0.2, 0.4, 7.12); swing around local Y
        lock_door_mesh
        lock_handle             big ring pull, lower right of the door
        lock_panel              brass panel pivot (3.55, 2.75, 7.34) in root space
          lock_panel_mesh
          lock_slot_0 .. lock_slot_5    each holds its slot window, shape glyph and pointer notch
            lock_slot_N_mesh
            lock_wheel_N        tumbler, pivot at the wheel centre; axle along local X

Slot shapes, left to right, matching the Case File order: 0 circle, 1 triangle, 2 square, 3 star, 4 diamond, 5 hexagon. Each glyph is an outlined emboss (dark outline, cream rim, teal centre), so the slots are told apart by shape, not colour. The three warning lights above the door are shape-coded the same way: triangle, circle, diamond.

Each wheel has ten positions marked with raised pips (a double dark pip marks the start position, alternating bars and dots mark the rest). There are no numerals and no text anywhere on the model. The sign panel is blank apart from a painted gear emblem.

## Pivots and animation for Phase 2

- `lock_door`: rotate around Y. Seen from the front, the hinge is on the left. Swinging the door outward (toward +Z) is a negative rotation around Y, up to about -100 degrees. Check the sign in game.
- `lock_wheel_N`: rotate around local X. One step is 36 degrees (TAU / 10). The wheel's front face looks toward +Z.
- `factory_fan`: rotate around local Z, slowly and continuously.
- `factory_smoke` and `factory_smoke_small`: the puffs are modelled in place. Either animate them (rise, drift, fade by scaling) or hide them and keep the existing instanced smoke, which already starts at these same chimney tops.
- Drip nodes: bob the drops downward and reset, or scale them.

## Materials and size

- One material, `FactoryToon`, vertex colours in COLOR_0 (linear), no textures, no images.
- About 20,000 triangles, about 1.24 MB.
- No LOD: the existing props do not use LODs (only the landscape does).
- glTF metadata: generator "Octoventure", no extras.

## Phase 2 wiring checklist

1. Load `factory_exterior.glb` with GLTFLoader and keep the node tree (do not merge it like `propsFarmModel.js` does). Apply the toon material with vertex colours, as the other Blender models do.
2. In `areas.js`, place it at the factory landmark with `rot: 0` and the pad height `y`, replacing the `factory` prop. Keep the landmark, the collider and `w.smoke`.
3. Add colliders for the yard props if needed (fence, sign posts, barrels, crates). The door should stay solid until the lock opens.
4. Add the lock interaction at the door: E / Talk when close, turn wheels, check the six shapes against the code from the Case File, then swing `lock_door` open.
5. Hide or replace the old merged factory geometry in `props_farm.glb` only after the new model is in place.
