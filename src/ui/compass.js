// Horizontal compass strip at the top middle of the screen.
// Shows the direction the octopus is travelling. North is -z and east is +x,
// matching the map, so bearing = 180 deg - heading.
const MARKS = [
  [0, 'N'], [45, 'NE'], [90, 'E'], [135, 'SE'], [180, 'S'], [225, 'SW'], [270, 'W'], [315, 'NW'],
];
const SPAN = 180; // degrees visible across the strip

export class Compass {
  constructor(parent = document.body) {
    const el = document.createElement('div');
    el.id = 'compass';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', 'Compass');
    const tape = document.createElement('div');
    tape.className = 'compass-tape';
    const caret = document.createElement('i');
    caret.className = 'compass-caret';
    const read = document.createElement('b');
    read.className = 'compass-read';
    el.append(tape, caret, read);
    parent.appendChild(el);
    this.el = el; this.tape = tape; this.read = read;
    this.items = [];
    // three copies of every mark so the strip wraps smoothly
    for (let k = -1; k <= 1; k++) {
      for (const [deg, label] of MARKS) {
        const s = document.createElement('span');
        s.textContent = label;
        s.className = label.length === 1 ? 'major' + (label === 'N' ? ' north' : '') : 'minor';
        tape.appendChild(s);
        this.items.push({ s, deg: deg + k * 360 });
      }
      for (let d = 15; d < 360; d += 15) {
        if (d % 45 === 0) continue;
        const t = document.createElement('span');
        t.className = 'tick';
        tape.appendChild(t);
        this.items.push({ s: t, deg: d + k * 360 });
      }
    }
    this.last = NaN;
  }

  setVisible(on) { this.el.style.display = on ? '' : 'none'; }

  update(heading) {
    if (!Number.isFinite(heading)) return;
    let b = (180 - heading * 180 / Math.PI) % 360;
    if (b < 0) b += 360;
    const r = Math.round(b);
    if (r === this.last) return;
    this.last = r;
    for (const it of this.items) {
      const off = it.deg - b;
      if (Math.abs(off) > SPAN / 2) { it.s.style.display = 'none'; continue; }
      it.s.style.display = '';
      it.s.style.left = (50 + off / SPAN * 100) + '%';
    }
    const name = MARKS[Math.round(b / 45) % 8][1];
    this.read.textContent = `${name} ${r % 360}°`;
    this.el.setAttribute('aria-label', `Heading ${name}, ${r % 360} degrees`);
  }
}
