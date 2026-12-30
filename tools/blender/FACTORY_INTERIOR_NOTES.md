# Factory interior model notes

Generator: `tools/blender/factory_interior.py` (Blender 4.5, headless). It reuses the mesh builder, palette and shape glyphs from `tools/blender/factory_exterior.py`.
Model: `src/assets/models/factory_interior.glb`.
Not wired into the game. Phase 4 does the wiring.

Rebuild from the repository root:

    blender --background --python tools/blender/factory_interior.py -- --out src/assets/models/factory_interior.glb

Add `--previews <folder>` to also render the preview images (overview, pump hall, pipeworks, vat room, conveyor loft, exit).

## Coordinates

glTF / Three.js, Y up, metres. The interior is its own level space, separate from the outside world.

- Origin: centre of the Central Pump Hall floor, y = 0.
- +Z: south. The entrance / exit doorway is on the south wall, matching the exterior door, which faces +Z.
- -Z: north. +X: east. -X: west.
- Octopus size assumed: about 0.7 m wide, 0.8 m tall, squeeze height about 0.35 m.

## Rooms

| Room | Interior bounds | Size |
| --- | --- | --- |
| Central Pump Hall (hub) | x -9..9, z -9..9 | 18 x 18 |
| Wing 1 Pipeworks (west) | x -26..-9, z -6..6 | 17 x 12 |
| Wing 2 Vat Room (east) | x 9..25, z -7..7 | 16 x 14 |
| Wing 3 Conveyor Loft (north) | x -11.5..0.5, z -25.5..-9 | 12 x 16.5 |
| Wing 3 side alcove (east of the loft) | x 0.5..4.3, z -20..-15.6 | 3.8 x 4.4 |

Walls are 0.4 thick. Outer extent of the whole model: x -26.4..25.4, z -25.9..9.4.

Heights:
- Wall top: 8.6 in every room.
- Brick lower walls up to 3.4, dark teal corrugated iron above, brass trim band at the join.
- Sawtooth roof: eaves 8.6, peaks 10.2. The roof is its own node, `factory_interior_roof`, so it can be hidden for a cutaway or faded when the camera rises. The sawtooth skylights use warm glass, and the sawtooth ends above the wall tops are closed with gable panels so no sky shows through.
- Clear headroom under the roof beams is about 8.3, so a third-person camera fits easily.

Archways (all 4.6 wide unless noted):
- West arch, hub to Wing 1: x -9.4..-9.0, z -2.3..2.3, opening height 4.8. Triangle plaque above.
- East arch, hub to Wing 2: x 9.0..9.4, z -2.3..2.3, opening height 4.8. Square plaque above.
- North-west arch, hub to Wing 3: x -7.8..-3.2 (centre -5.5), z -9.4..-9.0, opening height 4.8. Diamond plaque above.
- Exit doorway, south wall: x -2.4..2.4, z 9.0..9.4, opening height 5.2. The leaves stand open inward. Beyond the opening is a dusk backdrop (evening sky, warm horizon, earth) so it reads as the way back out.
- Alcove opening, Wing 3 east wall: x 0.5..0.9, z -19.8..-15.8, opening height 3.4.

Spawn: `interior_spawn` at (0, 0, 6.4), just inside the exit doorway, facing north toward the Master Pressure Board.

