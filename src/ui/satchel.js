// =====================================================================
//  The satchel (Tab): a paused tide-pool nook. Pages (shell tabs): bag (gather + craft),
//  field journal, explored map, collection. A small octopus portrait shows worn things
//  and the current level (the only place a level number appears). Short tooltips name
//  unlocked badges, ingredients and crafted things (locked badges stay silent).
//  Mouse, keyboard (arrows / WASD, Q/E or 1-4 for pages, Enter / Space to use) and
//  gamepad (d-pad / stick, LB / RB pages, A uses, B closes).
// =====================================================================
import { icon } from './icons.js';
import { equipCharm, goodById } from '../systems/market.js';
import { isTrophy } from '../systems/placeables.js';
import { RECIPES, USABLE, FX, loreOf } from '../systems/items.js';
import { BADGES } from '../systems/levels.js';
import { ENTRIES, RARE, SECRET_IDS, TABS } from '../systems/journal.js';
import { unpackCell, exploreCell } from '../systems/save.js';
import { drawMap } from './map.js';
import { NPCS, badgeFor, emptyMissions, missionById, npcMissionIds, progressLabel, statusOf, mapPins, perkLabel, stepStatus, stepText, stepWhere, activeNext, npcById } from '../systems/missions.js';
import { rewardEntries } from '../systems/rewardInfo.js';
import { CLUES, orderedCode, hasAllClues } from '../systems/caseFile.js';
import { CHECKLIST } from '../systems/factoryInterior.js';
import { FINALE_CHECKS } from '../systems/finale.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function quietShells(days) {
  const real = (days || []).filter((d) => d && /^[0-9-]{8,12}$/.test(d.key));
  if (real.length < 2) return real.length ? real : [{ key: 'today', marks: ['visit'] }];
  const sorted = [...real].sort((a, b) => (a.key < b.key ? -1 : 1));
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0) {
      const a = Date.parse(sorted[i - 1].key + 'T00:00:00Z');
      const b = Date.parse(sorted[i].key + 'T00:00:00Z');
      const diff = Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : 0;
      for (let g = 1; g < diff && g < 6 && out.length < 7; g++) {
        out.push({ key: new Date(a + g * 86400000).toISOString().slice(0, 10), marks: [] });
      }
    }
    out.push(sorted[i]);
  }
  return out.slice(-7);
}

import babyPicUrl from '../assets/babyMenu.js';
const BABY_PIC = babyPicUrl;

// The Satchel portrait: a cute blue-ringed octopus (round head, big friendly eyes, rosy cheeks, a smile, short curly arms).
const OCTO_SVG = `<svg class="por-svg" viewBox="0 0 64 64" aria-hidden="true">
  <g class="por-arm-ink" fill="none" stroke-linecap="round" stroke-width="6.6">
      <path d="M17 32 C10 32.5 5.5 36.5 5 42 C4.6 46.8 8.2 49.4 10.8 47.2 C12.6 45.7 11.7 43.4 10 44.1"/>
      <path d="M47 32 C54 32.5 58.5 36.5 59 42 C59.4 46.8 55.8 49.4 53.2 47.2 C51.4 45.7 52.3 43.4 54 44.1"/>
      <path d="M21.5 37.5 C17.5 40.5 16 45 18 49 C19.6 52 23 51.8 23.4 49.4 C23.6 47.8 22.2 47.1 21.5 48.3"/>
      <path d="M42.5 37.5 C46.5 40.5 48 45 46 49 C44.4 52 41 51.8 40.6 49.4 C40.4 47.8 41.8 47.1 42.5 48.3"/>
      <path d="M27 40 C25.6 43.5 25.8 47.5 27.6 50 C29 52 31.2 51.2 30.8 49.4"/>
      <path d="M37 40 C38.4 43.5 38.2 47.5 36.4 50 C35 52 32.8 51.2 33.2 49.4"/>
      <path d="M15.5 27.5 C10.5 27.5 7 30 6.5 33.5"/>
      <path d="M48.5 27.5 C53.5 27.5 57 30 57.5 33.5"/>
  </g>
  <g class="por-body" fill="#d9711f" stroke="#d9711f">
    <g class="por-arms" fill="none" stroke-linecap="round" stroke-width="4.8">
      <path d="M17 32 C10 32.5 5.5 36.5 5 42 C4.6 46.8 8.2 49.4 10.8 47.2 C12.6 45.7 11.7 43.4 10 44.1"/>
      <path d="M47 32 C54 32.5 58.5 36.5 59 42 C59.4 46.8 55.8 49.4 53.2 47.2 C51.4 45.7 52.3 43.4 54 44.1"/>
      <path d="M21.5 37.5 C17.5 40.5 16 45 18 49 C19.6 52 23 51.8 23.4 49.4 C23.6 47.8 22.2 47.1 21.5 48.3"/>
      <path d="M42.5 37.5 C46.5 40.5 48 45 46 49 C44.4 52 41 51.8 40.6 49.4 C40.4 47.8 41.8 47.1 42.5 48.3"/>
      <path d="M27 40 C25.6 43.5 25.8 47.5 27.6 50 C29 52 31.2 51.2 30.8 49.4"/>
      <path d="M37 40 C38.4 43.5 38.2 47.5 36.4 50 C35 52 32.8 51.2 33.2 49.4"/>
      <path d="M15.5 27.5 C10.5 27.5 7 30 6.5 33.5"/>
      <path d="M48.5 27.5 C53.5 27.5 57 30 57.5 33.5"/>
    </g>
    <ellipse cx="32" cy="26.5" rx="17.5" ry="16.8"/>
  </g>
  <ellipse cx="25" cy="16" rx="5" ry="2.6" fill="#fff6df" opacity="0.3" transform="rotate(-20 25 16)"/>
  <g class="por-rings">
    <circle class="rim" cx="23.5" cy="14" r="2.9"/><circle class="dot" cx="23.5" cy="14" r="1.5"/>
    <circle class="rim" cx="40.5" cy="14" r="2.9"/><circle class="dot" cx="40.5" cy="14" r="1.5"/>
    <circle class="rim" cx="32" cy="11.2" r="2.3"/><circle class="dot" cx="32" cy="11.2" r="1.15"/>
  </g>
  <g class="por-eyes">
    <ellipse cx="25.5" cy="26.5" rx="4.6" ry="5.2" fill="#fffaf2"/>
    <ellipse cx="38.5" cy="26.5" rx="4.6" ry="5.2" fill="#fffaf2"/>
    <circle class="por-eye" cx="25.8" cy="27.1" r="2.9"/>
    <circle class="por-eye" cx="38.2" cy="27.1" r="2.9"/>
    <circle cx="24.6" cy="25.6" r="1.25" fill="#fff"/>
    <circle cx="37" cy="25.6" r="1.25" fill="#fff"/>
    <circle cx="27" cy="28.6" r="0.6" fill="#fff" opacity="0.85"/>
    <circle cx="39.4" cy="28.6" r="0.6" fill="#fff" opacity="0.85"/>
    <ellipse class="por-lid" cx="25.5" cy="26.5" rx="4.9" ry="5.5"/>
    <ellipse class="por-lid" cx="38.5" cy="26.5" rx="4.9" ry="5.5"/>
  </g>
  <ellipse cx="20.4" cy="33" rx="3" ry="1.8" fill="#ff8f8a" opacity="0.8"/>
  <ellipse cx="43.6" cy="33" rx="3" ry="1.8" fill="#ff8f8a" opacity="0.8"/>
  <path d="M28.6 32.8 Q32 36.4 35.4 32.8" fill="none" stroke="#3a2218" stroke-width="1.5" stroke-linecap="round"/>
  <g class="wear wear-kelp" hidden><path d="M22 16 C18 26 26 30 22 38" fill="none" stroke="#6a7a2a" stroke-width="2" stroke-linecap="round"/><path d="M42 16 C46 26 38 30 42 38" fill="none" stroke="#6a7a2a" stroke-width="2" stroke-linecap="round"/><path d="M32 13 C30 22 36 26 32 36" fill="none" stroke="#6a7a2a" stroke-width="2" stroke-linecap="round"/></g>
  <g class="wear wear-mimic" hidden><circle cx="24" cy="20" r="2.2" fill="#e4b842"/><circle cx="40" cy="22" r="1.8" fill="#ef6a78"/><circle cx="33" cy="16" r="1.6" fill="#e4b842"/></g>
  <g class="wear wear-shield" hidden><path d="M16 26 Q20 18 28 22 L26 34 Q20 36 16 30z" fill="#f3dcc9" stroke="#d9b49a"/><path d="M48 26 Q44 18 36 22 L38 34 Q44 36 48 30z" fill="#f3dcc9" stroke="#d9b49a"/></g>
  <g class="wear wear-jar" hidden><rect x="20" y="12" width="24" height="28" rx="4" fill="rgba(180,220,230,0.35)" stroke="rgba(220,245,255,0.7)" stroke-width="1.4"/><rect x="26" y="9" width="12" height="5" rx="1" fill="rgba(200,230,235,0.5)" stroke="rgba(220,245,255,0.7)"/></g>
</svg>`;

