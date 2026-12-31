# Norfolk Island pine beach trees

The tall pines along the beach and headland foreshore are Norfolk Island pines
(*Araucaria heterophylla*). They used to be a grey-brown trunk with nine flattened
green discs stacked up it. They are now modelled after a real Norfolk pine:

- one straight, slender, dark grey-brown trunk that runs all the way to the tip
- branches in evenly spaced horizontal tiers (whorls), 5-7 branches per tier
- branches nearly horizontal, the lower ones sagging a little and lifting at the tip,
  the upper ones angled upward
- foliage as overlapping soft clumps along each branch (mostly upturned, some spreading sideways, a few hanging down) (the "bottlebrush" look),
  mid-to-deep green with lighter yellow-green tips
- a narrow conical outline, short tiers near the top and a slim spire, bare trunk at the bottom
- clear gaps between the tiers, so sky shows through

## Files

- `tools/blender/norfolk_pine.py` builds the pines.
- `tools/blender/trees.py` calls `build_pines()`, so rebuilding the trees rebuilds the pines too:

      blender --background --python tools/blender/trees.py -- --out src/assets/models/trees.glb

  Running `norfolk_pine.py` on its own writes only the six pine pieces to `--out`.

## Variants

| piece | height | tiers | branches per tier | notes |
| --- | --- | --- | --- | --- |
| `norfolk` | 18.8 | 17 | 6 | standard |
| `norfolk_b` | 17.2 | 15 | 6 | shorter, slightly wider, more uneven branch lengths |
| `norfolk_c` | 19.6 | 18 | 6 | taller and narrower |

Each has a far version (`lod_norfolk`, `lod_norfolk_b`, `lod_norfolk_c`) with fewer,
larger sprays and no branch sticks. The pines are landmarks and are always drawn with the
near version.

The game picks a variant for each pine from a fixed hash of its position, so the pine
positions, scale range (1.5-2.2), rotation, tint and trunk colliders are unchanged.

## Cost

| piece | triangles |
| --- | --- |
| old `norfolk` | 228 |
| old `lod_norfolk` | 93 |
| `norfolk` | 4209 |
| `norfolk_b` | 3828 |
| `norfolk_c` | 4345 |
| `lod_norfolk` | 711 |
| `lod_norfolk_b` | 647 |
| `lod_norfolk_c` | 741 |

`trees.glb` grows from about 154 KB to about 1,092 KB. The other trees in the file are
byte-for-byte unchanged.

Each pine is one mesh with vertex colours, drawn instanced, like the other trees. The three
variants are three instanced landmark meshes instead of one, so the pines add two meshes
(plus their shadows). The foliage sprays are single-sided triangles; the pine material is
drawn double-sided so they show from every angle.

## Placement note

The placement audit treats every vertex in the bottom 6% of a tree as a ground-contact
point. The trunk therefore goes straight from its base ring to a ring above that band,
with no ring in between.
