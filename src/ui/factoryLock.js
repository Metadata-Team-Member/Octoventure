// Factory lock panel. Wheels stay in memory on the game; this view only shows them.
import { LOCK_SLOTS, stepWheel } from '../systems/factoryLock.js';
import { icon } from './icons.js';

const NAMES = LOCK_SLOTS.map((s) => s.shapeName.charAt(0).toUpperCase() + s.shapeName.slice(1));

export class FactoryLockUI {
  constructor(game) {
    this.game = game;
    this.sel = 0;
    this._lastWheel = 0;
    this.root = document.createElement('div');
    this.root.id = 'factory-lock';
    this.root.hidden = true;
    this.root.innerHTML = `
      <div class="fl-dialog" role="dialog" aria-modal="true" aria-labelledby="fl-title" aria-describedby="fl-intro">
        <h2 id="fl-title">Factory lock</h2>
        <p id="fl-intro">Match each shape to the number marked with it in your Case File.</p>
        <div class="fl-wheels"></div>
        <p class="fl-status" role="status" aria-live="polite"></p>
        <div class="fl-actions">
          <button type="button" class="fl-try">Try</button>
          <button type="button" class="fl-case">Case File</button>
          <button type="button" class="fl-close">Close</button>
        </div>
        <p class="fl-help"></p>
      </div>`;
    document.body.appendChild(this.root);
    this.dialog = this.root.querySelector('.fl-dialog');
    this.wheelsEl = this.root.querySelector('.fl-wheels');
    this.statusEl = this.root.querySelector('.fl-status');
    this.helpEl = this.root.querySelector('.fl-help');
    this.btnTry = this.root.querySelector('.fl-try');
    this.btnCase = this.root.querySelector('.fl-case');
    this.btnClose = this.root.querySelector('.fl-close');
    this.wheelEls = [];
    for (let i = 0; i < 6; i++) {
      const shape = LOCK_SLOTS[i].shape;
      const name = NAMES[i];
      const el = document.createElement('div');
      el.className = 'fl-wheel';
      el.setAttribute('role', 'group');
      el.innerHTML = `
        <i aria-hidden="true">${icon('case_' + shape)}</i>
        <span class="fl-name"></span>
        <span class="fl-mark" aria-hidden="true">◆</span>
        <button type="button" class="fl-up" aria-label="Turn ${name.toLowerCase()} wheel up">▲</button>
        <b class="fl-digit">0</b>
        <button type="button" class="fl-down" aria-label="Turn ${name.toLowerCase()} wheel down">▼</button>`;
      el.querySelector('.fl-name').textContent = name;
      const up = el.querySelector('.fl-up');
      const down = el.querySelector('.fl-down');
      up.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.turn(i, 1); });
      down.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.turn(i, -1); });
      this.wheelsEl.appendChild(el);
      this.wheelEls.push(el);
    }
    this.btnTry.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.game.tryFactoryCode(); });
    this.btnCase.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.openCase(); });
    this.btnClose.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.game.closeFactoryLock(); });
    this.root.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.status('Your Case File is in the Satchel under Missions.');
  }

  focusables() {
    return [this.btnTry, this.btnCase, this.btnClose, ...this.wheelEls.flatMap((el) => [...el.querySelectorAll('button')])];
  }

  open() {
    this.sel = Math.max(0, Math.min(5, this.sel || 0));
    this.root.hidden = false;
    this.status('Your Case File is in the Satchel under Missions.');
    this.help();
    this.paint();
    const first = this.wheelEls[this.sel]?.querySelector('.fl-up');
    first?.focus();
  }

  close() {
    this.root.hidden = true;
    this.dialog.classList.remove('wobble');
    if (this.root.contains(document.activeElement)) document.activeElement.blur();
  }

  help() {
    const g = this.game;
    const pad = !!g.input?.pad?.connected;
    const touch = !!g.mobile;
    if (pad) this.helpEl.textContent = 'D-pad or left stick: choose and turn · A: try · X: Case File · B: close';
    else if (touch) this.helpEl.textContent = 'Tap the arrows to turn each wheel, then tap Try.';
    else this.helpEl.textContent = 'Left/Right or A/D: choose a wheel · Up/Down or W/S: turn · Enter: try · Esc: close';
  }

  status(text) { this.statusEl.textContent = text; }

  paint() {
    const values = this.game.factoryWheels || [0, 0, 0, 0, 0, 0];
    for (let i = 0; i < 6; i++) {
      const el = this.wheelEls[i];
      const v = values[i] | 0;
      el.classList.toggle('selected', i === this.sel);
      el.querySelector('.fl-digit').textContent = String(v);
      el.setAttribute('aria-label', `${NAMES[i]} wheel, currently ${v}`);
    }
  }

  turn(i, dir) {
    this.sel = i;
    this.game.factoryWheels = stepWheel(this.game.factoryWheels, i, dir);
    this.paint();
    this.game.audio?.lockTick?.();
    this.game.syncFactoryWheels?.(false);
  }

  wobble(reduced) {
    this.status('↻ Not quite. Try matching each shape to its number in your Case File.');
    if (reduced) return;
    const d = this.dialog;
    d.classList.remove('wobble');
    void d.offsetWidth;
    d.classList.add('wobble');
  }

  openCase() {
    const g = this.game;
    g.closeFactoryLock(false);
    g.openSatchel();
    g.satchel?.setTab('missions');
  }

  onKey(e) {
    const code = e.code;
    if (code === 'Tab') {
      e.preventDefault();
      const list = this.focusables();
      const i = Math.max(0, list.indexOf(document.activeElement));
      const n = list.length || 1;
      const next = e.shiftKey ? (i - 1 + n) % n : (i + 1) % n;
      list[next]?.focus();
      return;
    }
    if (code === 'Escape') {
      e.preventDefault();
      if (!e.repeat) this.game.closeFactoryLock();
      return;
    }
    const prev = code === 'ArrowLeft' || code === 'KeyA';
    const next = code === 'ArrowRight' || code === 'KeyD';
    const up = code === 'ArrowUp' || code === 'KeyW';
    const down = code === 'ArrowDown' || code === 'KeyS';
    if (prev || next || up || down) {
      e.preventDefault();
      const now = performance.now();
      if (e.repeat && now - this._lastWheel < 125) return;
      this._lastWheel = now;
      if (prev) this.sel = Math.max(0, this.sel - 1);
      else if (next) this.sel = Math.min(5, this.sel + 1);
      else this.turn(this.sel, up ? 1 : -1);
      if (prev || next) this.paint();
      return;
    }
    if (code === 'Enter' || code === 'NumpadEnter') {
      e.preventDefault();
      if (e.repeat) return;
      const ae = document.activeElement;
      if (ae === this.btnCase || ae === this.btnClose) { ae.click(); return; }
      this.game.tryFactoryCode();
      return;
    }
    e.preventDefault();
    if (this.game.input) {
      this.game.input.pressed.delete(code);
      this.game.input.keys.delete(code);
    }
  }

  /** Gamepad edges already read this frame. navY -1 turns up. */
  readPad(gp) {
    if (!gp || this.root.hidden) return;
    if (gp.navX) {
      this.sel = Math.max(0, Math.min(5, this.sel + gp.navX));
      this.paint();
    }
    if (gp.navY) this.turn(this.sel, gp.navY < 0 ? 1 : -1);
    if (gp.a) this.game.tryFactoryCode();
    if (gp.ink) this.game.closeFactoryLock();
    if (gp.nip) this.openCase();
  }
}