export class Satchel {
  /** @param game  Game (inv, abilities, audio, journal)  */
  constructor(root, game) {
    this.root = root; this.game = game; this.isOpen = false; this.lastFocus = null; this._tipId = null;
    this.tab = 'bag'; this._parallax = { x: 0, y: 0 }; this._t = 0;
    this.caseFileOpen = false;
    root.innerHTML = '';
    this.panel = el('div', 'sat-panel');
    this.den = el('div', 'sat-den', `<div class="sat-caustic"></div><div class="sat-weed"></div><div class="sat-bubbles"><i></i><i></i><i></i><i></i><i></i></div>`);
    this.den.setAttribute('aria-hidden', 'true');
    this.head = el('div', 'sat-head');
    this.portrait = el('div', 'sat-portrait', OCTO_SVG);
    this.levelBadge = el('b', 'sat-level', 'Level 1');
    this.levelBadge.setAttribute('aria-label', 'Level 1');
    this.levelBadge.title = 'Level 1';
    this.identity = el('div', 'sat-identity');
    this.identity.append(this.portrait, this.levelBadge);
    this.tabsEl = el('div', 'sat-tabs');
    const labels = { bag: 'Bag', journal: 'Journal', map: 'Map', collection: 'Collection', missions: 'Missions' };
    for (const id of TABS) {
      const glyph = { bag: 'bag', journal: 'journal', map: 'map', collection: 'collect', missions: 'missions' }[id] || 'bag';
      const b = el('button', 'sat-tab', `<i>${icon('tab_' + glyph)}</i><span>${labels[id] || id}</span>`);
      b.type = 'button'; b.dataset.tab = id; b.dataset.act = 'tab'; b.dataset.id = id;
      this.tabsEl.append(b);
    }
    this.closeBtn = el('button', 'sat-close', '×');
    this.closeBtn.type = 'button';
    this.closeBtn.dataset.act = 'close';
    this.closeBtn.setAttribute('aria-label', 'Close');
    this.head.append(this.identity, this.tabsEl, this.closeBtn);
    this.bag = el('div', 'sat-bag'); this.recs = el('div', 'sat-recipes'); this.fxrow = el('div', 'sat-fx'); this.badgeRow = el('div', 'sat-badges');
    this.keeps = el('div', 'sat-keeps'); this.keeps.hidden = true;
    const left = el('div', 'sat-left'); left.append(this.keeps, this.bag, this.fxrow, this.badgeRow);
    this.bagPage = el('div', 'sat-page sat-page-bag'); this.bagPage.append(left, this.recs);
    this.journalPage = el('div', 'sat-page sat-page-journal');
    this.mapPage = el('div', 'sat-page sat-page-map');
    this.mapWrap = el('div', 'sat-map-wrap');
    this.mapCanvas = document.createElement('canvas'); this.mapCanvas.className = 'sat-map'; this.mapCanvas.width = 640; this.mapCanvas.height = 480;
    this.mapCursor = document.createElement('canvas'); this.mapCursor.className = 'sat-map-cursor'; this.mapCursor.width = 640; this.mapCursor.height = 480;
    this.mapWrap.append(this.mapCanvas, this.mapCursor);
    this.homeRow = el('div', 'sat-home'); this.homeRow.hidden = true;
    this.mapHint = el('p', 'map-hint', 'Click or tap the map to set a marker. Tap it again to clear.');
    this.mapClear = el('button', 'map-clear', 'Clear marker');
    this.mapClear.type = 'button'; this.mapClear.dataset.act = 'clearmap';
    this.mapPage.append(this.homeRow, this.mapWrap, this.mapHint, this.mapClear);
    this.mapNote = el('p', 'sat-empty', 'You are here. Pale paper is coast you have not walked.');
    this.mapNote.hidden = true;
    this.mapLegend = el('div', 'map-legend', '<span><i class="mk mk-village"></i>Coralhaven</span><span><i class="mk mk-home"></i>Home</span><span><i class="mk mk-pearl"></i>Nana Pearl</span>');
    this.mapPage.append(this.mapNote, this.mapLegend);
    this.colPage = el('div', 'sat-page sat-page-col');
    this.misPage = el('div', 'sat-page sat-page-mis');
    this.pages = { bag: this.bagPage, journal: this.journalPage, map: this.mapPage, collection: this.colPage, missions: this.misPage };
    this.body = el('div', 'sat-body');
    this.body.append(this.bagPage, this.journalPage, this.mapPage, this.colPage, this.misPage);
    this.panel.append(this.den, this.head, this.body);
    this.tip = el('div', 'sat-tip'); this.tip.hidden = true; this.tip.setAttribute('role', 'tooltip');
    this.ghost = el('div', 'sat-ghost'); this.ghost.hidden = true;
    root.append(this.panel, this.tip, this.ghost);
    this._onResize = () => { if (this.isOpen && this.tab === 'map') this.renderMap(); };
    window.addEventListener('resize', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._mapRO = new ResizeObserver(() => { if (this.isOpen && this.tab === 'map') this.renderMap(); });
      this._mapRO.observe(this.mapWrap);
    }
    root.addEventListener('click', (e) => {
      const tab = e.target.closest('button[data-act="tab"]'); if (tab) { this.setTab(tab.dataset.id); return; }
      const ent = e.target.closest('[data-ent]'); if (ent) { this.openEntry(ent.dataset.ent); return; }
      const guide = e.target.closest('[data-guide]');
      if (guide) { this.game.guideTo?.(guide.dataset.guide); return; }
      const row = e.target.closest('[data-act="expand"]');
      if (row && !e.target.closest('button')) { this.toggleMission(row.dataset.id); return; }
      const b = e.target.closest('button[data-act]'); if (!b) return;
      this.act(b);
    });
    this.mapCanvas.addEventListener('click', (e) => this.onMapClick(e));
    root.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'Enter') e.preventDefault(); });
    root.addEventListener('mousedown', (e) => e.stopPropagation());
    root.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.dragStart(e); });
    root.addEventListener('pointermove', (e) => this.dragMove(e));
    root.addEventListener('pointerup', (e) => this.dragEnd(e));
    root.addEventListener('pointercancel', () => this.dragCancel());
    root.addEventListener('pointerover', (e) => this.tipFor(e.target));
    root.addEventListener('pointerout', (e) => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) this.hideTip(); });
    root.addEventListener('focusin', (e) => this.tipFor(e.target));
    root.addEventListener('focusout', (e) => { if (!e.relatedTarget || !root.contains(e.relatedTarget)) this.hideTip(); });
    root.addEventListener('pointermove', (e) => {
      if (this._drag) return;
      const r = this.panel.getBoundingClientRect();
      this._parallax.x = ((e.clientX - r.left) / r.width - 0.5) * 8;
      this._parallax.y = ((e.clientY - r.top) / r.height - 0.5) * 6;
    });
  }
  open() {
    this.isOpen = true; this.root.hidden = false;
    this.tab = this.game.journal?.tab || 'bag';
    this.render(); this.focusFirst();
    this.game.audio?.menuOpen?.();
  }
  close() {
    this.hideTip(); this.dragCancel(); this.isOpen = false; this.root.hidden = true;
    if (this.game.journal) this.game.journal.tab = this.tab;
    this.game.audio?.menuClose?.();
  }

  setTab(id) {
    if (!this.pages[id]) return;
    if (this.tab === id) {
      this.syncTab();
      if (id === 'map') this.renderMap();
      return;
    }
    this.tab = id;
    if (this.game.journal) this.game.journal.tab = id;
    if (id === 'map') this.game.compassPing?.();
    this.game.audio?.pageFlip?.();
    this.render();
    this.focusFirst();
  }
  nextTab() { const i = TABS.indexOf(this.tab); this.setTab(TABS[(i + 1) % TABS.length]); }
  prevTab() { const i = TABS.indexOf(this.tab); this.setTab(TABS[(i + TABS.length - 1) % TABS.length]); }

  syncTab() {
    for (const id of TABS) {
      this.pages[id].hidden = id !== this.tab;
      const b = this.tabsEl.querySelector(`[data-id="${id}"]`);
      if (b) b.classList.toggle('on', id === this.tab);
    }
  }

  render() {
    const keep = this.root.querySelector(':focus')?.dataset;
    this.renderPortrait();
    this.syncTab();
    this.renderBag();
    if (this.tab === 'journal') this.renderJournal();
    else if (this.tab === 'map') this.renderMap();
    else if (this.tab === 'collection') this.renderCollection();
    else if (this.tab === 'missions') this.renderMissions();
    if (keep && keep.id) {
      const n = this.root.querySelector(`button[data-act="${keep.act}"][data-id="${keep.id}"]`);
      if (n) n.focus({ preventScroll: true });
    } else if (this._tipId) this.tipFor(this.root.querySelector(`[data-tip="${this._tipId}"]`));
  }

  renderPortrait() {
    const g = this.game, o = g.octopus, lv = g.levels?.level || 1;
    if (this.levelBadge) {
      this.levelBadge.textContent = 'Level ' + lv;
      this.levelBadge.setAttribute('aria-label', 'Level ' + lv);
      this.levelBadge.title = 'Level ' + lv;
    }
    const show = (cls, on) => { const n = this.portrait.querySelector(cls); if (n) n.hidden = !on; };
    show('.wear-kelp', o.buff?.kelp > 0);
    show('.wear-jar', o.buff?.jar > 0);
    show('.wear-shield', o.buff?.shield > 0);
    show('.wear-mimic', o.buff?.mimic > 0);
    let charm = this.portrait.querySelector('.wear-charm');
    if (!charm) { charm = document.createElement('i'); charm.className = 'wear-charm'; this.portrait.append(charm); }
    const cid = g.stalls?.charm;
    charm.hidden = !cid;
    charm.innerHTML = cid ? icon(cid) : '';
    const body = this.portrait.querySelector('.por-body');
    const c = o.mat?.color, rings = o.ringBlue?.color;
    if (body && c) {
      const tint = `rgb(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)})`;
      body.style.fill = tint;
      body.style.stroke = tint;
      this.portrait.querySelectorAll('.por-lid').forEach((n) => { n.style.fill = tint; });
    }
    if (rings) {
      const tint = `rgb(${Math.round(rings.r * 255)},${Math.round(rings.g * 255)},${Math.round(rings.b * 255)})`;
      this.portrait.querySelectorAll('.por-rings .dot').forEach((n) => { n.style.fill = tint; });
    }
    this.portrait.classList.toggle('feast', (o.buff?.feast || 0) > 0 || (o.buff?.tonic || 0) > 0);
  }

  renderBag() {
    const g = this.game, inv = g.inv, o = g.octopus;
    this.bag.innerHTML = '';
    const slots = inv.slots();
    for (const s of slots) {
      const b = el('button', 'slot' + (s.n > 0 ? '' : ' none') + (USABLE.has(s.id) && s.n > 0 ? ' usable' : ''), `<i>${icon(s.id)}</i>` + (s.n > 0 ? `<b>${s.n}</b>` : ''));
      b.dataset.act = 'use'; b.dataset.id = s.id; b.dataset.tip = 'item:' + s.id; this.bag.append(b);
    }
    for (let i = slots.length; i < 25; i++) this.bag.append(el('div', 'slot empty', 'Empty'));
    this.recs.innerHTML = '';
    const vis = inv.visibleRecipes();
    for (const r of vis) {
      const can = inv.canCraft(r);
      const row = el('button', 'rec' + (can ? '' : ' no'));
      row.dataset.act = 'craft'; row.dataset.id = r.id; row.dataset.tip = 'item:' + r.out;
      let h = '';
      Object.entries(r.in).forEach(([k, n], i) => {
        const have = inv.count(k);
        h += (i ? `<u>${icon('plus')}</u>` : '') + `<span class="ing${have >= n ? '' : ' lack'}" data-tip="item:${k}"><i>${icon(k)}</i>${n > 1 ? `<b>${n}</b>` : ''}</span>`;
      });
      h += `<u class="arr">${icon('arrow')}</u><span class="res" data-tip="item:${r.out}"><i>${icon(r.out)}</i></span>`;
      row.innerHTML = h;
      if (r.id === 'glowmix') {
        const names = document.createElement('span');
        names.className = 'ing-name';
        names.textContent = 'Ghost fungi + Blue pollen';
        row.append(names);
      }
      this.recs.append(row);
    }
    if (!vis.length) this.recs.append(el('div', 'rec ghost', 'Empty'), el('div', 'rec ghost', 'Empty'));
    this.fxrow.innerHTML = '';
    const B = o.buff, add = (id, frac, n) => { const e = el('div', 'fxi', `<i>${icon(id)}</i>` + (n ? `<b>${n}</b>` : '') + (frac != null ? `<s style="width:${Math.round(clamp01(frac) * 100)}%"></s>` : '')); e.dataset.tip = 'item:' + id; this.fxrow.append(e); };
    if (B.shield > 0) add('shield', B.shield / FX.shield);
    if (B.jar > 0) add('hideaway', B.jar / FX.jar);
    if (B.kelp > 0) add('wrap', B.kelp / FX.kelp);
    if (B.mimic > 0) add('mimic', B.mimic / FX.mimic);
    if (B.feast > 0) add('feast', B.feast / FX.feast);
    if (B.tonic > 0) add('tonic', B.tonic / FX.tonic);
    if (o.venomReady) add('gland', 1);
    if (o.lethalDose) add('dose', 1);
    if (o.inkCharges > 0) add('inksac', null, o.inkCharges);
    if (g.abilities?.dens.length) add('den', null, g.abilities.dens.length);
    this.fxrow.hidden = !this.fxrow.children.length;
    this.badgeRow.innerHTML = '';
    const lv = g.levels, fresh = g.freshBadges;
    if (lv) for (const b of BADGES) {
      const got = lv.badges.has(b.id);
      const t = el(got ? 'button' : 'span', 'badge' + (got ? ' got' : '') + (got && fresh?.has(b.id) ? ' new' : ''), `<i>${icon(b.glyph)}</i>`);
      t.dataset.badge = b.id;
      if (got) { t.dataset.tip = 'badge:' + b.id; t.type = 'button'; }
      this.badgeRow.append(t);
    }
    if (fresh) fresh.clear();
    this.renderKeeps();
  }

  renderKeeps() {
    const g = this.game;
    const items = [];
    for (const id of g.missions?.trophies || []) if (isTrophy(id) && !items.some((it) => it.id === id)) items.push({ id, kind: 'trophy' });
    for (const id of g.stalls?.owned || []) {
      const good = goodById(id);
      if (!good || good.kind === 'consumable' || good.kind === 'upgrade') continue;
      items.push({ id, kind: good.kind });
    }
    this.keeps.innerHTML = '';
    this.keeps.hidden = items.length === 0;
    const charm = g.stalls?.charm;
    const caveKeep = new Set(['grotto_crystal', 'crystal_charm']);
    for (const it of items) {
      const good = goodById(it.id);
      const cave = caveKeep.has(it.id);
      const b = el('button', 'keep' + (cave ? ' cave-keep' : '') + (it.kind === 'charm' && charm === it.id ? ' on' : ''));
      b.type = 'button';
      const mark = document.createElement('i');
      mark.innerHTML = icon(it.kind === 'trophy' ? 'trophy' : it.id);
      b.append(mark);
      if (cave) {
        const text = document.createElement('span');
        const name = document.createElement('b');
        name.textContent = good?.name || it.id;
        const desc = document.createElement('small');
        desc.textContent = good?.desc || '';
        text.append(name, desc);
        b.append(text);
        if (it.id === 'crystal_charm' && charm === it.id) {
          const wear = document.createElement('em');
          wear.textContent = 'Wearing';
          b.append(wear);
        }
        b.setAttribute('aria-label', good?.name || it.id);
        b.title = good?.name || it.id;
      } else {
        b.setAttribute('aria-label', it.id);
      }
      b.dataset.id = it.id;
      b.dataset.kind = it.kind;
      b.dataset.act = it.kind === 'charm' ? 'charm' : 'keep';
      this.keeps.append(b);
    }
  }

  renderJournal() {
    const J = this.game.journal, page = this.journalPage;
    page.innerHTML = '';
    const list = el('div', 'sat-jlist');
    let last = '';
    for (const e of ENTRIES) {
      if (e.group !== last) { last = e.group; list.append(el('div', 'sat-jrule')); }
      const got = J?.has(e.id);
      const b = el(got ? 'button' : 'span', 'j-ent' + (got ? ' got stamped' : ''), `<i>${icon(e.glyph)}</i>`);
      b.dataset.ent = e.id;
      if (got) { b.type = 'button'; b.dataset.tip = 'entry:' + e.id; b.dataset.act = 'entry'; b.dataset.id = e.id; }
      list.append(b);
    }
    this.jpage = el('div', 'sat-jpage');
    this.jpage.hidden = true;
    page.append(list, this.jpage);
  }
  openEntry(id) {
    const e = ENTRIES.find((q) => q.id === id);
    if (!e || !this.game.journal?.has(id)) return;
    this.jpage.hidden = false;
    this.jpage.classList.remove('flip'); void this.jpage.offsetWidth; this.jpage.classList.add('flip');
    this.jpage.innerHTML = `<strong>${esc(e.title)}</strong><small>${esc(e.note)}${e.aside ? ' ' + esc(e.aside) : ''}</small>`;
    this.game.audio?.pageFlip?.();
  }

  renderMap() {
    const g = this.game, c = this.mapCanvas, world = g.world;
    if (!world) return;
    this.fitMapCanvas();
    const ctx = c.getContext('2d');
    const seaOk = !!g.progress?.seaReached;
    const cells = [...(g.explored || [])].map((n) => { const { ix, iz } = unpackCell(n); return { x: ix * 100 + 50, z: iz * 100 + 50 }; });
    const ex = g.explored || new Set();
    const seen = (x, z) => ex.has(exploreCell(x, z));
    const babies = [];
    for (const b of world.babies || []) if (b.found) babies.push(b);
    for (const r of world.regions?.list || []) for (const b of r.babies || []) if (b.found) babies.push(b);
    const puddles = [];
    for (const q of world.waters || []) if ((q.kind === 'puddle' || q.kind === 'pond' || q.kind === 'tidepool') && seen(q.x, q.z)) { puddles.push(q); if (puddles.length >= 40) break; }
    const o = g.octopus;
    const wp = g.waypoint;
    const aim = g.missionAim?.() || null;
    this.mapInfo = drawMap(ctx, c.width, c.height, {
      cells, seaOk, biomeAt: (x, z) => world.biomeAt(x, z), trail: g.trail || [],
      dens: g.abilities?.denList?.() || [], babies: babies.filter((b) => seen(b.x, b.z)), puddles,
      me: o ? { x: o.x, z: o.z } : null,
      decor: g.decor?.list || [],
      known: g.levels?.st?.biomes || null,
      marks: (g.places?.marks() || []).filter((p) => seen(p.x, p.z)),
      npcs: mapPins(g.missions, world.npcCamps, seen),
      landmarks: g.landmarks?.() || [],
      seen,
      waypoint: wp ? { x: wp.x, z: wp.z } : null,
      target: aim && (!wp || Math.hypot(aim.x - wp.x, aim.z - wp.z) > 8) ? { x: aim.x, z: aim.z } : null,
    });
    const drawn = cells.filter((q) => seaOk || world.biomeAt(q.x, q.z) !== 'sea');
    if (this.mapNote) this.mapNote.hidden = drawn.length > 0;
    this.paintCursor();
    this.paintHome();
  }
  fitMapCanvas() {
    const wrap = this.mapWrap;
    if (!wrap) return;
    const r = wrap.getBoundingClientRect();
    const w = Math.max(2, Math.round(r.width));
    const h = Math.max(2, Math.round(r.height));
    if (w < 8 || h < 8) return;
    if (this.mapCanvas.width !== w || this.mapCanvas.height !== h) {
      const sx = this._cur ? this._cur.x / this.mapCanvas.width : 0.5;
      const sy = this._cur ? this._cur.y / this.mapCanvas.height : 0.5;
      this.mapCanvas.width = w;
      this.mapCanvas.height = h;
      this.mapCursor.width = w;
      this.mapCursor.height = h;
      if (this._cur) { this._cur.x = sx * w; this._cur.y = sy * h; }
    }
  }
  paintCursor() {
    const c = this.mapCursor;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    if (!this._curOn || !this._cur) return;
    ctx.save();
    ctx.strokeStyle = '#f2fbff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this._cur.x, this._cur.y, 11, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#1a1208';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(this._cur.x, this._cur.y, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  onMapClick(e) {
    const info = this.mapInfo;
    if (!info?.unproject) return;
    const rect = this.mapCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) * (this.mapCanvas.width / rect.width);
    const py = (e.clientY - rect.top) * (this.mapCanvas.height / rect.height);
    const w = info.unproject(px, py);
    this.game.placeWaypoint?.(w.x, w.z, { toggle: true, guide: false });
    this.renderMap();
  }
  nudgeMap(rx, up, dt) {
    const c = this.mapCanvas;
    if (!this._cur) this._cur = { x: c.width / 2, y: c.height / 2 };
    const sp = 280 * (dt || 0.016);
    this._cur.x = Math.max(12, Math.min(c.width - 12, this._cur.x + rx * sp));
    this._cur.y = Math.max(12, Math.min(c.height - 12, this._cur.y - up * sp));
    this._curOn = true;
    this.paintCursor();
  }
  placeCursor() {
    if (!this._cur || !this.mapInfo?.unproject) return;
    const w = this.mapInfo.unproject(this._cur.x, this._cur.y);
    this.game.placeWaypoint?.(w.x, w.z, { toggle: true, guide: false });
    this.renderMap();
  }
  toggleMission(id) {
    const current = this._misTouched ? this._misOpen : (this.game.missions?.pinned || null);
    this._misTouched = true;
    this._misOpen = current === id ? null : id;
    this.renderMissions();
  }
  paintHome() {
    const g = this.game, row = this.homeRow;
    if (!row) return;
    const dens = g.abilities?.dens || [];
    row.innerHTML = '';
    if (!dens.length) { row.hidden = true; return; }
    row.hidden = false;
    const bits = g.decor?.list || [];
    for (const d of dens) {
      const nest = el('span', 'sat-nest', `<i>${icon('den')}</i>`);
      for (const p of bits) if (Math.hypot(p.denx - d.x, p.denz - d.z) < 0.5) nest.append(el('i', '', icon(p.id)));
      row.append(nest);
    }
  }

  renderCollection() {
    const g = this.game, page = this.colPage;
    page.innerHTML = '';
    const hint = el('p', 'sat-empty', 'Silhouettes fill in when you find them.');
    const wall = el('div', 'sat-col');
    const babies = g.world?.babies || [];
    const got = g.progress?.rescued || new Set();
    for (const b of babies) {
      const id = String(b.id ?? b);
      const found = got.has(id) || got.has(b.id);
      const p = el(found ? 'button' : 'span', 'col-port' + (found ? ' got' : ''), found ? this.babyPortrait(id) : `<i>${icon('b_baby')}</i>`);
      if (found) { p.type = 'button'; p.dataset.tip = 'entry:octo-baby'; }
      wall.append(p);
    }
    const rares = el('div', 'sat-rares');
    for (const id of RARE) {
      const found = !!(g.inv?.seen?.has(id) || g.inv?.count(id) > 0 || g.inv?.made?.has(id));
      const L = loreOf(id);
      const p = el(found ? 'button' : 'span', 'col-rare' + (found ? ' got' : ''), `<i>${icon(id)}</i>`);
      if (found) { p.type = 'button'; p.dataset.tip = 'item:' + id; p.dataset.act = 'look'; p.dataset.id = id; }
      rares.append(p);
      void L;
    }
    for (const id of SECRET_IDS) {
      const found = !!g.journal?.has(id);
      const e = ENTRIES.find((q) => q.id === id);
      const p = el(found ? 'button' : 'span', 'col-rare' + (found ? ' got' : ''), `<i>${icon(e.glyph)}</i>`);
      if (found) { p.type = 'button'; p.dataset.tip = 'entry:' + id; }
      rares.append(p);
    }
    page.append(hint, wall, rares);
  }
  babyPortrait(id) {
    // rendered from the in-game Blender baby octopus model (src/assets/models/baby_octopus.glb)
    return `<img class="baby-pic" src="${BABY_PIC}" alt="" draggable="false">`;
  }

  renderMissions() {
    const page = this.misPage, g = this.game;
    const state = g.missions || emptyMissions();
    page.innerHTML = '';
    this.renderCaseFile(page);
    const nxt = activeNext(state);
    const who = nxt && npcById(nxt);
    if (who) {
      const same = state.nextFrom === nxt;
      const card = el('section', 'mis-npc met');
      const title = document.createElement('h3');
      const kick = document.createElement('span');
      kick.textContent = same ? 'Next mission' : 'Next friend';
      const small = document.createElement('small');
      small.textContent = who.name;
      title.append(kick, small);
      card.append(title);
      const line = document.createElement('p');
      line.className = 'mis-perks';
      line.textContent = same ? `Talk to ${who.name} for another mission` : `Go and see ${who.name}`;
      card.append(line);
      const where = 'npc:' + nxt;
      if (g.placeOf?.(where)) {
        const btn = el('button', 'mis-guide', 'Guide me<span class="guide-key"> (G)</span>');
        btn.type = 'button';
        btn.dataset.guide = where;
        btn.setAttribute('aria-keyshortcuts', 'G');
        card.append(btn);
      }
      page.append(card);
    }
    const fav = g.favourView?.();
    if (fav) {
      const card = el('section', 'mis-npc met');
      card.append(el('h3', '', `<span>Today's tide favour</span><small>${esc(fav.who)}</small>`));
      card.append(el('p', 'mis-perks', esc(fav.line)));
      const stamps = el('div', 'tide-stamps');
      stamps.setAttribute('aria-label', 'Tide calendar');
      const shown = quietShells(fav.days);
      for (const day of shown) {
        const favour = day.marks.includes('favour');
        const visit = day.marks.includes('visit');
        const s = el('span', 'tide-stamp' + (favour ? ' favour' : visit ? ' inked' : ''));
        s.textContent = favour ? '★' : visit ? '●' : '○';
        s.title = favour ? 'a favour kept' : visit ? 'a day you came by' : 'a quiet day';
        stamps.append(s);
      }
      card.append(stamps);
      page.append(card);
    }
    const row = (id, met) => {
      const m = missionById(id);
      if (!m) return null;
      const st = statusOf(state, id);
      const b = badgeFor(st);
      const shown = met || st !== 'locked';
      const wrap = el('div', 'mis-row');
      wrap.dataset.act = 'expand';
      wrap.dataset.id = id;
      wrap.innerHTML = `<span class="mis-badge shape-${b.shape}">${esc(b.text)}</span><b>${shown ? esc(m.title) : 'A quiet tale'}</b><small>${esc(progressLabel(state, id))}</small>`;
      if (st === 'active' || st === 'ready_to_turn_in') {
        const pin = el('button', 'mis-pin', state.pinned === id ? 'Unpin' : 'Pin');
        pin.type = 'button'; pin.dataset.act = 'pin'; pin.dataset.id = id;
        wrap.append(pin);
      }
      const opened = this._misTouched ? this._misOpen : state.pinned;
      const open = opened === id;
      const box = el('div', '');
      box.append(wrap);
      if (open && shown) {
        const steps = stepStatus(state, id, this.game.missionCtx?.() || { count: () => 0, made: this.game.inv?.made });
        const list = el('div', 'mis-steps');
        steps.forEach((s, i) => {
          const cls = s.done ? 'done' : s.current ? 'now' : 'next';
          const icon = s.current ? '▶' : s.done ? '☑' : '☐';
          const where = s.current ? stepWhere(s) : null;
          const guide = where && this.game.placeOf?.(where)
            ? `<button type="button" class="mis-guide" data-guide="${esc(where)}" aria-keyshortcuts="G">Guide me<span class="guide-key"> (G)</span></button>` : '';
          const pin = s.current && s.kind === 'turnin' ? '◆ ' : '';
          list.append(el('div', 'mis-step ' + cls, `<em>${icon}</em><span>${i + 1}. ${pin}${esc(stepText(s))}</span>${guide}`));
        });
        box.append(list);
        if (id === 'waste_glow_alchemy' && st !== 'locked') {
          const fungi = this.game.inv?.count('fungi') || 0;
          const pb = this.game.inv?.count('pb') || 0;
          const extra = el('div', 'mis-ingredients');
          const pollen = document.createElement('p');
          pollen.className = 'mis-ing';
          pollen.textContent = `Blue pollen ${Math.min(1, pb)}/1: brush a blue flower`;
          const fungiLine = document.createElement('p');
          fungiLine.className = 'mis-ing';
          fungiLine.textContent = `Ghost fungi ${Math.min(1, fungi)}/1: rainforest`;
          const alt = document.createElement('p');
          alt.className = 'mis-ing';
          alt.textContent = 'Or make Rainbow dust from all seven pollen colours.';
          extra.append(pollen, fungiLine, alt);
          box.append(extra);
        }
        const entries = rewardEntries(m.reward);
        if (entries.length) {
          const panel = el('div', 'mis-rewards');
          const heading = document.createElement('p');
          heading.className = 'mis-reward-title';
          heading.textContent = st === 'completed' ? 'Received' : st === 'ready_to_turn_in' ? 'Rewards when you hand in' : 'Rewards';
          panel.append(heading);
          for (const en of entries) {
            const line = document.createElement('div');
            line.className = 'mis-reward';
            const mark = document.createElement('i');
            mark.innerHTML = icon(en.icon);
            const label = document.createElement('span');
            label.textContent = en.label;
            line.append(mark, label);
            panel.append(line);
          }
          box.append(panel);
        }
      }
      return box;
    };
    for (const npc of NPCS) {
      const met = state.met.includes(npc.id);
      const card = el('section', 'mis-npc' + (met ? ' met' : ' locked'));
      card.append(el('h3', '', `<span>${met ? esc(npc.name) : 'Unknown octopus'}</span><small>${met ? esc(npc.role) : 'Not met yet'}</small>`));
      for (const id of npcMissionIds(npc.id)) { const r = row(id, met); if (r) card.append(r); }
      page.append(card);
    }
    const cross = el('section', 'mis-npc met');
    cross.append(el('h3', '', '<span>Across the country</span><small>Two longer journeys</small>'));
    for (const id of ['chain_reef_relay', 'finale_octo_council']) { const r = row(id, true); if (r) cross.append(r); }
    page.append(cross);
    const perks = state.perks?.length ? state.perks.map(perkLabel).join(' · ') : 'none yet';
    const trophies = state.trophies?.length ? state.trophies.join(', ') : 'none yet';
    page.append(el('p', 'mis-perks', `Perks: ${esc(perks)}`));
    page.append(el('p', 'mis-perks', `Trophies: ${esc(trophies)}`));
  }

  renderCaseFile(page) {
    const cf = this.game.caseFile || { clues: [], numbers: {}, revealed: false };
    const found = new Set(Array.isArray(cf.clues) ? cf.clues : []);
    const open = !!this.caseFileOpen;
    const section = el('section', 'case-file' + (open ? ' is-open' : '') + (this.game.reduced ? ' case-still' : ''));
    const head = el('button', 'case-head');
    head.type = 'button';
    head.dataset.act = 'case';
    head.dataset.id = 'case';
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    head.setAttribute('aria-controls', 'case-file-body');
    const mark = document.createElement('i');
    mark.className = 'case-ico';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = icon('case_file');
    const title = document.createElement('h3');
    title.textContent = 'Case File';
    const count = document.createElement('span');
    count.textContent = `${found.size} of 6 clues`;
    const chev = document.createElement('i');
    chev.className = 'case-chev';
    chev.setAttribute('aria-hidden', 'true');
    chev.innerHTML = '<svg viewBox="0 0 12 12"><path d="M4.2 2.2 8 6 4.2 9.8" fill="none" stroke="#f2fbff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    head.append(mark, title, count, chev);
    const body = el('div', 'case-body');
    body.id = 'case-file-body';
    body.setAttribute('aria-hidden', open ? 'false' : 'true');
    const inner = el('div', 'case-body-in');
    body.append(inner);
    section.append(head, body);
    if (!found.size) {
      const empty = document.createElement('p');
      empty.className = 'case-empty';
      empty.textContent = 'No clues yet. Finish an elder\'s missions and they may share something curious.';
      inner.append(empty);
    } else {
      const list = el('div', 'case-clues');
      for (const clue of CLUES) {
        if (!found.has(clue.elder)) continue;
        const row = el('article', 'case-clue');
        const shape = document.createElement('i');
        shape.className = 'case-ico';
        shape.innerHTML = icon('case_' + clue.shape);
        const body = el('div', 'case-clue-body');
        const h = document.createElement('h4');
        h.textContent = clue.title;
        const text = document.createElement('p');
        text.textContent = clue.text;
        const from = document.createElement('p');
        from.className = 'case-from';
        from.textContent = 'From ' + (npcById(clue.elder)?.name || 'a friend');
        body.append(h, text, from);
        row.append(shape, body);
        list.append(row);
      }
      inner.append(list);
    }
    const nums = el('div', 'case-nums');
    const label = document.createElement('p');
    label.className = 'case-num-label';
    label.textContent = 'Mystery numbers';
    const slots = el('div', 'case-slots');
    for (const clue of CLUES) {
      const got = found.has(clue.elder);
      const digit = cf.numbers && cf.numbers[clue.elder];
      const slot = el('div', 'case-slot' + (got ? ' found' : ''));
      const shapeName = clue.shapeName.charAt(0).toUpperCase() + clue.shapeName.slice(1);
      const who = npcById(clue.elder)?.name || 'a friend';
      slot.setAttribute('aria-label', got && Number.isInteger(digit) ? `${shapeName}, ${who}: ${digit}` : `${shapeName}, ${who}: not found yet`);
      const shape = document.createElement('i');
      shape.innerHTML = icon('case_' + clue.shape);
      const val = document.createElement('b');
      val.textContent = got && Number.isInteger(digit) ? String(digit) : '?';
      slot.append(shape, val);
      if (cf.revealed && hasAllClues(cf) && got) {
        const name = document.createElement('small');
        name.textContent = shapeName;
        slot.append(name);
      }
      slots.append(slot);
    }
    nums.append(label, slots);
    inner.append(nums);
    if (cf.revealed && hasAllClues(cf)) {
      const code = orderedCode(cf);
      const line = document.createElement('p');
      line.className = 'case-code';
      line.textContent = 'Vesper\'s code: ' + (code ? code.split('').join(' - ') : '');
      const order = document.createElement('p');
      order.className = 'case-order';
      order.textContent = 'Shape order: star, circle, hexagon, triangle, diamond, square.';
      const lock = document.createElement('p');
      lock.className = 'case-order';
      const shut = !!this.game.factoryInterior?.complete;
      lock.textContent = this.game.factoryUnlocked
        ? (shut ? '✓ The factory is shut down.' : '✓ The factory door is unlocked. Step inside through the open doorway.')
        : 'The factory lock has its wheels in a different order. Match each shape on the door to the number marked with that shape here. Press G for the Guide to the factory door.';
      inner.append(line, order, lock);
      if (this.game.factoryUnlocked) this.renderFactoryChecklist(inner);
      if (this.game.factoryInterior?.complete) this.renderRiverFiltration(inner);
      if (this.game.factoryInterior?.complete && this.game.filtration?.wastePackaged) this.renderFinale(inner);
    } else if (found.size) {
      const hint = document.createElement('p');
      hint.className = 'case-order';
      hint.textContent = 'The shapes might show the order. Vesper may know.';
      inner.append(hint);
    }
    page.append(section);
  }

  renderFactoryChecklist(section) {
    const s = this.game.factoryInterior || { valves: [false, false, false], parts: [false, false, false] };
    const done = [...s.valves, ...s.parts];
    const box = el('div', 'case-shut');
    const h = document.createElement('h4');
    h.textContent = 'Factory shutdown';
    box.append(h);
    for (let i = 0; i < CHECKLIST.length; i++) {
      const row = el('div', 'case-row');
      const mark = document.createElement('i');
      mark.innerHTML = icon(CHECKLIST[i].icon);
      const name = document.createElement('span');
      name.textContent = CHECKLIST[i].label;
      const state = document.createElement('b');
      state.textContent = done[i] ? '✓ Done' : 'To do';
      row.append(mark, name, state);
      box.append(row);
    }
    if (done.every(Boolean)) {
      const fin = document.createElement('p');
      fin.className = 'case-order';
      fin.textContent = 'The factory is shut down.';
      box.append(fin);
    }
    section.append(box);
  }

  renderRiverFiltration(section) {
    const f = this.game.filtration || { built: false, progress: 0, wastePackaged: false };
    const box = el('div', 'case-shut case-river');
    const h = document.createElement('h4');
    h.textContent = 'River filtration';
    const built = document.createElement('p');
    built.className = 'case-order';
    built.textContent = f.built ? '✓ Built at the river mouth' : 'Not built yet';
    const pct = Math.round(Math.max(0, Math.min(100, f.progress || 0)));
    const label = document.createElement('p');
    label.className = 'case-order';
    label.textContent = 'Clean-up: ' + pct + '%';
    const bar = document.createElement('div');
    bar.className = 'river-bar';
    bar.setAttribute('role', 'meter');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.setAttribute('aria-valuenow', String(pct));
    bar.setAttribute('aria-label', 'Clean-up ' + pct + ' percent');
    const fill = document.createElement('span');
    fill.className = 'river-fill';
    fill.style.width = pct + '%';
    bar.append(fill);
    const ticks = document.createElement('div');
    ticks.className = 'river-ticks';
    const marks = [
      [25, 'circle'],
      [50, 'triangle'],
      [75, 'square'],
      [100, 'diamond'],
    ];
    for (const [at, shape] of marks) {
      const tick = document.createElement('span');
      const reached = !!f.built && (f.progress || 0) >= at;
      tick.textContent = (reached ? '✓ ' : '') + at + '% ' + shape;
      ticks.append(tick);
    }
    const waste = document.createElement('p');
    waste.className = 'case-order';
    waste.textContent = f.wastePackaged
      ? '✓ Vesper packaged the filtered waste in a sealed canister.'
      : 'Filtered waste: not packaged yet';
    box.append(h, built, label, bar, ticks, waste);
    section.append(box);
  }

  renderFinale(section) {
    const fin = this.game.finale || {};
    const packaged = !!this.game.filtration?.wastePackaged;
    const on = {
      found: packaged,
      disposed: packaged && !!fin.wasteDisposed,
      celebrated: packaged && !!fin.celebrated,
    };
    const box = el('div', 'case-shut case-finale');
    const h = document.createElement('h4');
    h.textContent = 'Lava cavern';
    box.append(h);
    for (const row of FINALE_CHECKS) {
      const line = el('div', 'case-row');
      const mark = document.createElement('i');
      mark.innerHTML = icon(row.icon);
      const name = document.createElement('span');
      name.textContent = (on[row.key] ? '✓ ' : '') + row.label;
      line.append(mark, name);
      box.append(line);
    }
    section.append(box);
  }

  tipFor(node) {
    if (!node || !this.root.contains(node)) { this.hideTip(); return; }
    const t = node.closest('[data-tip]');
    if (!t || !this.root.contains(t)) { this.hideTip(); return; }
    const key = t.dataset.tip, [kind, id] = key.split(':');
    let title = '', note = '';
    if (kind === 'item') { const L = loreOf(id); if (!L) { this.hideTip(); return; } title = L.name; note = L.note; }
    else if (kind === 'badge') {
      const b = BADGES.find((q) => q.id === id);
      if (!b || !this.game.levels?.badges.has(id)) { this.hideTip(); return; }
      title = b.title; note = b.note;
    } else if (kind === 'entry') {
      const e = ENTRIES.find((q) => q.id === id);
      if (!e || !this.game.journal?.has(id)) { this.hideTip(); return; }
      title = e.title; note = e.aside ? e.note + ' ' + e.aside : e.note;
    } else { this.hideTip(); return; }
    this._tipId = key;
    this.tip.innerHTML = `<strong>${esc(title)}</strong>` + (note ? `<small>${esc(note)}</small>` : '');
    this.tip.hidden = false;
    this.placeTip(t);
  }
  placeTip(anchor) {
    const r = anchor.getBoundingClientRect(), tip = this.tip, pad = 10;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = r.left + r.width / 2 - tw / 2, y = r.top - th - 8;
    if (y < pad) y = r.bottom + 8;
    x = Math.max(pad, Math.min(x, innerWidth - tw - pad));
    y = Math.max(pad, Math.min(y, innerHeight - th - pad));
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }
  hideTip() { if (this.tip.hidden) return; this.tip.hidden = true; this.tip.innerHTML = ''; this._tipId = null; }

  buttons() { return [...this.root.querySelectorAll('button[data-act], button.badge.got, button.j-ent.got, button.sat-tab')]; }
  focusFirst() {
    const prefer = this.tab === 'bag' ? this.bagPage.querySelector('button[data-act]') : this.root.querySelector('.sat-page:not([hidden]) button, .sat-tab.on');
    const b = prefer || this.buttons()[0];
    if (b) b.focus({ preventScroll: true });
  }
  nav(dx, dy) {
    const all = this.buttons().filter((b) => !b.hidden && b.offsetParent);
    if (!all.length) return;
    const cur = this.root.querySelector(':focus');
    if (!cur || !all.includes(cur)) { all[0].focus(); this.tipFor(all[0]); return; }
    const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
    let best = null, bs = 1e9;
    for (const b of all) {
      if (b === cur) continue;
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2 - cx, y = r.top + r.height / 2 - cy;
      const along = x * dx + y * dy, across = Math.abs(dx ? y : x);
      if (along < 6) continue;
      const s = along + across * 2.2;
      if (s < bs) { bs = s; best = b; }
    }
    if (best) { best.focus({ preventScroll: true }); this.tipFor(best); }
  }
  activate() {
    const b = this.root.querySelector(':focus');
    if (!b) return;
    if (b.dataset.act === 'tab') this.setTab(b.dataset.id);
    else if (b.dataset.ent) this.openEntry(b.dataset.ent);
    else if (b.dataset.act) this.act(b);
  }
  act(b) {
    const g = this.game;
    if (b.dataset.act === 'close') { g.closeSatchel(); return; }
    if (b.dataset.act === 'tab') { this.setTab(b.dataset.id); return; }
    if (b.dataset.act === 'craft') {
      if (g.inv.craft(b.dataset.id)) { g.audio.craft?.(); g.audio.plop?.(); g.afterCraft?.(RECIPES.find((r) => r.id === b.dataset.id)); this.render(); this.pop(b.dataset.id); }
      else this.shake(b);
    } else if (b.dataset.act === 'use') {
      const id = b.dataset.id;
      if (!USABLE.has(id) || g.inv.count(id) < 1) { this.shake(b); return; }
      const closes = id === 'den';
      if (g.abilities.use(id)) { if (closes) g.closeSatchel(); else this.render(); }
      else this.shake(b);
    } else if (b.dataset.act === 'charm') {
      if (equipCharm(g.stalls, b.dataset.id)) this.render();
    } else if (b.dataset.act === 'pin') {
      const id = b.dataset.id;
      if (!g.missions) return;
      const pinning = g.missions.pinned !== id;
      g.missions.pinned = pinning ? id : null;
      if (pinning) { g.missions.nextNpc = null; g.missions.nextFrom = null; }
      this._misTouched = true;
      this._misOpen = g.missions.pinned;
      this.render();
    } else if (b.dataset.act === 'clearmap') {
      g.clearWaypoint?.('manual');
      this.renderMap();
    } else if (b.dataset.act === 'case') {
      this.caseFileOpen = !this.caseFileOpen;
      this.render();
    }
  }
  pop(id) { const b = this.root.querySelector(`button[data-act="craft"][data-id="${id}"] .res`); if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); } }
  shake(b) { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); }

  // ---- drag an ingredient onto a recipe (mouse); click-to-craft still works
  dragStart(e) {
    if (this.tab !== 'bag' || e.button) return;
    const slot = e.target.closest('button.slot[data-id], button.keep[data-id]');
    if (!slot) return;
    if (slot.classList.contains('keep')) {
      if (slot.dataset.kind === 'charm') return;
      this._drag = { id: slot.dataset.id, x: e.clientX, y: e.clientY, from: slot, ready: false };
      return;
    }
    if (slot.classList.contains('none') || this.game.inv.count(slot.dataset.id) < 1) return;
    this._drag = { id: slot.dataset.id, x: e.clientX, y: e.clientY, from: slot, ready: false };
  }
  dragMove(e) {
    if (!this._drag) return;
    const d = this._drag;
    if (!d.ready && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    if (!d.ready) {
      d.ready = true;
      this.ghost.hidden = false; this.ghost.innerHTML = `<i>${icon(d.id)}</i>`;
      this.root.setPointerCapture?.(e.pointerId);
    }
    this.ghost.style.left = e.clientX + 'px'; this.ghost.style.top = e.clientY + 'px';
    const rec = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('button.rec');
    for (const r of this.recs.querySelectorAll('.rec')) r.classList.toggle('drop', r === rec && !!RECIPES.find((q) => q.id === r.dataset.id && q.in[d.id]));
  }
  dragEnd(e) {
    if (!this._drag) return;
    const d = this._drag;
    const hit = d.ready ? document.elementFromPoint(e.clientX, e.clientY) : null;
    const rec = hit?.closest?.('button.rec');
    const outside = !!(d.ready && hit && !this.panel.contains(hit));
    this.dragCancel();
    if (rec && RECIPES.find((q) => q.id === rec.dataset.id && q.in[d.id]) && this.game.inv.craft(rec.dataset.id)) {
      this.game.audio.craft?.(); this.game.audio.plop?.();
      this.game.afterCraft?.(RECIPES.find((r) => r.id === rec.dataset.id));
      this.render(); this.pop(rec.dataset.id);
      return;
    }
    if (outside && this.game.decor?.beginCarry(d.id)) { this.game.audio.plop?.(); this.render(); }
  }
  dragCancel() {
    if (!this._drag) return;
    this._drag = null; this.ghost.hidden = true; this.ghost.innerHTML = '';
    for (const r of this.recs.querySelectorAll('.rec.drop')) r.classList.remove('drop');
  }

  /** lightweight menu motion while the game is paused */
  tick(dt) {
    if (!this.isOpen) return;
    this._t += dt;
    const px = this._parallax.x + Math.sin(this._t * 0.25) * 2;
    const py = this._parallax.y + Math.cos(this._t * 0.2) * 1.5;
    this.den.style.transform = `translate(${px}px, ${py}px)`;
  }
}
