// Armourer. Pearl prices, baby discount, and a shield mark that grows with the tier.
import { ARMOUR_TIERS, buyArmour, equipArmour, pearlPrice, shopDiscount } from '../systems/market.js';

function shield(bands) {
  const bars = [0, 1, 2, 3].slice(0, bands).map((i) => `<i style="top:${8 + i * 5}px"></i>`).join('');
  return `<span class="shield s${bands}" aria-hidden="true">${bars}</span>`;
}

export class ArmourPanel {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('armour');
    this.root?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') this.game.closeArmour();
      else if (b.dataset.act === 'buy') this.buy(b.dataset.id);
      else if (b.dataset.act === 'equip') this.equip(b.dataset.id);
    });
  }

  buy(id) {
    const g = this.game;
    const res = buyArmour(g.pearls, g.armour, id, g.progress?.babies || 0);
    if (!res.ok) return false;
    g.pearls = res.pearls;
    g.armour = res.armour;
    g.syncShopArmour?.();
    this.render();
    g.playHud?.update?.(0);
    g.saveSoon?.('armour');
    return true;
  }

  equip(id) {
    const g = this.game;
    const res = equipArmour(g.armour, id);
    if (!res.ok) return false;
    g.armour = res.armour;
    g.syncShopArmour?.();
    this.render();
    g.saveSoon?.('armour');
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
    const list = this.root?.querySelector('#armour-list');
    const head = this.root?.querySelector('#armour-off');
    if (!list) return;
    const g = this.game;
    const babies = g.progress?.babies || 0;
    const pct = shopDiscount(babies);
    if (head) {
      head.innerHTML = `<i class="octo" aria-hidden="true"></i><span>${babies > 0 ? `×${babies} rescued · ${pct}% off` : '0 rescued · full price'}</span>`;
    }
    const owned = new Set(g.armour?.owned || ['none']);
    const equipped = g.armour?.equipped || 'none';
    const pearls = g.pearls || 0;
    list.innerHTML = ARMOUR_TIERS.map((t) => {
      const price = pearlPrice(t.price, babies);
      const have = owned.has(t.id);
      const on = equipped === t.id;
      let act = 'equip';
      let label = 'Equip';
      let disabled = false;
      let mark = 'open';
      if (on) { label = 'Equipped'; disabled = true; mark = 'on'; act = 'equip'; }
      else if (!have && t.price > 0) {
        act = 'buy';
        if (pearls >= price) { label = 'Buy'; mark = 'buy'; }
        else { label = 'Need more Pearls'; disabled = true; mark = 'poor'; }
      } else if (!have) { label = 'Equip'; }
      const swim = t.swim < 1 ? `Swim ${Math.round(t.swim * 100)}% · 8% slower` : 'Swim unchanged';
      const cut = t.cut ? `${Math.round(t.cut * 100)}% less damage` : 'No damage cut';
      const cost = t.price <= 0
        ? '<span class="arm-price">Free</span>'
        : (pct > 0
          ? `<span class="arm-price"><s>${t.price}</s> <b>${price}</b> Pearls</span>`
          : `<span class="arm-price"><b>${price}</b> Pearls</span>`);
      const state = on ? 'Equipped' : have ? 'Owned' : t.price > 0 && pearls < price ? 'Locked' : 'For sale';
      return `<div class="arm-row" data-tier="${t.id}">
        ${shield(t.bands)}
        <div class="mkt-meta"><strong>${t.name}</strong><small>${cut} · ${swim}</small><small class="arm-state">${state}</small>${cost}</div>
        <button type="button" data-act="${act}" data-id="${t.id}" data-mark="${mark}"${disabled ? ' disabled' : ''}>${label}</button>
      </div>`;
    }).join('');
  }
}
