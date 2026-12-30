// Where each animal may stand. Pure data: no renderer, no random stream.
// A stray dog is still a dog, so wasteland is allowed for that kind.

export const SPECIES_BIOMES = {
  gull: ['beach', 'dunes', 'headland', 'estuary'],
  crab: ['beach', 'headland', 'estuary', 'wetland'],
  cat: ['suburb', 'town'],
  dog: ['suburb', 'town', 'farm', 'wasteland'],
  fox: ['farm', 'bush', 'riverbank', 'desert'],
  eagle: ['headland', 'farm', 'bush', 'riverbank', 'desert', 'mudflat'],
  human: ['beach', 'estuary', 'suburb', 'town'],
  magpie: ['suburb', 'town', 'farm', 'bush'],
  kookaburra: ['suburb', 'farm', 'bush', 'riverbank', 'rainforest'],
  snake: ['bush', 'rainforest', 'wetland', 'riverbank', 'desert', 'mudflat', 'wasteland'],
  goanna: ['bush', 'desert', 'mudflat', 'wasteland'],
  heron: ['estuary', 'wetland', 'riverbank', 'mudflat'],
  sheep: ['farm'],
};

export function canLive(kind, biome) {
  const list = SPECIES_BIOMES[kind];
  return !!(list && list.includes(biome));
}
