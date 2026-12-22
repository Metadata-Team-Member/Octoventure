// One small elder favour per Perth day, and a stamp calendar that never scolds a gap.
import { perthDate } from '../util/daily.js';

export const FAVOURS = [
  { id: 'cowrie', npc: 'shore', who: 'Salty Sam', ask: 'Bring me a fresh cowrie if one catches your eye.', thanks: 'A cowrie. I will keep it where the tide can see it.' },
  { id: 'reef', npc: 'sea', who: 'Nana Pearl', ask: 'Watch the reef after dark for me, just a quiet minute.', thanks: 'You saw the night reef. That is enough.' },
  { id: 'tide', npc: 'shore', who: 'Salty Sam', ask: 'Sit a low tide out on the sand. No prize for rushing.', thanks: 'You let the water go out. Lovely.' },
];

export function todayKey(d = new Date()) { return perthDate(d); }

/** the same calendar day always asks for the same favour */
export function favourFor(key) {
  const s = 'octopus-run:' + String(key || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return FAVOURS[(h >>> 0) % FAVOURS.length];
}

/** the favour matching a saved id, or today's */
export function favourById(id) {
  return FAVOURS.find((f) => f.id === id) || null;
}

/**
 * Add a mark to a day. Missed days are simply absent.
 * Marks stay lowercase words so an old save can keep them.
 */
export function stampDay(calendar, key, mark) {
  const days = Array.isArray(calendar?.days) ? calendar.days.map((d) => ({ key: d.key, marks: [...(d.marks || [])] })) : [];
  if (!key || !/^[0-9-]{8,12}$/.test(key)) return { days: days.slice(-7) };
  let day = days.find((d) => d.key === key);
  if (!day) { day = { key, marks: [] }; days.push(day); }
  if (typeof mark === 'string' && /^[a-z]+$/.test(mark) && !day.marks.includes(mark) && day.marks.length < 6) day.marks.push(mark);
  return { days: days.slice(-7) };
}
