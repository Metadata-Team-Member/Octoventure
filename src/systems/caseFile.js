// Case File (pure). Clues and mystery numbers are story notes, not rewards.
import { mulberry32 } from '../util/rng.js';

export const ELDERS = ['sea', 'shore', 'town', 'bush', 'outback', 'waste'];

/** Shape order of the factory code: star, circle, hexagon, triangle, diamond, square. */
export const CODE_ORDER = ['bush', 'sea', 'waste', 'shore', 'outback', 'town'];

export const CLUES = [
  {
    elder: 'sea', shape: 'circle', shapeName: 'circle', mission: 'ocean_baby_tide',
    title: 'The reef feels odd',
    text: 'Some of the reef creatures have been quiet and out of sorts. Nana Pearl has a hunch it has nothing to do with the sea itself.',
    line: 'Before you go, little blue: some of the reef folk have been quiet and out of sorts lately. I\'ve a hunch it has nothing to do with the sea itself. I\'ve written it in your Case File.',
  },
  {
    elder: 'shore', shape: 'triangle', shapeName: 'triangle', mission: 'shore_lighthouse_view',
    title: 'A strange film on the tide',
    text: 'Salty Sam spotted a thin, oily film washing in on the tide near the river mouth. It leaves a dull rainbow shimmer on the wet sand.',
    line: 'One more thing, mate. There\'s a thin, oily film washing in near the river mouth. Leaves a dull rainbow shimmer on the sand. Pop it in your Case File.',
  },
  {
    elder: 'town', shape: 'square', shapeName: 'square', mission: 'town_pollen_brew',
    title: 'Something in the creek',
    text: 'Tinker Baz noticed the creek behind the backyards sometimes smells of oil, and the ducks keep to the far bank.',
    line: 'While you\'re here, have a squiz at this. The creek out back sometimes smells of oil, and the ducks keep to the far bank. That\'s one for your Case File.',
  },
  {
    elder: 'bush', shape: 'star', shapeName: 'star', mission: 'bush_predator_deter',
    title: 'Odd fungi by the river',
    text: 'Ranger Wattle found fungi in odd colours growing along the riverbank, and a few gum trees nearby looking tired and droopy.',
    line: 'Quiet now, and look at this. Odd-coloured fungi have popped up along the riverbank, and a few gums nearby look tired and droopy. I\'ve added it to your Case File.',
  },
  {
    elder: 'outback', shape: 'diamond', shapeName: 'diamond', mission: 'outback_feast_craft',
    title: 'A dark trickle from the north',
    text: 'Ochre Ollie followed the river upstream and found a dark, oily trickle coming down from the wasteland.',
    line: 'One last yarn. I followed the river upstream and found a dark, oily trickle coming down from the wasteland. Write that in your Case File.',
  },
  {
    elder: 'waste', shape: 'hexagon', shapeName: 'hexagon', mission: 'waste_drain_secret',
    title: 'Vesper\'s analysis',
    text: 'Alchemist Vesper tested the sludge by the drain. It is machine oil, the same as the film, the creek smell and the dark trickle.',
    line: 'My tests are done. The sludge by the drain is machine oil, the same as the film, the creek smell and the dark trickle. That\'s in your Case File now.',
  },
];

const BY_ELDER = Object.fromEntries(CLUES.map((c) => [c.elder, c]));

export function clueByElder(id) { return BY_ELDER[id] || null; }

/** Six different digits, stable for a world seed. Does not touch world generation. */
export function makeNumbers(seed) {
  const rnd = mulberry32((seed >>> 0) ^ 0x0c45e1f5);
  const bag = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = bag[i];
    bag[i] = bag[j];
    bag[j] = t;
  }
  const numbers = {};
  for (let i = 0; i < ELDERS.length; i++) numbers[ELDERS[i]] = bag[i];
  return numbers;
}

export function emptyCaseFile(seed) {
  return { clues: [], numbers: makeNumbers(seed), revealed: false };
}

function validNumbers(n) {
  if (!n || typeof n !== 'object') return false;
  const seen = new Set();
  for (const id of ELDERS) {
    const d = n[id];
    if (!Number.isInteger(d) || d < 1 || d > 9 || seen.has(d)) return false;
    seen.add(d);
  }
  return true;
}

function copyNumbers(n) {
  const out = {};
  for (const id of ELDERS) out[id] = n[id];
  return out;
}

/** Elders whose third mission is already completed. */
export function earnedClues(missions) {
  const states = missions && missions.states;
  if (!states || typeof states !== 'object') return [];
  const out = [];
  for (const clue of CLUES) {
    if (states[clue.mission] === 'completed') out.push(clue.elder);
  }
  return out;
}

/** Add missing earned clues in journey order. Returns the elder ids just added. */
export function syncClues(caseFile, missions) {
  const added = [];
  if (!caseFile || !Array.isArray(caseFile.clues)) return added;
  for (const id of earnedClues(missions)) {
    if (!caseFile.clues.includes(id)) {
      caseFile.clues.push(id);
      added.push(id);
    }
  }
  return added;
}

export function hasAllClues(caseFile) {
  if (!caseFile || !Array.isArray(caseFile.clues)) return false;
  return ELDERS.every((id) => caseFile.clues.includes(id));
}

export function orderedCode(caseFile) {
  const n = caseFile && caseFile.numbers;
  if (!n) return null;
  let code = '';
  for (const id of CODE_ORDER) {
    const d = n[id];
    if (!Number.isInteger(d) || d < 1 || d > 9) return null;
    code += String(d);
  }
  return code;
}

/** A safe copy. Earned clues are filled in quietly, with no toasts. */
export function cleanCaseFile(raw, seed, missions) {
  const numbers = validNumbers(raw && raw.numbers) ? copyNumbers(raw.numbers) : makeNumbers(seed);
  const clues = [];
  const src = raw && Array.isArray(raw.clues) ? raw.clues : [];
  for (const id of src) {
    if (typeof id === 'string' && ELDERS.includes(id) && !clues.includes(id)) clues.push(id);
    if (clues.length >= 6) break;
  }
  let revealed = !!(raw && raw.revealed === true) && ELDERS.every((id) => clues.includes(id));
  const caseFile = { clues, numbers, revealed };
  syncClues(caseFile, missions);
  if (!hasAllClues(caseFile)) caseFile.revealed = false;
  return caseFile;
}