## Nodes

    factory_interior                 root empty at the origin
      factory_interior_shell         hub: floor, walls, pump, basin, board, arch trim, lanterns, props
      wing1_pipeworks_static         Wing 1 walls, floor, catwalk, stairs, climb pipes, grate, platform, pipes, puddles
      wing2_vat_room_static          Wing 2 walls, floor, three vats, catwalk, stairs, stepping crates, pipes
      wing3_conveyor_loft_static     Wing 3 walls, floor, conveyor frame, alcove, pipes, crates
      factory_interior_roof          all sawtooth roofs, skylights and roof beams (hide for cutaway)
      exit_door_frame                brass exit arch, open door leaves, threshold (pivot at (0, 0, 9.2))
      exit_door_light                lamp over the exit arch, pivot (0, 6.35, 8.55)
      hub_clean_puddle               clean water in the basin, pivot (1.4, 0.3, 1.6)
      board_gauge_1                  Triangle needle, pivot (1.0, 4.55, -8.46)
      board_gauge_2                  Square needle, pivot (3.0, 4.55, -8.46)
      board_gauge_3                  Diamond needle, pivot (5.0, 4.55, -8.46)
      valve_1                        Triangle wheel, pivot (-24.75, 2.5, 0.0), axle along X
      valve_2                        Square wheel, pivot (23.75, 2.4, 0.6), axle along X
      valve_3                        Diamond wheel, pivot (-5.5, 2.4, -24.25), axle along Z
      part_filter_housing            pivot (-23.6, 1.15, 3.2), on a pedestal on the Wing 1 valve platform
      part_pump_rotor                pivot (22.6, 0.9, -2.6), on a pedestal in Wing 2
      part_pressure_seal             pivot (-2.6, 0.9, -23.4), on a pedestal in Wing 3
      wing1_drips                    oil drops under the overhead pipe, pivot (-17.5, 5.95, -4.6)
      wing2_toxin_pool               three ridged toxic pools, pivot (19.6, 0.03, -1.6)
      conveyor_rollers               roller bed, pivot (-8.1, 1.12, -17.5)
      loft_gear_1                    hanging gear, pivot (-3.2, 6.6, -16.5), axle along Z
      loft_gear_2                    hanging gear, pivot (-7.6, 6.9, -21.0), axle along Z
      squeeze_grate_1                empty marker at the squeeze gap (-21.6, 0.28, 0.0)
      climb_pipe_1                   empty marker at the foot of the climb pipe (-15.6, 0, 3.25)
      climb_pipe_2                   empty marker at the foot of the climb pipe (-18.6, 0, 3.25)
      interior_spawn                 empty marker (0, 0, 6.4)

Each moving node has its mesh as a child whose geometry is centred on the pivot, so rotating the named node turns the part in place. 22 mesh nodes, so about 22 draw calls for the whole interior (21 with the roof hidden).

## Pivots and animation for Phase 4

- `valve_1`: spin around X. `valve_2`: spin around X. `valve_3`: spin around Z. A shut-off turn of about 1.5 to 2 full turns reads well.
- `board_gauge_1/2/3`: needles point up and to the right, into the hatched hazard arc (about 50 degrees above the +X axis of the dial). Turning a needle around Z by about +80 degrees (counter-clockwise when seen from inside the hall) moves it to the dotted safe arc on the left. Check the sign in game.
- `loft_gear_1/2`: spin slowly around Z, in opposite directions.
- `conveyor_rollers`: one merged mesh. Rollers cannot spin individually; suggest a small bob or a moving belt stripe, or leave it still once Valve 3 is shut.
- `wing1_drips`: move the drops down and reset, or scale them.
- `hub_clean_puddle`: gentle bob or shimmer. `wing2_toxin_pool`: slow bubble bob.
- `exit_door_light`: soft pulse.
- Parts: hide the part node when collected.

## Gameplay positions

- Master Pressure Board: north wall, x 0.0..6.0, y 2.1..6.5, face at z -8.66. Gauges left to right: Triangle (Wing 1), Square (Wing 2), Diamond (Wing 3).
- Clean water basin: centre (1.4, 1.6), outer radius 2.65, rim top 0.5, water surface 0.3. The basin rim is solid; the player wades in from the rim or stands beside it.
- Central pump: centre (-4.6, -1.2), radius 1.9.

Wing 1 Pipeworks:
- Catwalk along the north wall: x -21.2..-13.0, z 3.6..5.8, deck top 2.4. Stairs at the east end climb from x -10.2 (floor) to x -13.0 (deck), z 3.7..5.7.
- Climb pipes: (-15.6, 3.25) and (-18.6, 3.25), from the floor to 7.6, beside the catwalk edge.
- Maintenance grate: plane x -21.75..-21.45, z -6..6, from y 0.55 to 3.7. Squeeze gap under it: z -1.2..1.2, clearance 0.55 (octopus squeeze height about 0.35). Striped floor marks lead through the gap.
- Valve platform west of the grate: x -25.8..-21.8, z -5.8..5.8, top 0.35.
- Valve 1 on the west wall at (-24.75, 2.5, 0.0). Filter housing at (-23.6, 1.15, 3.2).
- Overhead drip pipe at z -4.6, y 6.6; oil puddles below around (-13.5, -4.3), (-17.5, -4.2), (-20.0, -4.4).

