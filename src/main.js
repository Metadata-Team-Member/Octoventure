import './style.css';
import { Game } from './game.js';
import { installDebugHooks } from './debug.js';
import { loadSave } from './systems/save.js';
import { ensureNpcModels } from './entities/npcs.js';
import { installSeagullFromUrl } from './world/seagullModel.js';
import seagullUrl from './assets/models/seagull.glb?url';
import { installDogFromUrl } from './world/dogModel.js';
import dogUrl from './assets/models/dog.glb?url';
import { installCatFromUrl } from './world/catModel.js';
import catUrl from './assets/models/cat.glb?url';
import { installFoxFromUrl } from './world/foxModel.js';
import foxUrl from './assets/models/fox.glb?url';
import { installSnakeFromUrl } from './world/snakeModel.js';
import snakeUrl from './assets/models/snake.glb?url';
import { installGoannaFromUrl } from './world/goannaModel.js';
import goannaUrl from './assets/models/goanna.glb?url';
import { installMagpieFromUrl } from './world/magpieModel.js';
import magpieUrl from './assets/models/magpie.glb?url';
import { installKookaburraFromUrl } from './world/kookaburraModel.js';
import kookaburraUrl from './assets/models/kookaburra.glb?url';
import { installEagleFromUrl } from './world/eagleModel.js';
import eagleUrl from './assets/models/eagle.glb?url';
import { installHeronFromUrl } from './world/heronModel.js';
import heronUrl from './assets/models/heron.glb?url';
import { installBeeFromUrl } from './world/beeModel.js';
import beeUrl from './assets/models/bee.glb?url';
import { installButterflyFromUrl } from './world/butterflyModel.js';
import butterflyUrl from './assets/models/butterfly.glb?url';
import { installBabyOctopusFromUrl } from './world/babyOctopusModel.js';
import babyOctopusUrl from './assets/models/baby_octopus.glb?url';
import { installReefFishFromUrl } from './world/reefFishModel.js';
import reefFishUrl from './assets/models/reef_fish.glb?url';
import { installSeaStarFromUrl } from './world/seaStarModel.js';
import seaStarUrl from './assets/models/sea_star.glb?url';
import { installFireflyFromUrl } from './world/fireflyModel.js';
import fireflyUrl from './assets/models/firefly.glb?url';
import { installJettyFromUrl } from './world/jettyModel.js';
import jettyUrl from './assets/models/jetty.glb?url';
import { installWindmillBoabFromUrl } from './world/windmillBoabModel.js';
import windmillBoabUrl from './assets/models/windmill_boab.glb?url';
import { installCoralhavenFromUrl, installCoralhavenSlotsFromUrls } from './world/coralhavenModel.js';
import coralhavenKitUrl from './assets/models/coralhaven_kit.glb?url';
import { installPearlFromUrl } from './world/pearlModel.js';
import pearlUrl from './assets/models/pearl.glb?url';
import { installFlowersFromUrl } from './world/flowerModel.js';
import flowersUrl from './assets/models/flowers.glb?url';
import { installDriftwoodFromUrl } from './world/driftwoodModel.js';
import driftwoodUrl from './assets/models/driftwood.glb?url';
import { installGatherFromUrl } from './world/gatherModel.js';
import gatherUrl from './assets/models/gather.glb?url';
import { installHousesFromUrl } from './world/houseModel.js';
import housesUrl from './assets/models/houses.glb?url';
import { installCarFromUrl } from './world/carModel.js';
import carUrl from './assets/models/car.glb?url';
import { installVillageSharkFromUrl } from './world/villageSharkModel.js';
import villageSharkUrl from './assets/models/village_shark.glb?url';
import { installInteriorsFromUrl } from './world/interiorModel.js';
import { installHouseRoomsFromUrl } from './world/houseRoomsModel.js';
import interiorsUrl from './assets/models/interiors.glb?url';
import houseRoomsUrl from './assets/models/house_rooms.glb?url';
import { installHumanFromUrl } from './world/humanModel.js';
import humanUrl from './assets/models/human.glb?url';
import { installPropsFarmFromUrl } from './world/propsFarmModel.js';
import propsFarmUrl from './assets/models/props_farm.glb?url';
import { installFactoryFromUrl } from './world/factoryModel.js';
import factoryUrl from './assets/models/factory_exterior.glb?url';
import { installFiltrationFromUrl } from './world/filtrationModel.js';
import filtrationUrl from './assets/models/filtration_unit.glb?url';
import { installLavaEntranceFromUrl } from './world/lavaModel.js';
import lavaEntranceUrl from './assets/models/lava_entrance.glb?url';
import { installReefModelsFromUrls } from './world/reefSpeciesModel.js';
import { installPropsStreetFromUrl } from './world/propsStreetModel.js';
import propsStreetUrl from './assets/models/props_street.glb?url';
import { installPropsBeachFromUrl } from './world/propsBeachModel.js';
import propsBeachUrl from './assets/models/props_beach.glb?url';
import { installReefLifeFromUrl } from './world/reefLifeModel.js';
import reefLifeUrl from './assets/models/reef_life.glb?url';
import { installHavenVillageFromUrl } from './world/havenVillageModel.js';
import havenVillageUrl from './assets/models/haven_village.glb?url';
import { installExtrasFromUrl } from './world/extrasModel.js';
import extrasUrl from './assets/models/extras_world.glb?url';
import { installRaresFromUrl } from './world/raresModel.js';
import raresUrl from './assets/models/rares.glb?url';
import { installShellsFromUrl } from './world/shellModel.js';
import shellsUrl from './assets/models/shells.glb?url';
import { installTreesFromUrl } from './world/treeModel.js';
import treesUrl from './assets/models/trees.glb?url';
import { installFloraFromUrl } from './world/floraModel.js';
import { installPuddlesFromUrl } from './world/puddleModel.js';
import floraUrl from './assets/models/flora.glb?url';
import puddlesUrl from './assets/models/puddles.glb?url';
import { installLandscapeFromUrl } from './world/landscapeModel.js';
import landscapeUrl from './assets/models/landscape.glb?url';

