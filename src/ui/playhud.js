// In-play tracker, vitals and quick slots. Shadow DOM so the page text stays
// empty for the checks that refuse a written HUD, while the player still sees it.
import { loreOf } from '../systems/items.js';
import { missionById, progressLabel, stepStatus, visibleSteps, stepText, stepWhere, trackedId, activeNext, npcById } from '../systems/missions.js';
import { cooldownOf } from '../systems/powers.js';
import { icon } from './icons.js';

const ABILITIES = [
  { id: 'camo', name: 'Camo', kind: 'ability' },
  { id: 'ink', name: 'Ink', kind: 'ability' },
  { id: 'bite', name: 'Bite', kind: 'ability' },
  { id: 'squeeze', name: 'Squeeze', kind: 'ability' },
];

const USABLE = ['feast', 'meal', 'tonic', 'wrap', 'mussel', 'moss', 'inksac', 'gland', 'shield', 'hideaway', 'mimic', 'bait'];

export function quickSlots(game) {
  const have = [];
  for (const id of USABLE) {
    if ((game.inv?.count(id) || 0) > 0) have.push({ id, name: loreOf(id)?.name || id, kind: 'item' });
    if (have.length >= 4) break;
  }
  const slots = have.slice();
  for (const a of ABILITIES) {
    if (slots.length >= 4) break;
    slots.push(a);
  }
  return slots.slice(0, 4);
}

