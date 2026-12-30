// Soft-toon dialogue card. Shape and text together, never colour alone.
import { view } from '../systems/dialogue.js';
import { icon } from './icons.js';


// One distinct shape per biome band, so the speaker badge reads without colour.
const BIOME_ICON = {
  sea: { label: 'Ocean', shape: 'circle', svg: '<circle cx="12" cy="12" r="8" fill="#7fe3ee" stroke="#eafcff" stroke-width="1.6"/><path d="M6.5 13c1.8-2 3.6-2 5.5 0s3.7 2 5.5 0" fill="none" stroke="#0b2a36" stroke-width="1.6" stroke-linecap="round"/>' },
  shore: { label: 'Shore', shape: 'triangle', svg: '<path d="M12 3.5 21 19.5H3z" fill="#ffd98a" stroke="#fff6df" stroke-width="1.6" stroke-linejoin="round"/>' },
  town: { label: 'Suburb and farm', shape: 'square', svg: '<rect x="4" y="4" width="16" height="16" rx="2.5" fill="#cfe8d8" stroke="#f4fff8" stroke-width="1.6"/><path d="M7.5 12 12 8l4.5 4v5h-9z" fill="#1d3f52"/>' },
  bush: { label: 'Bush', shape: 'leaf', svg: '<path d="M5 19C5 9 11 4.5 20 4c.4 9-4.5 15-15 15z" fill="#8fe0a4" stroke="#eafff0" stroke-width="1.6" stroke-linejoin="round"/><path d="M7 17 16 8" stroke="#1d4a30" stroke-width="1.4" stroke-linecap="round"/>' },
  outback: { label: 'Mud and outback', shape: 'diamond', svg: '<path d="M12 2.8 21.2 12 12 21.2 2.8 12z" fill="#f2a26b" stroke="#fff0e4" stroke-width="1.6" stroke-linejoin="round"/>' },
  waste: { label: 'Wasteland', shape: 'hexagon', svg: '<path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4z" fill="#c9b3ff" stroke="#f3edff" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.6" fill="#2a1d4a"/>' },
};

export class DialogueUI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('dialogue');
    this.nameEl = document.getElementById('dlg-name');
    this.biomeEl = document.getElementById('dlg-biome');
    this.roleEl = document.getElementById('dlg-role');
    this.lineEl = document.getElementById('dlg-line');
    this.badgeEl = document.getElementById('dlg-status');
    this.primary = document.getElementById('dlg-primary');
    this.next = document.getElementById('dlg-next');
    this.closeBtn = document.getElementById('dlg-close');
    const stop = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
    this.primary?.addEventListener('click', stop(() => game.dialogueAct(this.primary.dataset.act || 'accept')));
    this.next?.addEventListener('click', stop(() => game.dialogueAct('next')));
    this.closeBtn?.addEventListener('click', stop(() => game.dialogueAct('close')));
  }
  show(session) {
    if (!this.root || !session) return;
    const v = view(session, this.game.missions);
    this.root.hidden = false;
    if (this.nameEl) this.nameEl.textContent = v.name;
    if (this.biomeEl) {
      const ic = BIOME_ICON[v.biome];
      this.biomeEl.hidden = !ic;
      if (ic) {
        this.biomeEl.dataset.biome = v.biome;
        this.biomeEl.dataset.shape = ic.shape;
        this.biomeEl.title = ic.label;
        this.biomeEl.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ic.svg}</svg>`;
      }
    }
    if (this.roleEl) this.roleEl.textContent = v.role;
    if (this.lineEl) this.lineEl.textContent = v.line;
    if (this.badgeEl) {
      const b = v.badge;
      this.badgeEl.hidden = !b;
      if (b) { this.badgeEl.className = 'dlg-status shape-' + b.shape; this.badgeEl.textContent = b.text; }
    }
    if (this.primary) {
      this.primary.hidden = !v.primary;
      if (v.primary) { this.primary.textContent = v.primary.label; this.primary.dataset.act = v.primary.act; }
    }
    if (this.next) this.next.hidden = !v.next;
    this.paintRewards(v);
  }
  paintRewards(v) {
    if (!this.lineEl) return;
    let box = this.rewardEl;
    if (!box) {
      box = document.createElement('div');
      box.className = 'dlg-rewards';
      box.hidden = true;
      this.lineEl.insertAdjacentElement('afterend', box);
      this.rewardEl = box;
    }
    const rows = v.rewards || [];
    if (!v.rewardTitle || !rows.length) { box.hidden = true; box.textContent = ''; return; }
    box.hidden = false;
    box.textContent = '';
    const title = document.createElement('p');
    title.className = 'dlg-reward-title';
    title.textContent = v.rewardTitle;
    box.append(title);
    for (const en of rows) {
      const row = document.createElement('div');
      row.className = 'dlg-reward';
      const mark = document.createElement('i');
      mark.innerHTML = icon(en.icon);
      const label = document.createElement('span');
      label.textContent = en.label;
      row.append(mark, label);
      box.append(row);
    }
  }
  hide() { if (this.root) this.root.hidden = true; }
}