const npcSlot = import.meta.glob('./assets/models/coralhaven_npcs.glb', { query: '?url', import: 'default', eager: true });
const chestSlot = import.meta.glob('./assets/models/coralhaven_chest.glb', { query: '?url', import: 'default', eager: true });
const rangeSlot = import.meta.glob('./assets/models/coralhaven_range.glb', { query: '?url', import: 'default', eager: true });
const decorSlot = import.meta.glob('./assets/models/coralhaven_decor.glb', { query: '?url', import: 'default', eager: true });
const lifeSlot = import.meta.glob('./assets/models/coralhaven_life.glb', { query: '?url', import: 'default', eager: true });
const reefSpeciesSlot = import.meta.glob('./assets/models/reef_species.glb', { query: '?url', import: 'default', eager: true });
const reefClusterSlot = import.meta.glob('./assets/models/coral_cluster.glb', { query: '?url', import: 'default', eager: true });

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('game');
// a rejected promise must not tear down the frame; the game keeps drawing
window.addEventListener('unhandledrejection', (e) => { e.preventDefault(); });
const game = new Game(canvas, params);
installDebugHooks(game);
// Build the world after the document has loaded, so a reload is not stuck
// parsing elders before the page is allowed to finish.
async function boot() {
  try { await ensureNpcModels(); } catch { /* camps still exist; elders simply do not appear */ }
  try { await installSeagullFromUrl(seagullUrl); } catch { /* the gulls keep the procedural model */ }
  try { await installDogFromUrl(dogUrl); } catch { /* dogs keep the procedural model */ }
  try { await installCatFromUrl(catUrl); } catch { /* cats keep the procedural model */ }
  try { await installFoxFromUrl(foxUrl); } catch { /* foxes keep the procedural model */ }
  try { await installSnakeFromUrl(snakeUrl); } catch { /* snakes keep the procedural model */ }
  try { await installGoannaFromUrl(goannaUrl); } catch { /* goannas keep the procedural model */ }
  try { await installMagpieFromUrl(magpieUrl); } catch { /* magpies keep the procedural model */ }
  try { await installKookaburraFromUrl(kookaburraUrl); } catch { /* kookaburras keep the procedural model */ }
  try { await installEagleFromUrl(eagleUrl); } catch { /* eagles keep the procedural model */ }
  try { await installHeronFromUrl(heronUrl); } catch { /* herons keep the procedural model */ }
  try { await installBeeFromUrl(beeUrl); } catch { /* bees keep the procedural model */ }
  try { await installButterflyFromUrl(butterflyUrl); } catch { /* butterflies keep the procedural model */ }
  try { await installBabyOctopusFromUrl(babyOctopusUrl); } catch { /* babies keep the procedural model */ }
  try { await installReefFishFromUrl(reefFishUrl); } catch { /* reef fish keep the procedural model */ }
  try { await installSeaStarFromUrl(seaStarUrl); } catch { /* sea stars keep the procedural model */ }
  try { await installFireflyFromUrl(fireflyUrl); } catch { /* fireflies keep the procedural model */ }
  try { await installJettyFromUrl(jettyUrl); } catch { /* jetty keeps procedural fallback */ }
  try { await installWindmillBoabFromUrl(windmillBoabUrl); } catch { /* windmill boab skipped if glb missing */ }
  try { await installCoralhavenFromUrl(coralhavenKitUrl); } catch { /* Coralhaven keeps procedural fallback */ }
  try { await installPearlFromUrl(pearlUrl); } catch { /* pearls keep a plain sphere */ }
  try { await installFlowersFromUrl(flowersUrl); } catch { /* flowers keep code shapes */ }
  try { await installDriftwoodFromUrl(driftwoodUrl); } catch { /* driftwood keeps code shape */ }
  try { await installGatherFromUrl(gatherUrl); } catch { /* gatherables keep code shapes */ }
  try { await installHousesFromUrl(housesUrl); } catch { /* houses keep code shapes */ }
  try { await installCarFromUrl(carUrl); } catch { /* cars keep code shape */ }
  try { await installVillageSharkFromUrl(villageSharkUrl); } catch { /* village shark keeps code shape */ }
  try { await installInteriorsFromUrl(interiorsUrl); } catch { /* interiors keep code shapes */ }
  try { await installHouseRoomsFromUrl(houseRoomsUrl); } catch { /* house rooms keep code shapes */ }
  try { await installHumanFromUrl(humanUrl); } catch { /* humans keep code shape */ }
  try { await installPropsFarmFromUrl(propsFarmUrl); } catch { /* farm props keep code shapes */ }
  try { await installFactoryFromUrl(factoryUrl); } catch { /* factory keeps the older shape */ }
  try { await installFiltrationFromUrl(filtrationUrl); } catch { /* the river bank stays empty */ }
  try { await installLavaEntranceFromUrl(lavaEntranceUrl); } catch { /* the alcove stays quiet */ }
  try { await installPropsStreetFromUrl(propsStreetUrl); } catch { /* street props keep code shapes */ }
  try { await installPropsBeachFromUrl(propsBeachUrl); } catch { /* beach props keep code shapes */ }
  try { await installReefLifeFromUrl(reefLifeUrl); } catch { /* reef life keeps code shapes */ }
  try { await installHavenVillageFromUrl(havenVillageUrl); } catch { /* haven dressing keeps code shapes */ }
  try { await installExtrasFromUrl(extrasUrl); } catch { /* extras keep code shapes */ }
  try { await installRaresFromUrl(raresUrl); } catch { /* rares keep code shapes */ }
  try { await installShellsFromUrl(shellsUrl); } catch { /* shells keep the code-built shapes */ }
  try { await installTreesFromUrl(treesUrl); } catch { /* trees keep the code-built shapes */ }
  try { await installFloraFromUrl(floraUrl); } catch { /* rocks and plants keep the code-built shapes */ }
  try { await installPuddlesFromUrl(puddlesUrl); } catch { /* puddles keep the flat water circles */ }
  try { await installLandscapeFromUrl(landscapeUrl); } catch { /* landscape glb missing */ }
  try {
    const npcs = Object.values(npcSlot)[0];
    const chest = Object.values(chestSlot)[0];
    const range = Object.values(rangeSlot)[0];
    const decor = Object.values(decorSlot)[0];
    const life = Object.values(lifeSlot)[0];
    if (npcs || chest || range || decor || life) await installCoralhavenSlotsFromUrls({ npcs, chest, range, decor, life });
  } catch { /* vendor, armourer and chest keep procedural stand-ins */ }
  try {
    const species = Object.values(reefSpeciesSlot)[0];
    const cluster = Object.values(reefClusterSlot)[0];
    if (species || cluster) await installReefModelsFromUrls({ species, cluster });
  } catch { /* the basin keeps the coral it already had */ }
  const save = game.saveEnabled ? loadSave() : null;       // a save in this browser: Play simply continues it
  game.newWorld(save?.seed, save);
  game.run();
  if (params.get('autostart') === '1') game.begin();
}
if (document.readyState === 'complete') void boot();
else window.addEventListener('load', () => { void boot(); });
