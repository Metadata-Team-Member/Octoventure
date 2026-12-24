// Home decor at the craft bench. Same dark-teal card as the armourer. Shape plus words, not colour alone.
import { PLOT_DECOR, buyPlotDecor } from '../systems/plotDecor.js';
import { pearlPrice, shopDiscount } from '../systems/market.js';

function mark(id) {
  return `<span class="dec-ico ${id}" aria-hidden="true"></span>`;
}

export class PlotDecorPanel {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('plotdecor');
    this.root?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') this.game.closePlotDecor();
      else if (b.dataset.act === 'buy') this.buy(b.dataset.id);
    });
  }

  buy(id) {
    const g = this.game;
    const res = buyPlotDecor(g.pearls, g.plotDecor, id, g.progress?.babies || 0);
    if (!res.ok) return false;
    g.pearls = res.pearls;
    g.plotDecor = res.owned;
    if (g.village) g.village.plotOwned = res.owned;
    g.village?.syncPlotOwned?.(res.owned);
    this.render();
    g.playHud?.update?.(0);
    g.saveSoon?.('decor');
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
    const list = this.root?.querySelector('#plotdecor-list');
    const head = this.root?.querySelector('#plotdecor-off');
    if (!list) return;
    const g = this.game;
    const babies = g.progress?.babies || 0;
    const pct = shopDiscount(babies);
    const pearls = g.pearls || 0;
    const owned = new Set(g.plotDecor || []);
    if (head) {
      head.innerHTML = `<i class="octo" aria-hidden="true"></i><span>${babies > 0 ? `×${babies} rescued · ${pct}% off` : '0 rescued · full price'}</span>`;
    }
    list.innerHTML = PLOT_DECOR.map((spec) => {
      const have = owned.has(spec.id);
      const price = pearlPrice(spec.price, babies);
      const poor = !have && pearls < price;
      const label = have ? 'Placed' : (poor ? 'Need more Pearls' : 'Buy');
      const cost = have
        ? '<span class="arm-price">On your plot</span>'
        : (pct > 0
          ? `<span class="arm-price"><s>${spec.price}</s> <b>${price}</b> Pearls</span>`
          : `<span class="arm-price"><b>${price}</b> Pearls</span>`);
      return `<div class="arm-row" data-decor="${spec.id}">
        ${mark(spec.id)}
        <div class="mkt-meta"><strong>${spec.name}</strong><small>${spec.line}</small>${cost}</div>
        <button type="button" data-act="buy" data-id="${spec.id}"${have || poor ? ' disabled' : ''}>${label}</button>
      </div>`;
    }).join('');
  }
}
