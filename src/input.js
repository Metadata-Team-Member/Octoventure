// Keyboard, mouse-look (Pointer Lock, with click-and-drag fallback), wheel zoom and a simple touch joystick.
import { clamp } from './util/rng.js';
import { CONFIG } from './config.js';
import { GamepadInput } from './gamepad.js';

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();         // keys / buttons pressed since the last read() (edge triggers: ink, bite, pause ...)
    this.heldButtons = new Set();     // mouse buttons held down (both together: squeeze)
    // A single click / shoulder press waits a short moment before it bites or shelters, so the
    // second half of a squeeze chord (both clicks, LB+RB) can cancel it instead of firing it first.
    this.chordWait = 0.14;
    this.pendMouse = { Mouse0: null, Mouse2: null };   // seconds waited since the press, or null
    this.mouseChord = false;                            // both buttons met: neither one acts until both are released
    this.pendPad = { lb: null, rb: null };
    this.padChord = false;
    this.touchSqueeze = false;
    this._inkPow = false; this._bubPow = false; this._burstPow = false;
    this._bagEdge = false; this._menuEdge = false;
    this.pad = new GamepadInput();
    this.looked = false;       // the player has steered the camera; cinematic pans must not pull it back
    this.yaw = Math.random() * Math.PI * 2; this.pitch = 0.42; this.zoom = 0;
    this.touchMove = { x: 0, y: 0 }; this.touchCamo = false; this.touchSprint = false; this._talkEdge = false;
    this.listeners = [];
    this.dragging = false;
    this.canvas = canvas;
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
    this.lockSupported = CONFIG.camera.usePointerLock && typeof canvas.requestPointerLock === 'function' && !coarse;
    this.locked = false;       // real browser state
    this.everLocked = false;   // did a lock ever succeed? (only then does losing it mean "paused")
    this.lockFailed = false;   // first attempt was refused -> plain click-and-drag mode
    this.lockRequests = 0;
    this._mock = null;         // tests can force true/false
    this.invertY = CONFIG.camera.invertY;
    const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); this.listeners.push([el, ev, fn, o]); };
    on(window, 'keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;          // typing in the code box is not playing
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      if (!e.repeat) this.pressed.add(e.code);
      if (this.onKey) this.onKey(e);
    });
    on(window, 'keyup', (e) => this.keys.delete(e.code));
    on(window, 'blur', () => { this.keys.clear(); this.heldButtons.clear(); this.pendMouse.Mouse0 = this.pendMouse.Mouse2 = null; });
    on(canvas, 'contextmenu', (e) => e.preventDefault());
    // t250u: left click = beak bite (only while the mouse is captured: an uncaptured click just captures it), right click = venomous bite
    on(canvas, 'mousedown', (e) => {
      if (e.button === 2) { this.pendMouse.Mouse2 = 0; this.heldButtons.add('Mouse2'); }
      else if (e.button === 0) {
        this.heldButtons.add('Mouse0');                                   // held even without pointer lock, so click-and-drag can squeeze
        if (this.isLocked) this.pendMouse.Mouse0 = 0;                     // an uncaptured click only captures the mouse
      }
    });
    on(document, 'contextmenu', (e) => { if (this.isLocked || e.target === canvas) e.preventDefault(); });
    on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) { this.everLocked = true; this.lockFailed = false; this.dragging = false; }
      else this.heldButtons.clear();
      this.onLockChange?.(this.isLocked);
    });
    on(document, 'pointerlockerror', () => { if (!this.everLocked) this.lockFailed = true; this.onLockError?.(); });
    on(window, 'mousemove', (e) => this.mouseLook(e.movementX || 0, e.movementY || 0));
    on(canvas, 'pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      if (!this.isLocked) this.requestLock();          // every click retries the lock
      this.dragging = true; this.lx = e.clientX; this.ly = e.clientY; try { canvas.setPointerCapture?.(e.pointerId); } catch (err) { /* synthetic / inactive pointer */ }
    });
    on(window, 'pointermove', (e) => {
      if (!this.dragging || e.pointerType === 'touch' || this.isLocked || this.suppressLook) return;
      this.looked = true;
      const dx = e.clientX - this.lx, dy = e.clientY - this.ly;
      this.yaw -= dx * 0.0042;
      this.pitch = clamp(this.pitch + dy * 0.0034, CONFIG.camera.minPitch, CONFIG.camera.maxPitch);
      this.lx = e.clientX; this.ly = e.clientY;
    });
    on(window, 'pointerup', (e) => {
      this.dragging = false;
      if (e.button === 2) this.heldButtons.delete('Mouse2');
      else if (e.button === 0 || e.button == null) this.heldButtons.delete('Mouse0');
      // letting go of one half of a both-click squeeze can report no button at all, so trust the buttons still down
      if (typeof e.buttons === 'number') {
        if (!(e.buttons & 1)) this.heldButtons.delete('Mouse0');
        if (!(e.buttons & 2)) this.heldButtons.delete('Mouse2');
      }
    });
    on(canvas, 'wheel', (e) => { e.preventDefault(); this.zoom = clamp(this.zoom + e.deltaY * 0.01, -4, 9); }, { passive: false });
    this.setupTouch(canvas, on);
  }

  get isLocked() { return this._mock ?? this.locked; }

  /** mouse movement while the pointer is captured: orbit the camera (no button needed) */
  mouseLook(dx, dy) {
    if (!this.isLocked || this.suppressLook) return;
    this.looked = true;
    const sens = CONFIG.camera.mouseSensitivity, sgn = this.invertY ? -1 : 1;
    this.yaw -= dx * sens;
    this.pitch = clamp(this.pitch + dy * sens * sgn, CONFIG.camera.minPitch, CONFIG.camera.maxPitch);
  }

  /** must be called from a user gesture (click / key). Safe to call when unsupported. */
  requestLock() {
    if (!this.lockSupported || this.locked) return;
    this.lockRequests++;
    try {
      const r = this.canvas.requestPointerLock();
      if (r && typeof r.catch === 'function') r.catch(() => { if (!this.everLocked) this.lockFailed = true; });
    } catch (e) { if (!this.everLocked) this.lockFailed = true; }
  }
  releaseLock() {
    this._selfUnlock = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ }
  }

  setupTouch(canvas, on) {
    const ui = document.getElementById('touch');
    // hidden by default; shown the first time a finger touches the screen, hidden again on keyboard / mouse use
    on(window, 'touchstart', () => { if (ui) ui.hidden = false; }, { passive: true });
    on(window, 'keydown', () => { if (ui) ui.hidden = true; });
    on(window, 'mousedown', (e) => { if (ui && e.sourceCapabilities && !e.sourceCapabilities.firesTouchEvents) ui.hidden = true; });
    const stick = document.getElementById('stick'), knob = document.getElementById('knob');
    const camo = document.getElementById('btn-camo'), sprint = document.getElementById('btn-sprint'), talk = document.getElementById('btn-talk');
    let sid = null, cx = 0, cy = 0, look = null;
    on(stick, 'touchstart', (e) => { const t = e.changedTouches[0]; sid = t.identifier; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
    on(window, 'touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === sid) {
          let dx = (t.clientX - cx) / 50, dy = (t.clientY - cy) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
          this.touchMove.x = dx; this.touchMove.y = dy; knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`;
        } else if (look && t.identifier === look.id) {
          this.yaw -= (t.clientX - look.x) * 0.0042; this.pitch = clamp(this.pitch + (t.clientY - look.y) * 0.0034, CONFIG.camera.minPitch, CONFIG.camera.maxPitch); look.x = t.clientX; look.y = t.clientY;
        }
      }
    }, { passive: true });
    on(window, 'touchend', (e) => { for (const t of e.changedTouches) { if (t.identifier === sid) { sid = null; this.touchMove.x = this.touchMove.y = 0; knob.style.transform = ''; } if (look && t.identifier === look.id) look = null; } });
    on(canvas, 'touchstart', (e) => { const t = e.changedTouches[0]; look = { id: t.identifier, x: t.clientX, y: t.clientY }; }, { passive: true });
    const squeezeBtn = document.getElementById('btn-squeeze');
    if (squeezeBtn) {
      on(squeezeBtn, 'touchstart', (e) => { this.touchSqueeze = true; e.preventDefault(); }, { passive: false });
      on(squeezeBtn, 'touchend', () => { this.touchSqueeze = false; });
      on(squeezeBtn, 'touchcancel', () => { this.touchSqueeze = false; });
    }
    const hold = (el, key) => { on(el, 'touchstart', (e) => { this[key] = true; e.preventDefault(); }, { passive: false }); on(el, 'touchend', () => { this[key] = false; }); };
    hold(camo, 'touchCamo'); hold(sprint, 'touchSprint');
    if (talk) on(talk, 'touchstart', (e) => { this._talkEdge = true; e.preventDefault(); }, { passive: false });
    const tap = (node, flag) => {
      if (!node) return;
      on(node, 'pointerdown', (e) => { this[flag] = true; e.preventDefault(); e.stopPropagation(); });
    };
    tap(document.getElementById('btn-bag'), '_bagEdge');
    tap(document.getElementById('btn-menu'), '_menuEdge');
    tap(document.getElementById('btn-ink'), '_inkPow');
    tap(document.getElementById('btn-bubble'), '_bubPow');
    tap(document.getElementById('btn-burst'), '_burstPow');
  }

  /** returns {fx, fz (screen-space forward/right in -1..1), sprint, camo} */
  read(dt = 0.016) {
    const k = this.keys;
    let f = 0, r = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) r += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) r -= 1;
    f -= this.touchMove.y; r += this.touchMove.x;
    let sprint = k.has('ShiftLeft') || k.has('ShiftRight') || this.touchSprint;
    let camo = k.has('Space') || k.has('KeyC') || this.touchCamo;   // E is Talk now, never camouflage
    let talk = this.pressed.has('KeyE') || this._talkEdge;   // Space stays camouflage, so you can hide right beside an NPC
    this._talkEdge = false;
    let climb = k.has('KeyR');
    const pr = this.pressed;
    let ink = pr.has('KeyF') || pr.has('KeyQ'), pause = false;
    let inkPow = pr.has('KeyJ') || this._inkPow;
    let bubPow = pr.has('KeyK') || this._bubPow;
    let burstPow = pr.has('KeyL') || this._burstPow;
    this._inkPow = this._bubPow = this._burstPow = false;
    let shelter = pr.has('KeyT'), boost = pr.has('KeyH'), den = pr.has('KeyV'), satchel = false;
    const m0 = this.heldButtons.has('Mouse0'), m2 = this.heldButtons.has('Mouse2');
    const pm = this.pendMouse, step = Math.max(0, dt || 0);
    if (m0 && m2) { this.mouseChord = true; pm.Mouse0 = pm.Mouse2 = null; }
    // released before the wait ran out (a quick click): it still acts, unless it was part of a squeeze
    let tapNip = false, tapBite = false;
    if (!m0) { if (pm.Mouse0 != null && !this.mouseChord) tapNip = true; pm.Mouse0 = null; }
    if (!m2) { if (pm.Mouse2 != null && !this.mouseChord) tapBite = true; pm.Mouse2 = null; }
    if (!m0 && !m2) this.mouseChord = false;
    let nip = pr.has('KeyX') || tapNip, bite = pr.has('KeyB') || tapBite;
    if (!this.mouseChord) {
      for (const [btn, held] of [['Mouse0', m0], ['Mouse2', m2]]) {
        if (pm[btn] == null || !held) continue;
        pm[btn] += step;
        if (pm[btn] >= this.chordWait) { if (btn === 'Mouse0') nip = true; else bite = true; pm[btn] = null; }
      }
    }
    let squeeze = (m0 && m2) || k.has('KeyZ') || this.touchSqueeze;   // Z, both clicks, the touch Squeeze button
    const menu = !!this._menuEdge; this._menuEdge = false;
    const bag = !!this._bagEdge; this._bagEdge = false;
    // gamepad: left stick moves, right stick looks, LT sprint, RT venomous bite, A camo, B ink, X beak bite, Y climb, Start pause
    const gp = this.pad.poll(dt);
    if (gp) {
      f += gp.f; r += gp.r; sprint = sprint || gp.sprint; camo = camo || gp.camo; climb = climb || gp.climb;
      ink = ink || gp.ink; bite = bite || gp.bite; nip = nip || gp.nip; pause = gp.pause;
      satchel = gp.back; talk = talk || !!gp.talk;   // right stick click (R3): A stays camouflage
      const pp = this.pendPad;
      if (gp.lb && gp.rb) { this.padChord = true; pp.lb = pp.rb = null; }
      if (gp.shelter && !gp.rb && !this.padChord) pp.lb = 0;
      if (gp.boost && !gp.lb && !this.padChord) pp.rb = 0;
      if (!gp.lb) { if (pp.lb != null && !this.padChord) shelter = true; pp.lb = null; }   // a quick tap still shelters
      if (!gp.rb) { if (pp.rb != null && !this.padChord) boost = true; pp.rb = null; }
      if (!gp.lb && !gp.rb) this.padChord = false;
      if (!this.padChord) {
        if (pp.lb != null) { pp.lb += step; if (pp.lb >= this.chordWait) { shelter = true; pp.lb = null; } }
        if (pp.rb != null) { pp.rb += step; if (pp.rb >= this.chordWait) { boost = true; pp.rb = null; } }
      }
      squeeze = squeeze || !!(gp.lb && gp.rb);
      inkPow = inkPow || !!gp.dpadLeft;
      bubPow = bubPow || !!gp.dpadRight;
      burstPow = burstPow || !!gp.dpadUp;
      if (!this.suppressLook && (gp.lookX || gp.lookY)) { this.yaw -= gp.lookX; this.pitch = clamp(this.pitch + gp.lookY, CONFIG.camera.minPitch, CONFIG.camera.maxPitch); }
    }
    pr.clear();
    return { f: clamp(f, -1, 1), r: clamp(r, -1, 1), sprint, camo, climb, ink, bite, nip, pause, shelter, boost, den, satchel, talk, squeeze, menu, bag, inkPow, bubPow, burstPow, gp };
  }
  dispose() { for (const [el, ev, fn, o] of this.listeners) el.removeEventListener(ev, fn, o); }
}
