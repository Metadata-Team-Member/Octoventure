// Reef market panel. Dark teal, icons beside every cost, Close never Cancel.
import { MARKET_GOODS, canTrade, trade, sellQuote, sellItems, sellLine, isKept, SELL_PRICE } from '../systems/market.js';
import { ALL_ITEMS, loreOf } from '../systems/items.js';
import { icon } from './icons.js';

function lock() {
  return '<span class="lock" aria-hidden="true"></span>';
}

export class MarketPanel {
  constructor(game) {
    this.game = game;
    this.tab = 'trade';
    this.pending = null;
    this.root = document.getElementById('market');
    this.list = document.getElementById('mkt-list');
    this.root?.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.dataset.act === 'close') this.game.closeMarket();
      else if (b.dataset.act === 'tab') this.setTab(b.dataset.tab);
      else if (b.dataset.act === 'trade') this.buy(b.dataset.id);
      else if (b.dataset.act === 'sell' || b.dataset.act === 'sellall') this.ask(b.dataset.id, b.dataset.act === 'sellall');
      else if (b.dataset.act === 'confirm') this.confirm();
      else if (b.dataset.act === 'cancel-sell') { this.pending = null; this.render(); }
    });
  }

  setTab(tab) {
    this.tab = tab === 'sell' ? 'sell' : 'trade';
    this.pending = null;
    this.render();
  }

  buy(id) {
    const g = this.game;
    if (!trade(g.inv, g.stalls, id)) return false;
    if (g.octopus) g.octopus.polish = g.stalls.polish ? 0.08 : 0;
    this.render();
    g.saveSoon?.('market');
    return true;
  }

  ask(id, all) {
    const q = sellQuote(this.game.inv, id, all);
    if (!q.ok) return;
    this.pending = { id, all };
    this.render();
  }

  confirm() {
    const p = this.pending;
    if (!p) return false;
    const g = this.game;
    const res = sellItems(g.inv, g.pearls, p.id, p.all);
    this.pending = null;
    if (res.ok) {
      g.pearls = res.pearls;
      g.playHud?.pop?.(`+${res.total} ${res.total === 1 ? 'Pearl' : 'Pearls'}`);
      g.playHud?.update?.(0);
      g.audio?.scoopChain?.(g.runTime);
      g.saveSoon?.('sell');
    }
    this.render();
    return res.ok;
  }

  open() {
    this.tab = 'trade';
    this.pending = null;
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
    const tabs = this.root?.querySelectorAll('[data-act="tab"]');
    tabs?.forEach((b) => { b.setAttribute('aria-pressed', b.dataset.tab === this.tab ? 'true' : 'false'); });
    if (this.tab === 'sell') this.renderSell();
    else this.renderTrade();
  }

  renderTrade() {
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

  renderSell() {
    const inv = this.game.inv;
    const pending = this.pending;
    const q = pending ? sellQuote(inv, pending.id, pending.all) : null;
    const confirm = q?.ok ? `<p class="mkt-confirm">${sellLine(q)} <button type="button" data-act="confirm">Confirm</button> <button type="button" data-act="cancel-sell">Not now</button></p>` : '';
    const rows = [];
    for (const id of ALL_ITEMS) {
      const n = inv?.count(id) || 0;
      if (n < 1) continue;
      const name = loreOf(id)?.name || id;
      if (isKept(id) || !SELL_PRICE[id]) {
        rows.push(`<div class="mkt-row" data-good="${id}">
          <i class="mkt-ico">${icon(id)}</i>
          <div class="mkt-meta"><strong>${name}</strong><small>${lock()} Kept</small></div>
          <button type="button" disabled>Kept</button>
        </div>`);
        continue;
      }
      const unit = SELL_PRICE[id];
      rows.push(`<div class="mkt-row" data-good="${id}">
        <i class="mkt-ico">${icon(id)}</i>
        <div class="mkt-meta"><strong>${name}</strong><small>×${n} · ${unit} ${unit === 1 ? 'Pearl' : 'Pearls'} each</small></div>
        <button type="button" data-act="sell" data-id="${id}">Sell</button>
        <button type="button" data-act="sellall" data-id="${id}">Sell all</button>
      </div>`);
    }
    this.list.innerHTML = confirm + (rows.length ? rows.join('') : '<p class="mkt-confirm">Nothing in the satchel to sell.</p>');
  }
}