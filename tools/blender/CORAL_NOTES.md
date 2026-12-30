# Coral shape notes

Short notes on the Ningaloo growth forms used for the Coralhaven coral models.
The models are stylised and toon-shaded, but each species is meant to be readable
from its silhouette and light/dark value, not only from its colour.

| Species / growth form | Real shape | Where it is modelled |
| --- | --- | --- |
| Staghorn coral (Acropora) | Thick tapering branches that fork again and again, with pale growing tips. | `CoralStaghorn`, flora `coral`, gather `coral`, staghorn thicket on `coralhead` |
| Table coral (Acropora hyacinthus type) | A stout central stalk holding a broad, thin, slightly dished plate with a pale scalloped rim; sometimes a smaller shelf below. | `CoralPlate` |
| Plate / foliose coral | Thin plates with wavy, scalloped edges and low radial ridges. | `reef_plate` on the reef-wall shelves |
| Brain coral (Platygyra type) | A massive dome covered in long, winding ridges separated by darker valleys. | `CoralBrain` |
| Porites boulder (bommie) | A lumpy, rounded mound with small lobes and short knobbly columns. | `reef_coral`, base of `coralhead` |
| Finger coral (Porites cylindrica) | Clusters of blunt, upright fingers of even thickness. | finger cluster on `coralhead` |
| Mushroom coral (Fungia) | A single low oval disc lying on the reef. | small disc on `coralhead` |
| Leather coral (Sarcophyton) | A short stout stalk under a thin, fleshy, slightly folded cap. | cap on `coralhead` |
| Gorgonian sea fan | A flat fan of ribs that fork outward, joined by thin cross-links into an open mesh. | `SeaFan` |
| Sea whip | One long, thin, gently curving rod. | whip on `coralhead` |
| Anemone | A squat column with a central mouth and rings of soft tentacles, pale at the tips. | `AnemoneClump` |

Modelling choices:

- Branches are tapered tubes with three or four sides, so they stay slim and cheap.
- Pale tips and darker bases give value contrast along a branch.
- Brain-coral valleys are carved into the dome and coloured darker, so the maze reads in greyscale.
- Table and plate corals keep thin edges and a lighter rim.
- Each coral type stays one instanced mesh, as before.

## New species and cluster reef

Pillar coral, tube sponge, fire coral, mushroom coral, coralline algae and the
cluster reef are described in `REEF_SPECIES_NOTES.md`, with file paths, node names,
triangle counts and wiring notes.
