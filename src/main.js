import './style.css';
import { Game } from './game.js';
import { installDebugHooks } from './debug.js';
import { loadSave } from './systems/save.js';
import { ensureNpcModels } from './entities/npcs.js';
import { installSeagullFromUrl } from './world/seagullModel.js';
import seagullUrl from './assets/models/seagull.glb?url';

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
  const save = game.saveEnabled ? loadSave() : null;       // a save in this browser: Play simply continues it
  game.newWorld(save?.seed, save);
  game.run();
  if (params.get('autostart') === '1') game.begin();
}
if (document.readyState === 'complete') void boot();
else window.addEventListener('load', () => { void boot(); });
