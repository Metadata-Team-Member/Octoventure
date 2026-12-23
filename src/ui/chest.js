// Storage chest. Satchel on the left, chest on the right. Dark teal, words with every icon.
import { moveStack, CHEST_SLOTS } from '../systems/market.js';
import { loreOf } from '../systems/items.js';
import { icon } from './icons.js';

function row(id, n, side) {
  const name = loreOf(id)?.name || id;
  return `<div class="chest-row">
    <i class="mkt-ico">${icon(id)}</i>
    <span class="chest-name">${name}</span>
    <b>×${n}</b>
    <button type="button" data-act="one" data-side="${side}" data-id="${id}">Move 1</button>
    <button type="button" data-act="all" data-side="${side}" data-id="${id}">Move all</button>
  </div>`;
}

export class ChestPanel {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('chest');
    this.root?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') this.game.closeChest();
      else if (b.dataset.act === 'one' || b.dataset.act === 'all') this.move(b.dataset.side, b.dataset.id, b.dataset.act === 'all');
    });
  }

  move(side, id, all) {
    const g = this.game;
    const dir = side === 'bag' ? 'in' : 'out';
    const res = moveStack(g.inv, g.chest, id, dir, all);
    if (!res.ok) return false;
    g.chest = res.chest;
    this.render();
    g.saveSoon?.('chest');
    return true;
  }

  open() {
    this.render();
    if (this.root) this.root.hidden = false;
    this.root?.querySelector('[data-act="close"]')?.focus();
  }

  close() {
    if (this.root) this.root.hidden = true;
  }

  render() {
    if (!this.root) return;
    const bag = this.root.querySelector('#chest-bag');
    const box = this.root.querySelector('#chest-box');
    const note = this.root.querySelector('#chest-note');
    const g = this.game;
    const slots = (g.inv?.slots?.() || []).filter((s) => s.n > 0);
    const chest = g.chest || [];
    if (bag) bag.innerHTML = slots.length ? slots.map((s) => row(s.id, s.n, 'bag')).join('') : '<p class="chest-empty">Satchel is empty.</p>';
    if (box) box.innerHTML = chest.length ? chest.map((s) => row(s.id, s.n, 'box')).join('') : '<p class="chest-empty">Chest is empty.</p>';
    if (note) note.textContent = `${chest.length} of ${CHEST_SLOTS} slots`;
  }
}
