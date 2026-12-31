# Secret mountain entrance & lava cavern model notes

Generator: `tools/blender/lava_cavern.py` (Blender 4.5, headless). Reuses the mesh builder and palette helpers from `tools/blender/factory_exterior.py` and the oriented shape helpers, vertex-colour toon material, and GLB sanitiser from `tools/blender/factory_interior.py`.

Models:
- `src/assets/models/lava_entrance.glb` — 70,264 bytes, 1,478 tris, 2 mesh nodes
- `src/assets/models/lava_cavern.glb` — 552,148 bytes, 13,192 tris, 8 mesh nodes

Not wired into the game yet. Phase 6 does the wiring.

Rebuild from the repository root:

    blender --background --python tools/blender/lava_cavern.py -- \
      --out-entrance src/assets/models/lava_entrance.glb \
      --out-cavern src/assets/models/lava_cavern.glb

Add `--previews <folder>` to also render `lava_entrance.png`, `lava_cavern_overview.png`, and `lava_pit_overlook.png`.

---

## 1. `lava_entrance.glb` (wasteland mountain portal)

### Coordinates
glTF / Three.js, Y up, metres.
- Origin `(0, 0, 0)`: centre of the archway threshold at ground level.
- `+Z`: outward toward the wasteland (when placed at `yaw = 0` on the north mountain flank, the portal faces south toward the wasteland).
- `-Z`: recessed into the mountain slope.
- Plinth skirt extends down to `y = -1.5` so the archway embeds cleanly on the foothill slope without hovering.

### Nodes
    lava_entrance                 root empty at (0, 0, 0)
      entrance_body               stepped basalt archway, plinth skirt, recessed dark tunnel backing, framing boulders, glowing amber crystal clusters
      entrance_glow_rune          carved star-inside-diamond beacon plaque above the arch, pivot (0, 4.35, 1.18)
      entrance_threshold          empty marker at (0, 0, 1.8) in front of the doorway

### Suggested visibility & animation
- Before `filtration.wastePackaged` is true: hide `entrance_glow_rune` (or dim it) so the alcove feels quiet and undiscovered.
- Once `filtration.wastePackaged` is true: show `entrance_glow_rune` and optionally apply a gentle scale/pulse (`1 + 0.04 * sin(t * 2.4)`, skipped with reduced motion).

### Recommended outdoor placement (north wasteland mountain flank)
All 8 White Ewok caves sit on the west (`x = -694`) and east (`x = +694`) ranges, leaving the north wasteland mountain flank clear.
- **Seed 45 verified site:** `x = -140`, `z = -720`, `y = 9.85` (yaw `0`, facing south `+Z`).
  - Terrain rises cleanly behind it (`y(z - 3) = 10.60`, `y(z + 3) = 9.23`, N–S slope `0.228`, E–W slope `0.031`).
  - `biome === 'wasteland'`, well inside `WALK_BOUNDS` (`north = -878`).
  - Clear of all existing colliders (`minCol = 16.4 m`), props (`0` within 25 m), collectibles (`0` within 25 m), factory (`141 m`), Vesper's camp (`>= 100 m`), and Ewok caves (`571 m`).
- **Seed-general rule:** scan `z` in `[-720, -710, -730]` and `x` expanding outward from `-140` in 20 m steps (`-140, -120, -160, -100, -180, ..., 360, ...`), picking the first spot where `biome === 'wasteland'`, `0.12 <= slopeNS <= 0.42`, `slopeEW <= 0.14`, clear of colliders (`>= 12 m`), collectibles (`>= 10 m`), factory (`>= 90 m`), Vesper (`>= 70 m`), Ewok caves (`>= 100 m`), and river (`>= 40 m`). Fallback to `(-140, -720)` if none matches.
- **Outdoor collider:** solid box around the portal frame (`hx = 4.2`, `hz = 2.6`, centred at `(site.x, site.z - 0.6)`), keeping the player from walking through the basalt pillars while leaving the front threshold `(site.x, site.z + 2.2)` open for interaction.

---

## 2. `lava_cavern.glb` (winding rocky path & lava pit interior)