Wing 2 Vat Room:
- Vats along the north side: (14.0, 4.6) r 1.7 h 4.2; (18.6, 4.9) r 1.9 h 5.0; (22.8, 4.2) r 1.5 h 3.8.
- Toxic pools (ellipse centre, radii x/z): (15.2, 0.2) 2.4 x 1.7; (19.6, -1.6) 2.8 x 1.9; (22.4, -0.2) 1.6 x 1.3. Ridges and bubble domes make them readable without colour.
- Catwalk along the south wall: x 15.0..23.6, z -6.8..-4.6, deck top 2.2.
- Stepping crates west of the catwalk: (12.0, -5.7) top 1.3; (13.3, -5.7) top 1.65; (14.4, -5.7) top 2.1.
- Stairs down from the east end of the catwalk: x 22.2..24.4, z -4.6 (top) to -1.4 (floor).
- Valve 2 on the east wall at (23.75, 2.4, 0.6). Pump rotor at (22.6, 0.9, -2.6).

Wing 3 Conveyor Loft:
- Conveyor: x -9.6..-6.6, z -23.6..-11.4, roller top about 1.3, crates on the belt. Clear lane on the east side, x -6.6..0.5.
- Side alcove to duck into: x 0.5..4.3, z -20..-15.6, opening 4.0 wide and 3.4 high.
- Hanging gears at (-3.2, 6.6, -16.5) and (-7.6, 6.9, -21.0).
- Valve 3 on the north wall at (-5.5, 2.4, -24.25). Pressure seal at (-2.6, 0.9, -23.4).

## Colliders (axis-aligned boxes, x0 x1 y0 y1 z0 z1)

    hub_south_wall        -9.4  -2.4  0.0  8.6   9.0   9.4
    hub_south_wall        -2.4   2.4  5.2  8.6   9.0   9.4
    hub_south_wall         2.4   9.4  0.0  8.6   9.0   9.4
    hub_north_wall        -9.4  -7.8  0.0  8.6  -9.4  -9.0
    hub_north_wall        -7.8  -3.2  4.8  8.6  -9.4  -9.0
    hub_north_wall        -3.2   9.4  0.0  8.6  -9.4  -9.0
    hub_west_wall         -9.4  -9.0  0.0  8.6  -9.0  -2.3
    hub_west_wall         -9.4  -9.0  4.8  8.6  -2.3   2.3
    hub_west_wall         -9.4  -9.0  0.0  8.6   2.3   9.0
    hub_east_wall          9.0   9.4  0.0  8.6  -9.0  -2.3
    hub_east_wall          9.0   9.4  4.8  8.6  -2.3   2.3
    hub_east_wall          9.0   9.4  0.0  8.6   2.3   9.0
    hub_pump              -6.5  -2.7  0.0  3.7  -3.1   0.75
    hub_basin_rim         -1.25  4.05 0.0  0.5  -1.05  4.25
    hub_crates_sw         -8.5  -7.1  0.0  1.9   6.9   8.3
    hub_barrel_se          7.3   8.3  0.0  1.27  7.1   8.1
    hub_barrel_ne          7.2   8.2  0.0  1.27 -8.3  -7.3
    hub_crate_nw          -8.5  -7.3  0.0  1.0  -8.4  -7.2
    wing1_west_wall      -26.4 -26.0  0.0  8.6  -6.4   6.4
    wing1_north_wall     -26.4  -9.4  0.0  8.6   6.0   6.4
    wing1_south_wall     -26.4  -9.4  0.0  8.6  -6.4  -6.0
    wing1_catwalk_under  -21.2 -13.0  0.0  2.2   3.6   5.8
    wing1_grate_north    -21.75 -21.45 0.55 3.7 -6.0  -1.2
    wing1_grate_south    -21.75 -21.45 0.55 3.7  1.2   6.0
    wing1_grate_over_gap -21.75 -21.45 0.55 3.7 -1.2   1.2
    wing1_part_pedestal  -24.3 -22.9  0.35 1.15  2.5   3.9
    wing1_crate          -11.7 -10.3  0.0  1.1  -5.6  -4.2
    wing1_barrel         -12.9 -11.9  0.0  1.27 -5.5  -4.5
    wing2_east_wall       25.0  25.4  0.0  8.6  -7.4   7.4
    wing2_north_wall       9.4  25.4  0.0  8.6   7.0   7.4
    wing2_south_wall       9.4  25.4  0.0  8.6  -7.4  -7.0
    vat_14.0_4.6          12.05 15.95 0.0  4.38  2.65  6.55
    vat_18.6_4.9          16.45 20.75 0.0  5.18  2.75  7.05
    vat_22.8_4.2          21.05 24.55 0.0  3.98  2.45  5.95
    wing2_catwalk_under   15.0  23.6  0.0  2.0  -6.8  -4.6
    wing2_part_pedestal   21.9  23.3  0.0  0.9  -3.3  -1.9
    wing2_barrel           9.9  10.9  0.0  1.27  5.3   6.3
    wing3_north_wall     -11.9   4.7  0.0  8.6 -25.9 -25.5
    wing3_west_wall      -11.9 -11.5  0.0  8.6 -25.9  -9.2
    wing3_east_wall        0.5   0.9  0.0  8.6 -25.9 -19.8
    wing3_east_wall        0.5   0.9  3.4  8.6 -19.8 -15.8
    wing3_east_wall        0.5   0.9  0.0  8.6 -15.8  -9.2
    alcove_east_wall       4.3   4.7  0.0  8.6 -20.4 -15.2
    alcove_north_wall      0.5   4.7  0.0  8.6 -15.6 -15.2
    alcove_south_wall      0.5   4.7  0.0  8.6 -20.4 -20.0
    wing3_conveyor        -9.6  -6.6  0.0  1.3 -23.6 -11.4
    alcove_crates          2.5   3.9  0.0  1.9 -19.5 -18.1
    alcove_barrel          2.9   3.9  0.0  1.27 -17.1 -16.1
    wing3_part_pedestal   -3.3  -1.9  0.0  0.9 -24.1 -22.7
    wing3_crate          -11.1  -9.7  0.0  1.1 -11.1  -9.7