export class PlayHud {
  constructor(host, game) {
    this.game = game;
    this.host = host;
    this.toasts = [];
    this.showing = null;
    this.pops = [];
    const root = host.attachShadow({ mode: 'open' });
    this.root = root;
    root.innerHTML = `<style>
      :host { position: fixed; inset: 0; pointer-events: none; z-index: 4; color: #f2fbff; font-family: "Segoe UI", system-ui, sans-serif; }
      .tracker, .vitals, .quick, .legend, .toast, .pop, .gather {
        background: linear-gradient(180deg, rgba(14,60,70,0.94), rgba(9,38,48,0.94));
        border: 1px solid rgba(242,251,255,0.38);
        color: #f2fbff;
        box-shadow: 0 6px 18px rgba(0,0,0,0.28);
      }
      .tracker { position: absolute; top: 12px; left: 12px; width: min(280px, 42vw); max-height: 186px; overflow: hidden; border-radius: 14px; padding: 8px 10px 9px; }
      .kicker { display: flex; align-items: center; gap: 6px; font: 700 10px/1 system-ui, sans-serif; letter-spacing: 0.06em; text-transform: uppercase; opacity: 0.9; }
      .diamond, .shell, .ring, .drop, .bolt { display: inline-block; flex: none; }
      .diamond { width: 9px; height: 9px; background: #f2c14e; border: 1.5px solid #1a1208; transform: rotate(45deg); }
      .main { margin: 4px 0 0; font: 700 14px/1.25 system-ui, sans-serif; }
      .sub, .tide { margin: 3px 0 0; font: 600 12px/1.3 system-ui, sans-serif; opacity: 0.95; }
      .steps { display: grid; gap: 2px; margin-top: 4px; }
      .step { display: flex; align-items: center; gap: 4px; min-width: 0; font: 600 11px/1.25 system-ui, sans-serif; }
      .step em { font-style: normal; flex: none; width: 1.1em; text-align: center; }
      .step span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .step.done { opacity: 0.9; }
      .step.next { opacity: 0.55; }
      .step.now { font-weight: 800; }
      .step.pulse { animation: stepulse 0.3s ease; }
      .guide { pointer-events: auto; margin-left: auto; flex: none; border: 1px solid rgba(242,251,255,0.5); background: rgba(9,38,48,0.55); color: #f2fbff; border-radius: 8px; font: 700 10px/1 system-ui, sans-serif; padding: 3px 5px; cursor: pointer; white-space: nowrap; }
      :host(.mobile) .guide-key { display: none; }
      @media (max-width: 720px), (pointer: coarse) and (not (any-pointer: fine)) { .guide-key { display: none; } }
      @media (max-height: 500px) { :host(.mobile) .guide-key { display: none; } }
      .way { position: absolute; width: 64px; display: grid; justify-items: center; gap: 1px; pointer-events: none; transform: translate(-50%, -50%); filter: drop-shadow(0 1px 1px #1a1208); }
      .way[hidden] { display: none !important; }
      .way i { width: 0; height: 0; border-top: 7px solid transparent; border-bottom: 7px solid transparent; border-left: 13px solid #f2fbff; }
      .way b { font: 800 11px/1 system-ui, sans-serif; color: #f2fbff; text-shadow: 0 0 2px #1a1208, 0 1px 0 #1a1208; }
      @keyframes stepulse { 0% { transform: scale(1); } 45% { transform: scale(1.08); } 100% { transform: scale(1); } }
      @media (prefers-reduced-motion: reduce) { .step.pulse { animation: none; } }
      .vitals { position: absolute; left: 12px; bottom: 14px; width: 168px; border-radius: 14px; padding: 7px 8px 8px; display: grid; gap: 5px; }
      .lv { display: flex; align-items: center; gap: 6px; font: 700 12px/1 system-ui, sans-serif; }
      .hex { width: 22px; height: 22px; display: grid; place-items: center; background: #f2c14e; color: #1a1208; font: 800 11px/1 system-ui, sans-serif; clip-path: polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%); }
      .bar { display: grid; grid-template-columns: 14px 1fr; gap: 5px; align-items: center; }
      .pearls { display: flex; align-items: center; gap: 6px; font: 700 12px/1 system-ui, sans-serif; }
      .pearl { width: 12px; height: 12px; border-radius: 50%; flex: none; border: 1.5px solid #083044; background: radial-gradient(circle at 35% 32%, #f7fffe 0 2px, #d7fff6 3px, #7fd8c8 72%, #145e68 100%); }
      .bar b { font: 700 10px/1 system-ui, sans-serif; letter-spacing: 0.03em; }
      .track { height: 8px; border-radius: 99px; background: rgba(242,251,255,0.16); border: 1px solid rgba(242,251,255,0.45); overflow: hidden; }
      .track i { display: block; height: 100%; width: 0%; background: #7fd8ff; }
      .track.stam { border-radius: 2px; }
      .track.stam i { background: repeating-linear-gradient(90deg, #f2c14e 0 6px, #e08a3c 6px 8px); }
      .drop { width: 10px; height: 13px; background: #7fd8ff; border: 1.5px solid #083044; border-radius: 0 8px 8px 8px; transform: rotate(45deg); }
      .bolt { width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 11px solid #f2c14e; filter: drop-shadow(0 0 0 #1a1208); }
      .quick { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); display: flex; gap: 6px; padding: 6px; border-radius: 16px; pointer-events: auto; }
      .quick button { pointer-events: auto; width: 58px; min-height: 48px; border-radius: 12px; border: 1px solid rgba(242,251,255,0.45); background: rgba(6,24,32,0.55); color: #f2fbff; cursor: pointer; display: grid; place-items: center; gap: 1px; padding: 3px 2px 4px; }
      .quick button.on { outline: 2px solid #f2c14e; }
      .quick kbd { font: 800 11px/1 system-ui, sans-serif; }
      .quick small { font: 700 10px/1.1 system-ui, sans-serif; max-width: 54px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .legend { position: absolute; right: 210px; bottom: 104px; border-radius: 12px; padding: 6px 8px; display: grid; gap: 3px; font: 700 11px/1.2 system-ui, sans-serif; }
      .legend[hidden] { display: none !important; }
      .legend span { display: flex; align-items: center; gap: 6px; }
      .shell { width: 11px; height: 9px; border: 1.5px solid #f2fbff; border-radius: 8px 8px 6px 6px; background: transparent; box-shadow: inset 0 -3px 0 #f3dcc9; }
      .ring { width: 11px; height: 11px; border: 2px solid #f2fbff; border-radius: 50%; box-shadow: inset 0 0 0 2px #3d8fe0; }
      .toasts { position: absolute; top: 48px; left: 50%; transform: translateX(-50%); display: grid; justify-items: center; }
      .toast { margin-top: 6px; border-radius: 12px; padding: 7px 12px; font: 700 13px/1.3 system-ui, sans-serif; display: flex; align-items: center; gap: 8px; }
      .toast.reward-card { pointer-events: auto; width: min(360px, calc(100vw - 24px)); flex-direction: column; align-items: stretch; gap: 6px; padding: 10px 12px; border: 1.5px solid #f2fbff; background: linear-gradient(180deg, #0e3c46, #092630); color: #f2fbff; border-radius: 14px; position: relative; overflow: hidden; }
      .toast.reward-card.pop-in { animation: rewardPop 0.25s ease; }
      @keyframes rewardPop { from { transform: scale(0.9); } to { transform: scale(1); } }
      .reward-card h4 { margin: 0; font: 700 15px/1.25 system-ui, sans-serif; }
      .reward-card .subline, .reward-card .desc { margin: 0; font: 600 12px/1.35 system-ui, sans-serif; }
      .reward-card .row { display: flex; align-items: center; gap: 6px; font: 700 13px/1.25 system-ui, sans-serif; }
      .reward-card i.ico { width: 18px; height: 18px; flex: none; display: block; }
      .reward-card svg { width: 100%; height: 100%; display: block; }
      .sparkle { position: absolute; width: 7px; height: 7px; border: 1.5px solid #f2fbff; pointer-events: none; opacity: 0; }
      .sparkle.diamond { transform: rotate(45deg); }
      .sparkle.dot { border-radius: 50%; }
      .sparkle.on { animation: sparkle 0.7s ease forwards; }
      @keyframes sparkle { 0% { opacity: 0; } 35% { opacity: 1; } 100% { opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .toast.reward-card.pop-in, .sparkle.on { animation: none; } }
      .pops { position: absolute; left: 50%; bottom: 22%; transform: translateX(-50%); display: grid; justify-items: center; gap: 4px; }
      .pop { border-radius: 999px; padding: 4px 10px; font: 800 13px/1 system-ui, sans-serif; animation: rise 1.1s ease forwards; }
      .spark { position: absolute; left: 50%; bottom: 28%; width: 18px; height: 18px; margin-left: -9px; border: 2px solid #f2fbff; border-radius: 50%; box-shadow: 0 0 0 4px rgba(127,216,255,0.35); opacity: 0; }
      .spark.on { animation: popring 0.55s ease forwards; }
      @keyframes rise { from { transform: translateY(8px); opacity: 0; } to { transform: translateY(-18px); opacity: 1; } }
      @keyframes popring { 0% { transform: scale(0.3); opacity: 1; } 100% { transform: scale(2.4); opacity: 0; } }
      .gather { position: absolute; left: 50%; bottom: 24%; transform: translateX(-50%); border-radius: 999px; padding: 5px 10px; font: 700 12px/1 system-ui, sans-serif; }
      .gather[hidden], .tracker[hidden], .vitals[hidden], .quick[hidden], .powers[hidden], .range-score[hidden] { display: none !important; }
      .powers { position: absolute; top: 204px; left: 12px; display: flex; gap: 6px; }
      .pow { width: 46px; display: grid; justify-items: center; gap: 2px; padding: 4px 2px 3px; border-radius: 12px; background: linear-gradient(180deg, rgba(14,60,70,0.94), rgba(9,38,48,0.94)); border: 1px solid rgba(242,251,255,0.38); }
      .pow[hidden] { display: none !important; }
      .cd { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(#7fd8ff calc(var(--p, 0) * 1turn), rgba(242,251,255,0.18) 0); box-shadow: inset 0 0 0 2px rgba(9,38,48,0.65); }
      .cd b { font: 800 11px/1 system-ui, sans-serif; color: #f2fbff; }
      .pow small { font: 700 9px/1 system-ui, sans-serif; }
      .ico { width: 12px; height: 12px; display: block; }
      .ico.ink { border-radius: 50%; background: #14121f; border: 1.5px solid #f2fbff; }
      .ico.bubble { border-radius: 50%; border: 1.5px solid #f2fbff; background: radial-gradient(circle at 35% 30%, #f2fbff 0 1.5px, #7fd8ff 2px, #1a6d78 70%); }
      .ico.burst { width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-bottom: 11px solid #f2c14e; filter: drop-shadow(0 0 0 #f2fbff); }
      .range-score { position: absolute; top: 12px; right: 140px; display: flex; align-items: center; gap: 8px; padding: 6px 10px; border-radius: 14px; background: linear-gradient(180deg, rgba(14,60,70,0.94), rgba(9,38,48,0.94)); border: 1px solid rgba(242,251,255,0.38); }
      .range-score div { display: grid; gap: 1px; }
      .range-score b { font: 700 9px/1 system-ui, sans-serif; letter-spacing: 0.04em; text-transform: uppercase; opacity: 0.85; }
      .range-score span { font: 800 13px/1 system-ui, sans-serif; }
      .buoy { width: 12px; height: 12px; border-radius: 50%; background: #e24b4b; border: 2px solid #f2fbff; box-shadow: 0 7px 0 -3px #5c4636; display: inline-block; flex: none; }
      .fold { display: none; margin-left: auto; font-size: 11px; opacity: 0.85; }
      :host(.mobile) .tracker, :host(.mobile) .vitals, :host(.mobile) .quick { background: linear-gradient(180deg, rgba(14,60,70,0.80), rgba(9,38,48,0.80)); }
      :host(.mobile) .legend { display: none !important; }
      :host(.mobile) .tracker { pointer-events: auto; cursor: pointer; }
      :host(.mobile) .fold { display: inline; }
      :host(.mobile) .tracker.collapsed .sub, :host(.mobile) .tracker.collapsed .steps, :host(.mobile) .tracker.collapsed .tide { display: none !important; }
      @media (max-width: 720px) {
        .tracker { top: 62px; left: 8px; width: min(176px, 48vw); max-height: 108px; padding: 5px 7px; border-radius: 10px; pointer-events: auto; cursor: pointer; }
        .fold { display: inline; }
        .tracker.collapsed .sub, .tracker.collapsed .steps, .tracker.collapsed .tide { display: none !important; }
        .tracker .sub, .tracker .tide { display: none; }
        .main { font-size: 11.5px; margin-top: 2px; }
        .steps { margin-top: 3px; gap: 2px; }
        .step { font-size: 11px; line-height: 1.2; }
        .vitals { left: 8px; bottom: 168px; width: 122px; padding: 4px 6px; gap: 2px; border-radius: 10px; }
        .lv { font-size: 11px; gap: 4px; }
        .hex { width: 18px; height: 18px; font-size: 10px; }
        .bar span { font-size: 10.5px; }
        .track { height: 6px; }
        .pearls { font-size: 11px; gap: 4px; }
        .quick { left: 8px; right: auto; bottom: 114px; transform: none; gap: 3px; padding: 3px; border-radius: 10px; }
        .quick button { width: 44px; min-height: 44px; border-radius: 9px; padding: 2px; }
        .quick kbd { font-size: 10px; }
        .quick small { font-size: 9.5px; max-width: 40px; }
        .legend { display: none !important; }
        .toasts { top: 176px; width: min(220px, 80vw); }
        :host(.reward-on) .toasts { top: max(72px, env(safe-area-inset-top)); width: min(360px, calc(100vw - 24px)); }
        .range-score { top: 154px; left: auto; right: 8px; }
        .powers { top: 176px; left: 8px; }
      }
      @media (max-height: 500px) {
        :host(.mobile) .tracker { top: 8px; left: 8px; width: min(206px, 28vw); max-height: 96px; padding: 5px 7px; border-radius: 10px; }
        :host(.mobile) .tracker .sub, :host(.mobile) .tracker .tide { display: none; }
        :host(.mobile) .main { font-size: 11.5px; margin-top: 2px; }
        :host(.mobile) .step { font-size: 11px; line-height: 1.2; }
        :host(.mobile) .vitals { left: 8px; bottom: 102px; width: 122px; padding: 4px 6px; gap: 2px; border-radius: 10px; }
        :host(.mobile) .lv { font-size: 11px; gap: 4px; }
        :host(.mobile) .hex { width: 18px; height: 18px; font-size: 10px; }
        :host(.mobile) .bar span { font-size: 10.5px; }
        :host(.mobile) .track { height: 6px; }
        :host(.mobile) .pearls { font-size: 11px; gap: 4px; }
        :host(.mobile) .quick { left: 50%; right: auto; bottom: 8px; transform: translateX(-50%); gap: 3px; padding: 3px; border-radius: 10px; }
        :host(.mobile) .quick button { width: 44px; min-height: 44px; border-radius: 9px; padding: 2px; }
        :host(.mobile) .quick kbd { font-size: 10px; }
        :host(.mobile) .quick small { font-size: 9.5px; max-width: 40px; }
        :host(.mobile) .toasts { top: 40px; width: min(260px, 42vw); }
        :host(.reward-on) .toasts { top: max(8px, env(safe-area-inset-top)); width: min(320px, 46vw); }
        :host(.mobile) .powers { top: 110px; left: 8px; }
      }
    </style>
    <div class="tracker">
      <div class="kicker"><i class="diamond"></i><span class="kick">Main</span><span class="fold" aria-hidden="true">▾</span></div>
      <p class="main"></p>
      <p class="sub"></p>
      <div class="steps"></div>
      <p class="tide"></p>
    </div>
    <div class="vitals">
      <div class="lv"><i class="hex">1</i><span>Level</span></div>
      <div class="bar"><i class="drop"></i><div><b>Moisture</b><div class="track moist"><i></i></div></div></div>
      <div class="bar"><i class="bolt"></i><div><b>Stamina</b><div class="track stam"><i></i></div></div></div>
      <div class="pearls"><i class="pearl"></i><b class="pearl-n">0</b><span>Pearls</span></div>
    </div>
    <div class="quick"></div>
    <div class="powers" hidden>
      <div class="pow" data-id="inkCannon" hidden><span class="cd" style="--p:0"><i class="ico ink"></i></span><b>J</b><small>Ink</small></div>
      <div class="pow" data-id="bubbleCannon" hidden><span class="cd" style="--p:0"><i class="ico bubble"></i></span><b>K</b><small>Bubble</small></div>
      <div class="pow" data-id="superBurst" hidden><span class="cd" style="--p:0"><i class="ico burst"></i></span><b>L</b><small>Burst</small></div>
    </div>
    <div class="range-score" hidden>
      <i class="buoy" aria-hidden="true"></i>
      <div><b>Score</b><span class="sc">0</span></div>
      <div><b>Best</b><span class="be">0</span></div>
      <div><b>Time</b><span class="tm">—</span></div>
    </div>
    <div class="legend">
      <span><i class="diamond"></i>Coralhaven</span>
      <span><i class="shell"></i>Home</span>
      <span><i class="ring"></i>Nana Pearl</span>
    </div>
    <div class="toasts" role="status" aria-live="polite"></div>
    <div class="pops"></div>
    <div class="spark"></div>
    <div class="way" hidden><i></i><b></b></div>
    <div class="gather" hidden></div>`;
    this.el = {
      tracker: root.querySelector('.tracker'),
      main: root.querySelector('.main'),
      sub: root.querySelector('.sub'),
      tide: root.querySelector('.tide'),
      steps: root.querySelector('.steps'),
      way: root.querySelector('.way'),
      kick: root.querySelector('.kick'),
      hex: root.querySelector('.hex'),
      moist: root.querySelector('.moist i'),
      stam: root.querySelector('.stam i'),
      pearls: root.querySelector('.pearl-n'),
      quick: root.querySelector('.quick'),
      legend: root.querySelector('.legend'),
      toasts: root.querySelector('.toasts'),
      pops: root.querySelector('.pops'),
      spark: root.querySelector('.spark'),
      gather: root.querySelector('.gather'),
      vitals: root.querySelector('.vitals'),
      powers: root.querySelector('.powers'),
      range: root.querySelector('.range-score'),
    };
    this.el.quick.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      this.game.useQuick?.(+b.dataset.i);
    });
    root.addEventListener('click', (e) => {
      const g = e.target.closest('[data-guide]');
      if (g) { this.game.guideTo?.(g.dataset.guide); return; }
      if (e.target.closest('.tracker') && (this.host.classList.contains('mobile') || window.innerWidth <= 720)) {
        const col = this.el.tracker.classList.toggle('collapsed');
        const f = this.el.tracker.querySelector('.fold');
        if (f) f.textContent = col ? '▸' : '▾';
      }
    });
  }

  hidden() {
    const g = this.game;
    return !g || g.state !== 'playing' || g.paused || g.satchelOpen || g.photo?.on || g.hud?.el?.start?.hidden === false || !!g.seaBeat?.active;
  }

  toast(text, kind = 'note', quiet = false) {
    if (!text) return;
    this.toasts.push({ text: String(text), kind, reward: false });
    this._trimOrdinary();
    if (!quiet && !this.game?.reduced) this.game?.audio?.ding?.();
  }

  /** Celebratory card. Rewards queue ahead of ordinary notices and are never discarded. */
  rewardToast({ heading, subtitle, entries, description, icon: glyph } = {}) {
    const card = {
      reward: true,
      heading: heading || '',
      subtitle: subtitle || '',
      description: description || '',
      entries: Array.isArray(entries) ? entries : [],
      icon: glyph || 'trophy',
    };
    if (this.showing && !this.showing.reward) {
      const back = { text: this.showing.text, kind: this.showing.kind, reward: false };
      const at = this.toasts.findIndex((t) => !t.reward);
      if (at < 0) this.toasts.push(back);
      else this.toasts.splice(at, 0, back);
      this._trimOrdinary();
      this._showReward(card);
      return;
    }
    const at = this.toasts.findIndex((t) => !t.reward);
    if (at < 0) this.toasts.push(card);
    else this.toasts.splice(at, 0, card);
    this._trimOrdinary();
  }

  _trimOrdinary() {
    while (this.toasts.length > 8) {
      const i = this.toasts.findIndex((t) => !t.reward);
      if (i < 0) break;
      this.toasts.splice(i, 1);
    }
  }

  _endShowing() {
    this.showing = null;
    if (this.el?.toasts) this.el.toasts.textContent = '';
    if (this.host) {
      this.host.style.zIndex = '';
      this.host.classList.remove('reward-on');
    }
  }

  _showQueued(t) {
    if (t.reward) this._showReward(t);
    else this._showOrdinary(t);
  }

  _showOrdinary(t) {
    this.showing = { t: 2.4, reward: false, text: t.text, kind: t.kind };
    if (this.host) {
      this.host.style.zIndex = '';
      this.host.classList.remove('reward-on');
    }
    const mark = t.kind === 'place' ? 'diamond' : t.kind === 'trophy' ? 'shell' : 'ring';
    this.el.toasts.innerHTML = `<div class="toast" data-kind="${t.kind}"><i class="${mark}"></i><span></span></div>`;
    const span = this.el.toasts.querySelector('span');
    if (span) span.textContent = t.text;
  }

  _showReward(card) {
    this.showing = { t: 4.5, reward: true, text: card.heading, kind: 'reward' };
    const box = this.el.toasts;
    box.textContent = '';
    const el = document.createElement('div');
    el.className = 'toast reward-card';
    const head = document.createElement('div');
    head.className = 'row';
    const mark = document.createElement('i');
    mark.className = 'ico';
    mark.innerHTML = icon(card.icon || 'trophy');
    const h = document.createElement('h4');
    h.textContent = card.heading || '';
    head.append(mark, h);
    el.append(head);
    if (card.subtitle) {
      const sub = document.createElement('p');
      sub.className = 'subline';
      sub.textContent = card.subtitle;
      el.append(sub);
    }
    if (card.description) {
      const desc = document.createElement('p');
      desc.className = 'desc';
      desc.textContent = card.description;
      el.append(desc);
    }
    for (const entry of card.entries || []) {
      const row = document.createElement('div');
      row.className = 'row';
      const i = document.createElement('i');
      i.className = 'ico';
      i.innerHTML = icon(entry.icon || 'trophy');
      const s = document.createElement('span');
      s.textContent = entry.label || '';
      row.append(i, s);
      el.append(row);
    }
    const reduced = !!this.game?.reduced;
    if (!reduced) {
      el.classList.add('pop-in');
      const spots = [[8, 10, 'diamond'], [82, 8, 'dot'], [48, 4, 'diamond'], [16, 78, 'dot'], [70, 72, 'diamond'], [90, 40, 'dot'], [34, 86, 'diamond']];
      for (const [x, y, shape] of spots) {
        const sp = document.createElement('i');
        sp.className = 'sparkle on ' + shape;
        sp.style.left = x + '%';
        sp.style.top = y + '%';
        el.append(sp);
      }
    }
    const halt = (e) => { e.preventDefault(); e.stopPropagation(); this._endShowing(); };
    el.addEventListener('pointerdown', halt);
    el.addEventListener('click', halt);
    el.addEventListener('touchstart', halt, { passive: false });
    box.append(el);
    if (this.host) {
      this.host.style.zIndex = '7';
      this.host.classList.add('reward-on');
    }
    this.game?.audio?.milestone?.();
  }

  pulseSteps(keys) {
    this._pulse = new Set(keys || []);
    this._pulseAt = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    this._stepSig = '';
  }

  pop(text) {
    if (!text) return;
    this.pops.push({ text: String(text), t: 1.15 });
    const s = this.el.spark;
    if (s) { s.classList.remove('on'); void s.offsetWidth; s.classList.add('on'); }
  }

  update(dt = 0) {
    const hide = this.hidden();
    this.host.hidden = hide;
    if (hide) return;
    const isMob = document.body.classList.contains('is-mobile');
    this.host.classList.toggle('mobile', isMob);
    const g = this.game;
    const o = g.octopus;
    const goal = g.objectiveView?.() || { main: 'Swim to Nana Pearl in Coralhaven', tide: '' };
    this.el.kick.textContent = goal.kicker || 'Main';
    this.el.main.textContent = goal.main || '';
    this.el.sub.textContent = goal.sub || '';
    this.el.sub.hidden = !goal.sub;
    this.paintSteps(goal);
    this.el.tide.textContent = goal.tide || '';
    const lv = g.levels?.level || 1;
    this.el.hex.textContent = String(lv);
    const moist = Math.max(0, Math.min(1, (o?.health || 0) / 100));
    const stam = Math.max(0, Math.min(1, (o?.stamina ?? 100) / (o?.staminaMax || 100)));
    this.el.moist.style.width = (moist * 100).toFixed(1) + '%';
    this.el.stam.style.width = (stam * 100).toFixed(1) + '%';
    if (this.el.pearls) this.el.pearls.textContent = String(g.pearls | 0);
    const slots = quickSlots(g);
    const html = slots.map((s, i) => `<button type="button" data-i="${i}" data-id="${s.id}"><kbd>${i + 1}</kbd><small>${s.name}</small></button>`).join('');
    if (this._q !== html) { this._q = html; this.el.quick.innerHTML = html; }
    const mapOn = !!g.minimapOn && !g.minimap?.hidden?.();
    this.el.legend.hidden = !mapOn;
    this.paintWay();
    const near = g.gatherPrompt?.();
    this.el.gather.hidden = !near;
    if (near) this.el.gather.textContent = near;
    this.syncPowers();
    this.syncRange();
    if (this.showing) {
      this.showing.t -= dt;
      if (this.showing.t <= 0) this._endShowing();
    } else if (this.toasts.length) {
      this._showQueued(this.toasts.shift());
    }
    this.pops = this.pops.filter((p) => (p.t -= dt) > 0);
    this.el.pops.innerHTML = this.pops.map((p) => `<div class="pop">${p.text}</div>`).join('');
  }

  paintSteps(goal) {
    const box = this.el.steps;
    if (!box) return;
    const allRows = goal.steps || [];
    const compact = this.host.classList.contains('mobile') || window.innerWidth <= 720 || window.innerHeight <= 500;
    const curIdx = allRows.findIndex((r) => r.current);
    const rows = !compact || allRows.length <= 2 ? allRows
      : curIdx >= 0 ? allRows.slice(curIdx, curIdx + 2)
      : allRows.slice(-2);
    if (!rows.length) { box.innerHTML = ''; box.hidden = true; this._stepSig = ''; return; }
    box.hidden = false;
    const sig = (goal.missionId || '') + rows.map((r) => r.id + (r.done ? 'd' : '') + (r.current ? 'c' : '') + (r.where || '') + r.count).join('|');
    const pulse = this._pulse;
    const fresh = pulse && (typeof performance !== 'undefined' ? performance.now() : Date.now()) - (this._pulseAt || 0) < 320;
    if (sig === this._stepSig) return;
    this._stepSig = sig;
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&', '<': '<', '>': '>', '"': '"', "'": '&#39;' }[c]));
    const g = this.game;
    box.innerHTML = rows.map((r) => {
      const cls = r.done ? 'done' : r.current ? 'now' : 'next';
      const icon = r.current ? '▶' : r.done ? '☑' : '☐';
      const key = (goal.missionId || '') + ':' + r.id;
      const pop = fresh && pulse.has(key) && !g?.reduced ? ' pulse' : '';
      const where = r.current ? stepWhere(r) : null;
      const guide = where && g?.placeOf?.(where) ? `<button type="button" class="guide" data-guide="${esc(where)}" aria-keyshortcuts="G">Guide me<span class="guide-key"> (G)</span></button>` : '';
      const pin = r.current && r.kind === 'turnin' ? '<i class="diamond"></i>' : '';
      return `<div class="step ${cls}${pop}"><em>${icon}</em>${pin}<span>${esc(stepText(r))}</span>${guide}</div>`;
    }).join('');
  }

  paintWay() {
    const el = this.el.way;
    const w = this.game?._wayScreen;
    if (!el) return;
    if (!w || !w.off) { el.hidden = true; return; }
    el.hidden = false;
    el.style.left = w.x + 'px';
    el.style.top = w.y + 'px';
    const mark = el.querySelector('i');
    if (mark) mark.style.transform = `rotate(${w.ang}rad)`;
    const label = el.querySelector('b');
    if (label) label.textContent = Math.round(w.dist) + ' m';
  }

  syncPowers() {
    const g = this.game;
    const own = g?.powers || {};
    const cool = g?.powerCool || {};
    const box = this.el.powers;
    if (!box) return;
    let any = false;
    for (const node of box.querySelectorAll('.pow')) {
      const id = node.dataset.id;
      const lv = own[id] | 0;
      const on = lv > 0;
      node.hidden = !on;
      if (!on) continue;
      any = true;
      const cd = Math.max(0, cool[id] || 0);
      const max = cooldownOf(id, lv) || 1;
      node.querySelector('.cd')?.style.setProperty('--p', cd > 0 ? String(Math.min(1, cd / max)) : '0');
      const num = node.querySelector('b');
      if (num) num.textContent = cd > 0.05 ? String(Math.ceil(cd)) : (id === 'inkCannon' ? 'J' : id === 'bubbleCannon' ? 'K' : 'L');
    }
    box.hidden = !any;
    const touch = { inkCannon: 'btn-ink', bubbleCannon: 'btn-bubble', superBurst: 'btn-burst' };
    for (const id in touch) {
      const el = document.getElementById(touch[id]);
      if (el) el.hidden = !((own[id] | 0) > 0);
    }
  }

  syncRange() {
    const g = this.game;
    const el = this.el.range;
    if (!el) return;
    const on = !!g?._atRange;
    el.hidden = !on;
    if (!on) return;
    const time = g.rangeOn ? String(Math.max(0, Math.ceil(g.rangeLeft || 0))) : '—';
    const sig = `${g.rangeScore | 0}|${g.rangeBest | 0}|${time}`;
    if (sig === this._rs) return;
    this._rs = sig;
    el.querySelector('.sc').textContent = String(g.rangeScore | 0);
    el.querySelector('.be').textContent = String(g.rangeBest | 0);
    el.querySelector('.tm').textContent = time;
  }
}

