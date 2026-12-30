// =====================================================================
//  Telepathic dialogue (pure). Short Aussie beats, no three.js.
//  Buttons are Accept Mission, Turn In & Claim, Next, and Close.
// =====================================================================
import {
  accept, meet, missionById, npcById, npcPlace, onEvent, pickOffer, statusOf, badgeFor, turnIn,
} from './missions.js';
import { rewardEntries } from './rewardInfo.js';
import { CLUES } from './caseFile.js';

const GREET = {
  sea: 'G\'day, little blue. The reef hears you before I do. On a dark night the reef lights glow.',
  shore: 'Oi, don\'t dry out on my sand. I\'m Salty Sam, and the tide\'s on your side.',
  town: 'Ah, a visitor with eight good boots. I\'m Baz. Mind the pet flap.',
  bush: 'Quiet, you. The creek\'s talking. I\'m Wattle, and you\'re welcome in the shade.',
  outback: 'Strewth, you made the red country. I\'m Ollie. Hat stays on, even for octopuses. Some nights the stars fall.',
  waste: 'Careful, it\'s hot and dry out here. I\'m Vesper. Bring me something that shines.',
};

function sentences(text) {
  const parts = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const beats = [];
  for (let i = 0; i < parts.length; i += 3) beats.push(parts.slice(i, i + 3).join(' '));
  return beats.length ? beats : [text];
}

function body(npcId, offer, state) {
  const g = GREET[npcId] || 'Hello there.';
  if (!offer || offer.mode === 'banter') {
    const nxt = state?.nextNpc;
    const same = nxt && nxt === npcId;
    const who = nxt && !same && npcById(nxt);
    const extra = who ? ` Now go and see ${who.name} ${npcPlace(nxt)} for your next job. If you can't find them, use Guide me.` : '';
    return `${g} Nothing pressing just now. The water's still yours, and I'll be right here if a tale comes up.${extra}`;
  }
  const m = missionById(offer.id);
  if (offer.mode === 'offer') {
    if (offer.id === 'ocean_first_den') return `${g} Pebbles and a half shell are resting on the sand right here in Coralhaven. Dive down and have a look.`;
    if (offer.id === 'town_pet_flap') return `${g} ${m.blurb} See the pet flap on the house beside me? Slip through that one and another house, then come back.`;
    if (offer.id === 'chain_reef_relay') return `${g} I've a shell parcel that needs four sets of arms. Wattle, then Ollie, then Nana Pearl. Will you carry it?`;
    if (offer.id === 'finale_octo_council') return `${g} Every elder has a finished story now. Stay for the Council of Six Tides, and we'll light the rings together.`;
    if (offer.id === 'waste_glow_alchemy') return `${g} Craft Glow mix from one Ghost fungi and one Blue pollen. Find pale Ghost fungi on the rainforest floor in the western bush, south-west of here. Brush past a blue flower to gather Blue pollen.`;
    return `${g} ${m.blurb} I'll keep the kettle of seawater warm.`;
  }
  if (offer.mode === 'turnin') {
    if (offer.id === 'finale_octo_council') return 'You made it, love. All six of us are in the same tide. Turn it in and wear the crown.';
    if (offer.id === 'chain_reef_relay') return 'The parcel\'s home. Nana Pearl signs for it with a grin. Ready when you are.';
    return `You did it, proper. ${m.title} is ready to come home. Here is what you will get.`;
  }
  if (offer.id === 'chain_reef_relay') {
    const leg = state.progress?.chain_reef_relay?.flags?.leg;
    const who = leg === 'bush' ? 'Ranger Wattle' : leg === 'outback' ? 'Ochre Ollie' : 'Nana Pearl';
    return `Parcel\'s still sealed. Next stop is ${who}. Don\'t let a gull nick it.`;
  }
  return `${g} ${m.title} is still on the go. ${m.blurb}`;
}

function clueForTurnIn(id, caseFile) {
  if (!caseFile) return null;
  const clue = CLUES.find((c) => c.mission === id);
  if (!clue || (Array.isArray(caseFile.clues) && caseFile.clues.includes(clue.elder))) return null;
  const n = caseFile.numbers && caseFile.numbers[clue.elder];
  if (!Number.isInteger(n)) return null;
  return clue;
}

