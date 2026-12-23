// Ability shop. Same dark-teal card as the armourer, with the baby discount on Pearl prices.
import { POWERS, POWER_IDS, buyPower, nextBasePrice, powerNeed } from '../systems/powers.js';
import { pearlPrice, shopDiscount } from '../systems/market.js';

function pips(level) {
  return [1, 2, 3].map((n) => `<i class="${n <= level ? 'on' : ''}"></i>`).join('');
}

function mark(id) {
  if (id === 'inkCannon') return '<span class="pow-ico ink" aria-hidden="true"></span>';
  if (id === 'bubbleCannon') return '<span class="pow-ico bubble" aria-hidden="true"></span>';
  return '<span class="pow-ico burst" aria-hidden="true"></span>';
}

export class AbilityPanel {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ability');
    this.root?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') this.game.closeAbility();
      else if (b.dataset.act === 'buy') this.buy(b.dataset.id);
    });
  }

  buy(id) {
    const g = this.game;
    const res = buyPower(g.pearls, g.powers, id, g.progress?.babies || 0, g.levels?.level || 1);
    if (!res.ok) return false;
    g.pearls = res.pearls;
    g.powers = res.abilities;
    this.render();
    g.playHud?.update?.(0);
    g.saveSoon?.('ability');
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
    const list = this.root?.querySelector('#ability-list');
    const head = this.root?.querySelector('#ability-off');
    if (!list) return;
    const g = this.game;
    const babies = g.progress?.babies || 0;
    const pct = shopDiscount(babies);
    const level = g.levels?.level || 1;
    const pearls = g.pearls || 0;
    if (head) {
      head.innerHTML = `<i class="octo" aria-hidden="true"></i><span>${babies > 0 ? `×${babies} rescued · ${pct}% off` : '0 rescued · full price'}</span>`;
    }
    list.innerHTML = POWER_IDS.map((id) => {
      const spec = POWERS[id];
      const lv = g.powers?.[id] || 0;
      const base = nextBasePrice(id, lv);
      const price = base ? pearlPrice(base, babies) : 0;
      const need = lv < 3 ? powerNeed(lv + 1) : 0;
      const locked = lv < 3 && level < need;
      const poor = !locked && lv < 3 && pearls < price;
      let label = lv === 0 ? 'Buy' : 'Upgrade';
      let markId = 'buy';
      let disabled = false;
      if (lv >= 3) { label = 'Level 3'; disabled = true; markId = 'max'; }
      else if (locked) { label = `Reach level ${need}`; disabled = true; markId = 'lock'; }
      else if (poor) { label = 'Need more Pearls'; disabled = true; markId = 'poor'; }
      const state = lv === 0 ? 'Locked' : `Level ${lv}`;
      const cost = lv >= 3
        ? '<span class="arm-price">Maxed</span>'
        : (pct > 0
          ? `<span class="arm-price"><s>${base}</s> <b>${price}</b> Pearls</span>`
          : `<span class="arm-price"><b>${price}</b> Pearls</span>`);
      const gate = locked ? `<small class="arm-state"><i class="lock" aria-hidden="true"></i> Reach level ${need}</small>` : '';
      return `<div class="arm-row" data-power="${id}">
        ${mark(id)}
        <div class="mkt-meta"><strong>${spec.name}</strong><small>${spec.line}</small><small class="arm-state">${state}</small><span class="pips" aria-hidden="true">${pips(lv)}</span>${gate}${cost}</div>
        <button type="button" data-act="buy" data-id="${id}" data-mark="${markId}"${disabled ? ' disabled' : ''}>${label}</button>
      </div>`;
    }).join('');
  }
}
