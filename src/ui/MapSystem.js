import { HIDDEN_LOCATIONS, LOCATIONS, WORLD_HALF, WORLD_SIZE } from '../data/Catalog.js';

export class MapSystem {
  constructor(roadNetwork, terrain, missionManager) {
    this.roadNetwork = roadNetwork;
    this.terrain = terrain;
    this.missionManager = missionManager;

    this.miniCanvas = document.getElementById('minimap-canvas');
    this.miniCtx = this.miniCanvas ? this.miniCanvas.getContext('2d') : null;

    this.fullCanvas = document.getElementById('worldmap-canvas');
    this.fullCtx = this.fullCanvas ? this.fullCanvas.getContext('2d') : null;

    // Pre-render static world terrain & road bitmap once for ultra-fast 60fps map drawing!
    this.worldBaseCanvas = document.createElement('canvas');
    this.worldBaseCanvas.width = 512;
    this.worldBaseCanvas.height = 512;
    this._bakeWorldMapTexture();

    // World map pan/zoom state
    this.zoom = 1.0;
    this.panX = 0;
    this.panZ = 0;
    this.isOpen = false;
  }

  _bakeWorldMapTexture() {
    const c = this.worldBaseCanvas;
    const ctx = c.getContext('2d');
    const size = 512;
    const img = ctx.createImageData(size, size);

    for (let py = 0; py < size; py++) {
      for (let px = 0; px < size; px++) {
        const wx = (px / size) * WORLD_SIZE - WORLD_HALF;
        const wz = (py / size) * WORLD_SIZE - WORLD_HALF;
        const h = this.terrain.getHeightAt(wx, wz);
        const idx = (py * size + px) * 4;

        if (h < 0.25) {
          // Lake / Sea
          img.data[idx] = 14;
          img.data[idx + 1] = 77;
          img.data[idx + 2] = 104;
        } else if (h > 38) {
          // Snow peak
          img.data[idx] = 215;
          img.data[idx + 1] = 226;
          img.data[idx + 2] = 238;
        } else {
          // Forest / Valley elevation shading
          const shade = Math.min(1.3, 0.72 + h / 75);
          img.data[idx] = Math.min(255, Math.round(46 * shade));
          img.data[idx + 1] = Math.min(255, Math.round(82 * shade));
          img.data[idx + 2] = Math.min(255, Math.round(44 * shade));
        }
        img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw roads on base map
    const toPx = (v) => ((v + WORLD_HALF) / WORLD_SIZE) * size;
    for (const road of this.roadNetwork.roads) {
      ctx.beginPath();
      road.points.forEach((p, i) => {
        const x = toPx(p.x);
        const y = toPx(p.z);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = road.type === 'asphalt' ? '#cbd5e1' : '#a16207';
      ctx.lineWidth = road.type === 'asphalt' ? 2.6 : 1.5;
      ctx.stroke();
    }
  }

  renderMinimap(physics, saveState) {
    if (!this.miniCtx) return;
    const ctx = this.miniCtx;
    const w = this.miniCanvas.width;
    const h = this.miniCanvas.height;
    const cx = w / 2;
    const cy = h / 2;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 2, 0, Math.PI * 2);
    ctx.clip();

    // Rotate minimap so player's heading is UP
    const zoomScale = 0.42; // pixels per meter
    ctx.translate(cx, cy);
    ctx.rotate(physics.yaw - Math.PI);

    const imgScale = WORLD_SIZE * zoomScale;
    const px = -((physics.x + WORLD_HALF) / WORLD_SIZE) * imgScale;
    const pz = -((physics.z + WORLD_HALF) / WORLD_SIZE) * imgScale;
    ctx.drawImage(this.worldBaseCanvas, px, pz, imgScale, imgScale);

    // Draw GPS Route
    const route = this.missionManager.gpsRoute;
    if (route && route.length > 1) {
      ctx.beginPath();
      route.forEach((pt, idx) => {
        const rx = (pt.x - physics.x) * zoomScale;
        const rz = (pt.z - physics.z) * zoomScale;
        if (idx === 0) ctx.moveTo(rx, rz);
        else ctx.lineTo(rx, rz);
      });
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Draw Towns & Target Bay
    for (const loc of LOCATIONS) {
      const lx = (loc.x - physics.x) * zoomScale;
      const lz = (loc.z - physics.z) * zoomScale;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(lx, lz, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    const target = this.missionManager.getGPSTarget();
    if (target) {
      const tx = (target.x - physics.x) * zoomScale;
      const tz = (target.z - physics.z) * zoomScale;
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(tx, tz, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.restore();

    // Player Chevron at center pointing up
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 9);
    ctx.lineTo(cx - 7, cy + 7);
    ctx.lineTo(cx, cy + 4);
    ctx.lineTo(cx + 7, cy + 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  renderWorldMap(physics, saveState) {
    if (!this.fullCtx || !this.isOpen) return;
    const c = this.fullCanvas;
    const ctx = this.fullCtx;
    const w = c.width;
    const h = c.height;

    ctx.fillStyle = '#09111f';
    ctx.fillRect(0, 0, w, h);

    const scale = (Math.min(w, h) * 0.92 * this.zoom) / WORLD_SIZE;
    const toScreenX = (wx) => w / 2 + (wx - this.panX) * scale;
    const toScreenY = (wz) => h / 2 + (wz - this.panZ) * scale;

    const mapLeft = toScreenX(-WORLD_HALF);
    const mapTop = toScreenY(-WORLD_HALF);
    const mapSize = WORLD_SIZE * scale;

    ctx.drawImage(this.worldBaseCanvas, mapLeft, mapTop, mapSize, mapSize);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(mapLeft, mapTop, mapSize, mapSize);

    // GPS Route
    const route = this.missionManager.gpsRoute;
    if (route && route.length > 1) {
      ctx.beginPath();
      route.forEach((pt, idx) => {
        const sx = toScreenX(pt.x);
        const sy = toScreenY(pt.z);
        if (idx === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      });
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    // Towns & Garages
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    for (const loc of LOCATIONS) {
      const sx = toScreenX(loc.x);
      const sy = toScreenY(loc.z);
      const owned = saveState.ownedGarages.includes(loc.id);
      ctx.fillStyle = owned ? '#a855f7' : '#f8fafc';
      ctx.beginPath();
      ctx.arc(sx, sy, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.fillText(loc.name + (owned ? ' [GARAGE]' : ''), sx, sy - 11);
    }

    // Hidden Locations
    for (const hid of HIDDEN_LOCATIONS) {
      const sx = toScreenX(hid.x);
      const sy = toScreenY(hid.z);
      const found = saveState.discoveredHidden.includes(hid.id);
      ctx.fillStyle = found ? '#22c55e' : '#fb923c';
      ctx.beginPath();
      ctx.arc(sx, sy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = found ? '#86efac' : '#fed7aa';
      ctx.fillText(found ? `★ ${hid.name}` : '? Secret', sx, sy + 16);
    }

    // Active GPS Target
    const target = this.missionManager.getGPSTarget();
    if (target) {
      const sx = toScreenX(target.x);
      const sy = toScreenY(target.z);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.fillText(target.label, sx, sy - 13);
    }

    // Player Truck Marker
    const px = toScreenX(physics.x);
    const py = toScreenY(physics.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-physics.yaw + Math.PI);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -11);
    ctx.lineTo(-8, 9);
    ctx.lineTo(8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  screenToWorld(clientX, clientY) {
    const rect = this.fullCanvas.getBoundingClientRect();
    const sx = (clientX - rect.left) * (this.fullCanvas.width / rect.width);
    const sy = (clientY - rect.top) * (this.fullCanvas.height / rect.height);
    const scale = (Math.min(this.fullCanvas.width, this.fullCanvas.height) * 0.92 * this.zoom) / WORLD_SIZE;
    const wx = (sx - this.fullCanvas.width / 2) / scale + this.panX;
    const wz = (sy - this.fullCanvas.height / 2) / scale + this.panZ;
    return { x: wx, z: wz };
  }
}
