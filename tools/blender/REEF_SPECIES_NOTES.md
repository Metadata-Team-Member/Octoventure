# New reef species and the cluster reef

Drop-in Blender models for Coralhaven. Nothing is wired into the game yet; the next
phase places them. Both packs are stylised and toon-shaded, and each species is meant
to be readable from its silhouette, not only from its colour.

## Files

| File | Contents |
| --- | --- |
| `tools/blender/reef_species.py` | Builds and exports the five new species. |
| `tools/blender/coral_cluster.py` | Builds and exports the cluster reef (imports `reef_species.py`). |
| `src/assets/models/reef_species.glb` | 16 named species meshes, 625,220 bytes, 18,237 triangles. |
| `src/assets/models/coral_cluster.glb` | One mesh `CoralCluster`, 925,788 bytes, 23,614 triangles. |

Both files together: 1,551,008 bytes (about 1.55 MB). Both meshes were lightly
decimated after building (species to 55 %, cluster sources to 10-11 %) to keep the
size near the 1.5 MB budget; the silhouettes and colours are unchanged in the previews.

Regenerate from the repository root:

```
blender --background --python tools/blender/reef_species.py -- \
  --out src/assets/models/reef_species.glb --preview-dir <preview folder>
blender --background --python tools/blender/coral_cluster.py -- \
  --out src/assets/models/coral_cluster.glb --preview-dir <preview folder>
```

Conventions match the Coralhaven decor pack: Blender +Z up, glTF `export_yup=True`,
origin at the ground contact point, footprint centred, front faces -Y. Nodes carry no
transform. glTF metadata: generator and copyright "Octoventure", no extras, no
textures, no extensions.

## Species notes

| Species | Real shape | Nodes | Triangles |
| --- | --- | --- | --- |
| Pillar coral (*Dendrogyra cylindrus*) | Several tall, upright columns growing from one base, like thick fingers or chimneys. The sides are gently wavy with fine polyp fuzz, and the tops are rounded domes. Colour is a warm tan, darker at the base and paler at the tips. | `PillarCoralA` 2,144, `PillarCoralB` 1,194, `PillarCoralC` 2,798 | 6,136 |
| Tube sponge (stove-pipe sponge, *Aplysina* type) | A cluster of hollow tubes rising from a shared base, each with a thin rim and an open, darker hole at the top (the osculum). Tubes vary in height and lean slightly. Purple and yellow colour sets, with small darker patches. | `TubeSpongePurpleA` 1,102, `TubeSpongePurpleB` 808, `TubeSpongeYellowA` 1,178, `TubeSpongeYellowB` 870 | 3,958 |
| Fire coral (*Millepora*) | Thin, upright blades with wavy, forked top edges and pale rims (*M. complanata* type), plus one branching form with slim finger-like branches (*M. alcicornis* type). Mustard gold with cream tips. | `FireCoralBladeA` 1,034, `FireCoralBladeB` 784, `FireCoralBranchC` 852 | 2,670 |
| Mushroom coral (*Fungia*) | A single free-living disc lying flat on the sand, round or slightly oval, with many ridges (septa) radiating from a central mouth groove to a scalloped rim. Peach, olive and lavender variants. | `MushroomCoralA` 1,160, `MushroomCoralB` 1,372, `MushroomCoralC` 950 | 3,482 |
| Coralline algae | A hard pink crust that paints rocks and rubble, with rounded knobbly lumps on top. Magenta-pink patches over dark reef rock. | `CorallineAlgaeA` 664, `CorallineAlgaeB` 557, `CorallineAlgaeC` 770 | 1,991 |

## Cluster reef

`CoralCluster` is one lopsided rocky mound, about 7.4 m wide, 7.0 m deep and 5.5 m
tall, packed with coral in layers: tall branching colonies (purple, pink, magenta,
orange) spread unevenly around the back and sides so there is no plain back; bushy
mid-height heads, staghorn, pillar coral and tube sponges in the middle; and a dense
low front of sponges, shelves, plates, sea fans, mushroom corals, coralline crusts and
small rocks. Because the tall colonies are spread around, each copy rotated by a
different angle reads as a different cluster. It is meant for the outskirts of
Coralhaven.

It is a single mesh with a single primitive and one material (`ReefCluster`), with
colour in `COLOR_0`, so one copy is one draw call (one `InstancedMesh` draws every copy).

## Colour

Every mesh carries `COLOR_0` (normalised unsigned short, VEC4, linear) with smooth
gradients: darker bases, richer bodies, pale tips. In `reef_species.glb` each mesh is
split into 2-5 primitives by material slot, and each slot's material has a sensible
flat colour, so a loader that ignores `COLOR_0` still shows the right hues.

The current Coralhaven loader (`bakePiece` in `src/world/coralhavenModel.js`) deletes
every attribute except position and normal, then repaints each primitive with the flat
`CORALHAVEN_TINT` colour of its material name. None of the new material names are in
that table, so through that path every new piece would turn the default pale
`LimePale`. To keep the gradients, the next phase should either:

- add a path that keeps `COLOR_0` (copy `geometry.attributes.color` into the baked
  `color` attribute, converting to non-indexed like the positions) and uses the
  existing vertex-colour toon material; or
- at minimum add the new material names to `CORALHAVEN_TINT` so the flat fallback
  colours are right.

## Wiring notes for the next phase

- Load with `GLTFLoader`, find pieces by node name (listed above).
- Draw each species variant and the cluster as an `InstancedMesh`, as the haven decor
  does, so each kind costs one draw call however many copies are placed.
- Draw-call budget: the basin is currently 257 of 300. Using all 16 species variants
  plus the cluster as instanced meshes adds up to 17 draws (274). Using one or two
  variants per species plus the cluster adds about 6-11 (263-268). If the primitives
  were drawn unmerged and uninstanced, the species pack alone would be about 60 draws,
  so instancing matters.
- Placement: scatter the new species among the existing coral in the basin, and put
  rotated copies of `CoralCluster` (random yaw, slight scale variation) on the
  outskirts. Keep clusters clear of the sea crystal cave mouths and the north gap.
- Colliders: give the cluster a solid footprint (about 3 m radius, with a height) and
  the pillar coral and tube sponges small circles, so the octopus does not swim
  through them. Mushroom coral and coralline algae are flat and need none.
- The darker, clumped Coralhaven seabed is a separate change for the same phase.
