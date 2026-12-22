// Deliberately tiny: there is no health bar, timer, hints or controls on screen.
// In play: the tide-and-sun dial, and (only if M has been pressed) a small round map. Overlays, a brief red flash when bitten, and ?debug=1 otherwise.
const $ = (id) => document.getElementById(id);

export class Hud {
  constructor() {
    this.el = {
      hurt: $('hurt'), debug: $('debug'), start: $('start'), pause: $('pause'), end: $('end'), endTitle: $('end-title'),
      loading: $('loading'), satchel: $('satchel'), clock: $('clock'), minimap: $('minimap'), copy: $('chip-copy'), paste: $('chip-paste'), codeIn: $('code-in'), play: $('play'), restart: $('restart'), opts: $('opts'), daily: $('chip-daily'), newWorld: $('chip-new'), motion: $('chip-motion'),
    };
  }
  /** reflect the current difficulty / daily setting on the pause-menu chips */
  setOptions({ difficulty, daily, reduced }) {
    for (const b of this.el.opts.querySelectorAll('[data-diff]')) b.classList.toggle('on', b.dataset.diff === difficulty);
    this.el.daily.classList.toggle('on', !!daily);
    if (this.el.motion) this.el.motion.classList.toggle('on', !!reduced);
  }
  setLoading(on) { this.el.loading.hidden = !on; }
  setStartVisible(on) { this.el.start.hidden = !on; }
  setPauseVisible(on) { this.el.pause.hidden = !on; }
  setSatchelVisible(on) { this.el.satchel.hidden = !on; }
  setEndVisible(on) { this.el.end.hidden = !on; }
  update(o) { this.el.hurt.style.opacity = (o.hurtFlash * 0.45).toFixed(2); }
  setDebug(text) { this.el.debug.hidden = !text; this.el.debug.textContent = text || ''; }
}