export function objectiveView(game) {
  const met = game.missions?.met || [];
  const fav = game.favourView?.();
  const tide = fav ? (fav.done ? 'Tide request done' : 'Tide request: ' + fav.line) : '';
  if (!met.includes('sea')) {
    return { kicker: 'First swim', main: 'Swim to Nana Pearl in Coralhaven', sub: '', tide, steps: [] };
  }
  const nxt = activeNext(game.missions);
  const who = nxt && npcById(nxt);
  const same = !!(who && game.missions?.nextFrom === nxt);
  const id = trackedId(game.missions);
  const m = id && missionById(id);
  const rows = m ? stepStatus(game.missions, id, game.missionCtx?.() || { count: () => 0, made: game.inv?.made }) : [];
  const steps = m ? visibleSteps(rows) : [];
  if (who) {
    const label = same ? ('Talk to ' + who.name + ' for another mission') : ('Go and see ' + who.name);
    const row = { id: 'next-friend', kind: 'visit', label, where: 'npc:' + nxt, current: true, done: false, count: 0 };
    return {
      kicker: same ? 'Next mission' : 'Next friend',
      main: label,
      sub: m ? progressLabel(game.missions, id) : '',
      tide,
      steps: [row, ...steps],
      missionId: id || ('next:' + nxt),
    };
  }
  if (!m) return { kicker: 'Explore', main: 'Look around the coast', sub: '', tide, steps: [] };
  return { kicker: 'Main', main: m.title, sub: progressLabel(game.missions, id), tide, steps, missionId: id };
}