The exit doorway is open in the model (door leaves swung open inward). Keep it as the way back out.
The grate gap collider `wing1_grate_over_gap` starts at y 0.55, so a squeezed octopus passes under it; a standing octopus does not.
`wing1_catwalk_under` and `wing2_catwalk_under` block walking under the decks only if that is wanted; the decks are reached by stairs.

## Walkable platforms (x0 x1 z0 z1 top)

    wing1_catwalk         -21.2 -13.0   3.6   5.8  2.4
    wing1_stairs          -13.0 -10.2   3.7   5.7  2.4   (ramp from x -10.2)
    wing1_valve_platform  -25.8 -21.8  -5.8   5.8  0.35
    wing2_catwalk          15.0  23.6  -6.8  -4.6  2.2
    wing2_step_1           11.35 12.65 -6.35 -5.05 1.3
    wing2_step_2           12.75 13.85 -6.25 -5.15 1.65
    wing2_step_3           13.85 14.95 -6.25 -5.15 2.1
    wing2_stairs           22.2  24.4  -4.6  -1.4  2.2   (ramp from z -1.4)

## Materials and size

- One material, `FactoryToon`, double sided, vertex colours in COLOR_0, no textures, no images.
- COLOR_0 is stored as normalized unsigned bytes (VEC4) to keep the file small. Three.js reads it as 0..1 floats, the same as the float colours in the other models.
- About 39,200 triangles, about 1.60 MB.
- glTF metadata: generator "Octoventure", copyright "Octoventure", no extras.

## Phase 4 wiring checklist

1. Load `factory_interior.glb` with GLTFLoader and keep the node tree. Use the toon material with vertex colours.
2. Treat the interior as a separate level: move the player to `interior_spawn` when entering through the unlocked factory door, and return them outside when they leave through the exit doorway.
3. Add the colliders and walkable platforms above. Let the octopus squeeze under `squeeze_grate_1` and climb `climb_pipe_1/2`.
4. Let the player turn `valve_1/2/3`, then swing the matching `board_gauge_N` needle to safe and stop that wing's leak, drips or conveyor.
5. Let the player collect the three parts, and use `hub_clean_puddle` as the recovery spot.
6. Hide or fade `factory_interior_roof` if the camera rises above the walls.
