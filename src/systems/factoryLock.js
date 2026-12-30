// Factory door lock (pure). The panel order is the Case File clue order, not the spoken code order.
import { CLUES, hasAllClues } from './caseFile.js';

/** Left to right on the door: circle, triangle, square, star, diamond, hexagon. */
export const LOCK_SLOTS = CLUES.map((c) => ({ elder: c.elder, shape: c.shape, shapeName: c.shapeName }));

export const DOOR_OPEN_ANGLE = -95 * Math.PI / 180;

export function canUseLock(caseFile) {
  return !!caseFile && caseFile.revealed === true && hasAllClues(caseFile);
}

export function emptyWheels() {
  return [0, 0, 0, 0, 0, 0];
}

/** Turn one wheel by one step. 9 up wraps to 0, 0 down wraps to 9. */
export function stepWheel(values, i, dir) {
  const out = Array.isArray(values) ? values.slice() : emptyWheels();
  while (out.length < 6) out.push(0);
  if (i < 0 || i > 5) return out.slice(0, 6);
  const d = dir < 0 ? -1 : 1;
  const cur = Number.isInteger(out[i]) ? out[i] : 0;
  out[i] = (cur + d + 10) % 10;
  return out.slice(0, 6);
}

export function correctWheels(caseFile) {
  const n = caseFile && caseFile.numbers;
  if (!n) return null;
  return LOCK_SLOTS.map((s) => n[s.elder]);
}

/** True only when the Case File is revealed and every wheel matches that shape's number. */
export function checkLock(caseFile, values) {
  if (!canUseLock(caseFile)) return false;
  if (!Array.isArray(values) || values.length !== 6) return false;
  for (let i = 0; i < 6; i++) {
    const v = values[i];
    if (!Number.isInteger(v) || v < 0 || v > 9) return false;
    if (v !== caseFile.numbers[LOCK_SLOTS[i].elder]) return false;
  }
  return true;
}

/** A door stays unlocked only when the save says so and the Case File was revealed. */
export function cleanFactoryUnlocked(raw, caseFile) {
  return raw === true && !!caseFile && caseFile.revealed === true;
}

/** A spot just in front of the door, outside the building. */
export function factoryDoorPoint(world) {
  const f = world?.landmarks?.find((l) => l.kind === 'factory');
  if (!f) return null;
  return { x: f.x + 3, y: f.y, z: f.z + 9 };
}

/**
 * Free edge of the door in factory-local metres.
 * Hinge is (0.2, 7.12). Closed, the door runs 5.6 m along +X.
 * θ is the door yaw. At -90° the free edge is about (0.2, 12.72).
 */
export function doorEdgePoint(theta = 0) {
  const x = 5.6, z = 0;
  const c = Math.cos(theta), s = Math.sin(theta);
  return { x: 0.2 + x * c + z * s, z: 7.12 + (-x * s + z * c) };
}
