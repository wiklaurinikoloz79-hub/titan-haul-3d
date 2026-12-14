import * as THREE from 'three';

export class TextureFactory {
  constructor() {
    this.cache = new Map();
  }

  _makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  getAsphaltTexture() {
    if (this.cache.has('asphalt')) return this.cache.get('asphalt');
    const c = this._makeCanvas(512, 512);
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#2a2d34';
    ctx.fillRect(0, 0, 512, 512);

    // Aggregate grain
    for (let i = 0; i < 16000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const v = 32 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle tire wear tracks
    ctx.fillStyle = 'rgba(15,17,20,0.28)';
    ctx.fillRect(105, 0, 60, 512);
    ctx.fillRect(347, 0, 60, 512);

    // White edge lines
    ctx.fillStyle = '#d8dee9';
    ctx.fillRect(22, 0, 10, 512);
    ctx.fillRect(480, 0, 10, 512);

    // Dashed yellow center divider
    ctx.fillStyle = '#eab308';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(252, y + 8, 8, 36);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    this.cache.set('asphalt', tex);
    return tex;
  }

  getDirtRoadTexture() {
    if (this.cache.has('dirt')) return this.cache.get('dirt');
    const c = this._makeCanvas(512, 512);
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#6b4f35';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 18000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = 75 + Math.floor(Math.random() * 50);
      const g = 55 + Math.floor(Math.random() * 38);
      const b = 34 + Math.floor(Math.random() * 25);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2 + Math.random() * 2, 2 + Math.random() * 2);
    }