### Coordinates
glTF / Three.js, Y up, metres. Single vertex-colour toon material (`COLOR_0`, no external textures).
- Origin `(0, 0, 0)`: entrance archway threshold on the south wall.
- Walking **north (`-Z`)** follows the winding rocky mountain path from `z = 0` to `z = -38`, opening onto the circular stone overlook centred at `(0, 0, -42.5)` above the glowing lava pit centred at `(0, -1.5, -55.0)`.
- Walkable floor is flat at `y = 0.0`.

### Nodes
    lava_cavern                   root empty at (0, 0, 0)
      cavern_exit_arch            basalt exit archway & closed recess at z = 0
      cavern_path_and_walls       winding rocky path (width 4.9 m), guard boulders, terraced canyon walls, circular stone overlook (r = 5.3 m), low parapet rail, volcanic caldera
      cavern_crystals_and_lanterns warm amber crystal clusters, stone path lanterns, and overlook crystal braziers
      cavern_ceiling              high basalt cavern arch ribs (y = 8.2..12.4 m) — hide in gameplay so 3rd-person camera never clips
      lava_surface                swirled glowing magma pool & crust islands, pivot (0, -1.5, -55.0)
      lava_bubbles                14 rounded glowing magma domes, pivot (0, -1.5, -55.0)
      lava_drop_canister          riveted dark-teal & brass toxic waste canister with hazard triangle, pivot (0, 0.95, -47.5)
      lava_drop_puff              golden-white steam & star-sparkle impact burst, pivot (0, -1.1, -55.0)
      cavern_spawn                empty at (0, 0, -2.2) — spawn player here facing -Z
      lava_drop_point             empty at (0, 0, -47.2) — overlook drop notch
      lava_pit_center             empty at (0, -1.5, -55.0) — target point in magma pool

8 mesh nodes (7 drawn in gameplay with `cavern_ceiling` hidden; 5–6 while drop props are hidden).

### Path centreline & safe walkable bounds (for interior colliders)
The rocky path follows the exact smooth S-curve:

    pathX(z):
      if z >= -3 || z <= -37: return 0
      t = (-z - 3) / 34
      return 3.2 * Math.sin(Math.PI * 2 * t) * Math.pow(Math.sin(Math.PI * t), 1.35)

Walkable safe envelope (keep player smoothly clamped/collided inside this corridor so they never fall off the path or overlook):
1. **Path corridor (`-38.0 <= z <= -0.8`):** `|x - pathX(z)| <= 2.15` (half-width 2.15 m inside the 2.45 m deck + guard boulders).
2. **Circular overlook (`z < -37.2`):** circle centred at `(0, -42.5)`, walkable radius `4.45 m` (keeps player safely inside the stone parapet rail and drop notch at `z = -47.0`).
3. **South exit stop:** `z <= -0.8` (prevents walking behind the exit arch without triggering exit).

### Triggers & animation notes
- **Spawn:** place player at `(0, 0, -2.2)` facing north (`-Z`). Arm exit trigger once player moves `>= 1.2 m` from spawn (same pattern as `factoryInterior`).
- **Exit:** Talk within `2.4 m` of `(0, 0, -0.5)` OR walk to `z > -1.2` and `|x| < 2.0` after arming. Return player to the remembered outdoor threshold facing south (`+Z`).
- **Lava drop prompt:** when `!finale.wasteDisposed` and player is within `3.2 m` of `(0, 0, -47.2)`, show prompt: `Press E — Drop toxic waste into the lava` (Tap Talk / Press R3).
- **Drop animation (~1.4 s):**
  1. Show `lava_drop_canister` at `(0, 0.95, -47.5)`, arc it parabolically over `0.9 s` to `(0, -1.8, -55.0)` (peak `y = 2.6`, gentle tumble rotation around X), then hide it on impact.
  2. On impact, show `lava_drop_puff` at `(0, -1.1, -55.0)`, scale it from `0.35` up to `1.65` while rising `+1.2 m` over `0.65 s`, then hide it.
- **Ambient lava animation (skipped with reduced motion):**
  - `lava_surface`: gentle vertical bob `y = -1.5 + 0.06 * sin(t * 1.4)` and very slow `rotation.y += dt * 0.08`.
  - `lava_bubbles`: gentle bob `y = -1.5 + 0.10 * sin(t * 2.1 + 0.8)` and subtle Y-scale `1 + 0.18 * sin(t * 2.4)`.
