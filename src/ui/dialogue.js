// Soft-toon dialogue card. Shape and text together, never colour alone.
import { view } from '../systems/dialogue.js';

export class DialogueUI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('dialogue');
    this.nameEl = document.getElementById('dlg-name');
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
  }
  hide() { if (this.root) this.root.hidden = true; }
}
