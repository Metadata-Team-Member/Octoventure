// Photo mode: orbit the octopus, hide the chrome, save a local PNG. Key P.
import * as THREE from 'three';

const _e = new THREE.Euler(0, 0, 0, 'YXZ');
const _off = new THREE.Vector3();

export class PhotoMode {
  constructor(game) {
    this.game = game;
    this.on = false;
    this.yaw = 0;
    this.pitch = 0.4;
    this.dist = 3.2;
    this.hideOcto = false;
    this.dragging = false;
    this._lx = 0;
    this._ly = 0;
    this.saved = null;
    this.lastPng = '';
    this.lastName = '';
    this.colours = 0;
    this.root = document.getElementById('photo');
    this._bind();
  }

  _bind() {
    const root = this.root;
    if (root) {
      root.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.act === 'save') this.save();
        else if (b.dataset.act === 'hide') this.toggleOcto();
        else if (b.dataset.act === 'close') this.exit();
      });
    }
    const cam = document.getElementById('btn-photo');
    if (cam) cam.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); this.toggle(); });
    const c = this.game.canvas;
    c.addEventListener('pointerdown', (e) => {
      if (!this.on || e.button === 2) return;
      this.dragging = true;
      this._lx = e.clientX;
      this._ly = e.clientY;
    });
    window.addEventListener('pointerup', () => { this.dragging = false; });
    window.addEventListener('pointermove', (e) => {
      if (!this.on || !this.dragging) return;
      this.orbit(e.clientX - this._lx, e.clientY - this._ly);
      this._lx = e.clientX;
      this._ly = e.clientY;
    });
    c.addEventListener('wheel', (e) => {
      if (!this.on) return;
      e.preventDefault();
      this.dist = Math.min(14, Math.max(1.1, this.dist * (e.deltaY > 0 ? 1.08 : 0.92)));
    }, { passive: false });
  }

  get allowed() {
    const g = this.game;
    return g.state === 'playing' && !g.satchelOpen && !g.session && !g.marketOpen && !g.paused && !g.dev?.busy;
  }

  enter() {
    if (this.on || !this.allowed) return false;
    const g = this.game, i = g.input;
    this.on = true;
    this.yaw = i.yaw;
    this.pitch = 0.35;
    this.dist = 2.8 + (i.zoom || 0);
    this.saved = { yaw: i.yaw, pitch: i.pitch, zoom: i.zoom };
    this.hideOcto = false;
    if (g.octopus?.group) g.octopus.group.visible = true;
    const b = this.root?.querySelector('[data-act="hide"]');
    if (b) b.textContent = 'Hide octopus';
    if (this.root) this.root.hidden = false;
    this._chrome(true);
    return true;
  }

  exit() {
    if (!this.on) return false;
    const g = this.game;
    this.on = false;
    this.dragging = false;
    this.hideOcto = false;
    if (g.octopus?.group) g.octopus.group.visible = true;
    const b = this.root?.querySelector('[data-act="hide"]');
    if (b) b.textContent = 'Hide octopus';
    if (this.saved) {
      g.input.yaw = this.saved.yaw;
      g.input.pitch = this.saved.pitch;
      g.input.zoom = this.saved.zoom;
    }
    if (this.root) this.root.hidden = true;
    this._chrome(false);
    g.updateCamera?.(0.016, true);
    return true;
  }

  toggle() { return this.on ? this.exit() : this.enter(); }

  toggleOcto() {
    if (!this.on) return false;
    this.hideOcto = !this.hideOcto;
    if (this.game.octopus?.group) this.game.octopus.group.visible = !this.hideOcto;
    const b = this.root?.querySelector('[data-act="hide"]');
    if (b) b.textContent = this.hideOcto ? 'Show octopus' : 'Hide octopus';
    return true;
  }

  orbit(dx, dy) {
    this.yaw -= dx * 0.005;
    this.pitch = Math.max(-0.2, Math.min(1.15, this.pitch + dy * 0.004));
  }

  _chrome(hide) {
    for (const id of ['talk-hint', 'mission-pin', 'minimap', 'clock', 'play-hud']) {
      const el = document.getElementById(id);
      if (!el) continue;
      if (hide) {
        if (!el.dataset.photoWas) el.dataset.photoWas = el.hidden ? '1' : '0';
        el.hidden = true;
      } else if (el.dataset.photoWas) {
        el.hidden = el.dataset.photoWas === '1';
        delete el.dataset.photoWas;
      }
    }
  }

  update(dt) {
    if (!this.on) return;
    const g = this.game, o = g.octopus, cam = g.camera;
    if (!o) return;
    const k = g.input.keys;
    const turn = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
    const lift = (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0);
    if (turn || lift) this.orbit(turn * 8, -lift * 6);
    const pad = g.input.pad;
    if (pad && !pad.mock) {
      const gp = navigator.getGamepads?.()[pad.index];
      if (gp) this.orbit((gp.axes[2] || 0) * 6, (gp.axes[3] || 0) * 4);
    }
    const cy = o.y + 0.35;
    _e.set(this.pitch, this.yaw, 0);
    _off.set(0, 0, this.dist).applyEuler(_e);
    cam.position.set(o.x + _off.x, cy + _off.y + 0.4, o.z + _off.z);
    cam.lookAt(o.x, cy, o.z);
    if (g.sky) g.sky.position.copy(cam.position);
    void dt;
  }

  _variety(g) {
    try {
      const gl = g.renderer.getContext();
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      if (!w || !h) return 0;
      const pix = new Uint8Array(4);
      const cols = new Set();
      for (let i = 0; i < 24; i++) {
        const x = (i * 97) % w;
        const y = (i * 53) % h;
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
        cols.add((pix[0] >> 3) + ',' + (pix[1] >> 3) + ',' + (pix[2] >> 3));
      }
      return cols.size;
    } catch { return 0; }
  }

  save() {
    if (!this.on) return false;
    const g = this.game;
    g.renderer.render(g.scene, g.camera);
    const canvas = g.canvas;
    const url = canvas.toDataURL('image/png');
    this.lastPng = url;
    this.lastName = 'octoventure-photo.png';
    this.colours = this._variety(g);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.lastName;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    if (!g.guideState) g.guideState = { landmarks: [], photos: 0 };
    g.guideState.photos = Math.min(9999, (g.guideState.photos || 0) + 1);
    g.photoDiscover?.();
    return true;
  }
}
