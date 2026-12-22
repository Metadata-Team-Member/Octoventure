// Reef market panel. Dark teal, icons beside every cost, Close never Cancel.
import { MARKET_GOODS, canTrade, trade } from '../systems/market.js';
import { icon } from './icons.js';

export class MarketPanel {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('market');
    this.list = document.getElementById('mkt-list');
    this.root?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') this.game.closeMarket();
      else if (b.dataset.act === 'trade') this.buy(b.dataset.id);
    });
  }

  buy(id) {
    const g = this.game;
    if (!trade(g.inv, g.stalls, id)) return false;
    if (g.octopus) g.octopus.polish = g.stalls.polish ? 0.08 : 0;
    this.render();
    g.saveSoon?.('market');
    return true;
  }

  open() {
    this.render();
    if (this.root) this.root.hidden = false;
    const close = this.root?.querySelector('[data-act="close"]');
    close?.focus();
  }

  close() {
    if (this.root) this.root.hidden = true;
  }

  render() {
    if (!this.list) return;
    const inv = this.game.inv;
    const stalls = this.game.stalls;
    const rows = MARKET_GOODS.map((g) => {
      const costs = Object.entries(g.cost).map(([id, n]) => {
        const have = inv?.count(id) || 0;
        const short = have < n;
        return `<span class="mkt-cost${short ? ' short' : ''}"><i>${icon(id)}</i><span>${n}</span>${short ? '<b class="mkt-mark">short</b>' : ''}</span>`;
      }).join('');
      const uniqueOwned = g.kind !== 'consumable' && !!stalls?.owned?.includes(g.id);
      const afford = canTrade(inv, stalls, g.id);
      const label = uniqueOwned ? 'Owned' : afford ? 'Trade' : 'Need more';
      return `<div class="mkt-row" data-good="${g.id}">
        <i class="mkt-ico">${icon(g.id)}</i>
        <div class="mkt-meta"><strong>${g.name}</strong><small>${g.desc}</small><div class="mkt-costs">${costs}</div></div>
        <button type="button" data-act="trade" data-id="${g.id}"${afford ? '' : ' disabled'}>${label}</button>
      </div>`;
    }).join('');
    this.list.innerHTML = rows;
  }
}