export function begin(npcId, state) {
  meet(state, npcId);
  const ready = onEvent(state, 'relay', { npc: npcId });
  const offer = pickOffer(state, npcId);
  const lines = sentences(body(npcId, offer, state));
  return { npcId, offer, lines, i: 0, ready, closed: false };
}

export function view(session, state) {
  const npc = npcById(session.npcId);
  const id = session.offer?.id;
  const st = id ? statusOf(state, id) : null;
  const more = session.i < session.lines.length - 1;
  let primary = null;
  if (!more && session.offer?.mode === 'offer') primary = { act: 'accept', label: 'Accept Mission' };
  if (!more && session.offer?.mode === 'turnin') primary = { act: 'turnin', label: 'Turn In & Claim' };
  return {
    biome: session.npcId,
    name: npc?.name || 'Octopus',
    role: npc?.role || '',
    line: session.lines[session.i] || '',
    badge: st ? badgeFor(st) : null,
    primary,
    next: more,
    ...rewardView(session),
  };
}

function rewardView(session) {
  const mode = session.offer?.mode;
  if (session.reward && (mode === 'banter' || !mode)) {
    return { rewardTitle: 'You received', rewards: rewardEntries(session.reward) };
  }
  if (!session.offer || mode === 'banter' || mode === 'remind') return { rewardTitle: '', rewards: [] };
  const rewards = rewardEntries(missionById(session.offer.id)?.reward);
  if (!rewards.length) return { rewardTitle: '', rewards: [] };
  if (mode === 'offer') return { rewardTitle: 'Rewards', rewards };
  if (mode === 'turnin') return { rewardTitle: 'Rewards when you hand in', rewards };
  return { rewardTitle: '', rewards: [] };
}

export function act(session, action, state, caseFile) {
  if (!session || session.closed) return { closed: true };
  if (action === 'close') { session.closed = true; return { closed: true }; }
  if (action === 'next') {
    if (session.i < session.lines.length - 1) { session.i++; return { closed: false, player: true }; }
    session.closed = true;
    return { closed: true };
  }
  if (action === 'accept' && session.offer?.mode === 'offer') {
    const id = session.offer.id;
    if (!accept(state, id)) return { closed: false };
    if (state.states[id] === 'ready_to_turn_in') {
      session.offer = { id, mode: 'turnin' };
      session.lines = sentences('We\'re already at the good part. Turn it in whenever you like.');
      session.i = 0;
      return { closed: false, player: true };
    }
    session.offer = { id, mode: 'remind' };
    session.lines = sentences('Beauty. Off you go, then. I\'ll know when it\'s done.');
    session.i = 0;
    return { closed: false, player: true };
  }
  if (action === 'turnin' && session.offer?.mode === 'turnin') {
    const id = session.offer.id;
    const reward = turnIn(state, id);
    session.offer = { id, mode: 'banter' };
    if (reward) {
      const nxt = state.nextNpc;
      const from = state.nextFrom;
      const who = nxt && npcById(nxt);
      const still = Object.values(state.states || {}).some((s) => s === 'active' || s === 'ready_to_turn_in');
      let follow;
      if (nxt && nxt === from) follow = "Talk to me again when you're ready for your next mission.";
      else if (who) follow = `Now go and see ${who.name} ${npcPlace(nxt)} for your next job. If you can't find them, use Guide me.`;
      else if (still) follow = 'Finish the missions you already have, little blue. Good luck!';
      else follow = 'That is the last of the tales. Thank you, little blue. The coast is yours.';
      session.lines = ['There we go. Rings up, everyone. Lovely work!', follow];
      session.reward = reward;
      const earned = clueForTurnIn(id, caseFile);
      if (earned) {
        session.lines.push(earned.line);
        session.lines.push(`They also gave you a mystery number: ${caseFile.numbers[earned.elder]}. It's marked with a ${earned.shapeName}.`);
      }
    } else {
      session.lines = sentences('Hang on, that one isn\'t ready yet.');
    }
    session.i = 0;
    return { closed: false, player: true, reward, celebrate: !!reward };
  }
  return { closed: false };
}