    // Muddy tire ruts
    ctx.fillStyle = 'rgba(54, 38, 22, 0.45)';
    ctx.fillRect(110, 0, 66, 512);
    ctx.fillRect(336, 0, 66, 512);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    this.cache.set('dirt', tex);
    return tex;
  }

  getCorrugatedTexture(baseHex = '#1e3a8a') {
    const key = 'corr_' + baseHex;
    if (this.cache.has(key)) return this.cache.get(key);
    const c = this._makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 16) {
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, 0, 6, 256);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(x + 6, 0, 4, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set(key, tex);
    return tex;
  }

  getWoodTexture() {
    if (this.cache.has('wood')) return this.cache.get('wood');
    const c = this._makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#8b5a2b';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(0, y, 256, 2);
      for (let i = 0; i < 40; i++) {
        ctx.fillStyle = `rgba(60,30,10,${0.08 + Math.random() * 0.14})`;
        ctx.fillRect(0, y + Math.random() * 30, 256, 2);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set('wood', tex);
    return tex;
  }

  getBuildingFacadeTexture(nightGlow = false, color = '#475569') {
    const key = `bld_${nightGlow}_${color}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const c = this._makeCanvas(256, 512);
    const ctx = c.getContext('2d');
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 256, 512);

    const cols = 4;
    const rows = 10;
    const padX = 14;
    const padY = 14;
    const winW = (256 - padX * (cols + 1)) / cols;
    const winH = (512 - padY * (rows + 1)) / rows;

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const lit = nightGlow && Math.random() > 0.35;
        ctx.fillStyle = lit ? '#fde68a' : '#0f172a';
        const wx = padX + col * (winW + padX);
        const wy = padY + r * (winH + padY);
        ctx.fillRect(wx, wy, winW, winH);
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx, wy, winW, winH);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set(key, tex);
    return tex;
  }

  createLicensePlateTexture(text = 'TITAN-01') {
    const c = this._makeCanvas(256, 80);
    const ctx = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.updateLicensePlateTexture(tex, text);
    return tex;
  }

  updateLicensePlateTexture(tex, text) {
    const c = tex.image;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 256, 80);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 256, 16);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 76);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('APEX TRANSPORT', 128, 12);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 34px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((text || 'TITAN-01').toUpperCase().slice(0, 9), 128, 49);
    tex.needsUpdate = true;
  }

  createDashboardTexture() {
    const c = this._makeCanvas(1024, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  updateDashboardTexture(tex, data) {
    const c = tex.image;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, 1024, 256);

    // Subtle bezel border
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 1016, 248);

    // 1. Speedometer Gauge (left: cx=140, cy=130)
    this._drawDial(ctx, 145, 132, 92, data.speedKmh / 140, `${Math.round(Math.abs(data.speedKmh))}`, 'KM/H', '#38bdf8');

    // 2. Tachometer Gauge (mid-left: cx=365, cy=132)
    this._drawDial(ctx, 365, 132, 92, data.rpmNorm, `${Math.round(600 + data.rpmNorm * 1900)}`, 'RPM', '#f97316', true);

    // 3. Center Digital Info & Telltales (x=490..690)
    ctx.fillStyle = '#111827';
    ctx.fillRect(485, 22, 210, 212);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.strokeRect(485, 22, 210, 212);

    // Gear indicator
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 54px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(data.gearLabel || 'D1', 590, 92);

    // Fuel bar
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`FUEL ${Math.round(data.fuelPct * 100)}%`, 505, 136);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(505, 144, 170, 14);
    ctx.fillStyle = data.fuelPct < 0.2 ? '#ef4444' : '#38bdf8';
    ctx.fillRect(505, 144, 170 * Math.max(0, Math.min(1, data.fuelPct)), 14);

    // Health bar
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`TRUCK ${Math.round(data.health)}%`, 505, 182);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(505, 190, 170, 12);
    ctx.fillStyle = data.health < 35 ? '#ef4444' : '#22c55e';
    ctx.fillRect(505, 190, 170 * Math.max(0, Math.min(1, data.health / 100)), 12);

    // Telltales (Turn signals, Headlights, Trailer)
    const blinkOn = Math.floor(performance.now() / 350) % 2 === 0;
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = (data.leftSignal && blinkOn) ? '#22c55e' : '#1e293b';
    ctx.fillText('◀', 515, 48);
    ctx.fillStyle = (data.rightSignal && blinkOn) ? '#22c55e' : '#1e293b';
    ctx.fillText('▶', 665, 48);
    ctx.fillStyle = data.headlights ? '#60a5fa' : '#1e293b';
    ctx.fillText('💡', 565, 48);
    ctx.fillStyle = data.trailerAttached ? '#facc15' : '#1e293b';
    ctx.fillText('🚛', 615, 48);

    // 4. Right In-Dash GPS Screen (x=715..1000)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(715, 22, 286, 212);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(715, 22, 286, 212);

    // Mini radar inside dashboard GPS
    const gcx = 858;
    const gcy = 128;
    ctx.save();
    ctx.beginPath();
    ctx.rect(717, 24, 282, 208);
    ctx.clip();

    // Grid
    ctx.strokeStyle = 'rgba(56,189,248,0.12)';
    ctx.lineWidth = 1;
    for (let gx = 720; gx <= 1000; gx += 35) {
      ctx.beginPath(); ctx.moveTo(gx, 24); ctx.lineTo(gx, 232); ctx.stroke();
    }
    for (let gy = 28; gy <= 230; gy += 35) {
      ctx.beginPath(); ctx.moveTo(717, gy); ctx.lineTo(1000, gy); ctx.stroke();
    }

    // Target waypoint arrow on dash GPS
    if (data.gpsTarget) {
      const dx = data.gpsTarget.x - data.px;
      const dz = data.gpsTarget.z - data.pz;
      const dist = Math.hypot(dx, dz);
      // Rotate into truck-local coords
      const cos = Math.cos(data.yaw);
      const sin = Math.sin(data.yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const scale = 0.14;
      const mx = Math.max(735, Math.min(980, gcx + lx * scale));
      const my = Math.max(42, Math.min(212, gcy - lz * scale));

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gcx, gcy);
      ctx.lineTo(mx, my);
      ctx.stroke();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.arc(mx, my, 7, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`GPS: ${(dist / 1000).toFixed(2)} km`, 728, 44);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('GPS: FREE ROAM', 728, 44);
    }

    // Player chevron
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(gcx, gcy - 11);
    ctx.lineTo(gcx - 8, gcy + 9);
    ctx.lineTo(gcx + 8, gcy + 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    tex.needsUpdate = true;
  }

  _drawDial(ctx, cx, cy, r, norm, valueText, unitText, accent, redline = false) {
    const startA = Math.PI * 0.75;
    const endA = Math.PI * 2.25;
    const clamped = Math.max(0, Math.min(1, norm));

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#334155';
    ctx.stroke();

    // Ticks
    for (let i = 0; i <= 10; i++) {
      const a = startA + (i / 10) * (endA - startA);
      const x1 = cx + Math.cos(a) * (r - 14);
      const y1 = cy + Math.sin(a) * (r - 14);
      const x2 = cx + Math.cos(a) * (r - 4);
      const y2 = cy + Math.sin(a) * (r - 4);
      ctx.strokeStyle = redline && i >= 8 ? '#ef4444' : '#94a3b8';
      ctx.lineWidth = i % 2 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Active arc
    ctx.beginPath();
    ctx.arc(cx, cy, r - 8, startA, startA + clamped * (endA - startA));
    ctx.strokeStyle = accent;
    ctx.lineWidth = 5;
    ctx.stroke();

    // Needle
    const na = startA + clamped * (endA - startA);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r - 18), cy + Math.sin(na) * (r - 18));
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 28px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(valueText, cx, cy + 42);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(unitText, cx, cy + 58);
  }
}
