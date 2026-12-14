import { AI_DRIVERS_POOL, HIDDEN_LOCATIONS, LOCATIONS, PAINT_PRESETS, QUALITY_PRESETS, TRAILERS, TRUCKS, UPGRADES } from '../data/Catalog.js';
import { SaveSystem } from '../core/SaveSystem.js';

export class UIManager {
  constructor(app) {
    this.app = app;
    this.activeModal = null;
    this.toastTimeout = null;

    this._bindHUDButtons();
    this._bindModals();
  }

  _bindHUDButtons() {
    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', (e) => { e.stopPropagation(); this.app.soundEngine.init(); fn(); });
    };

    on('btn-cam', () => this.app.cycleCamera());
    on('btn-lights', () => this.app.toggleLights());
    on('btn-highbeam', () => this.app.toggleHighBeams());
    on('btn-ind-left', () => this.app.toggleIndicator('left'));
    on('btn-ind-right', () => this.app.toggleIndicator('right'));
    on('btn-hazard', () => this.app.toggleIndicator('hazard'));
    on('btn-wipers', () => this.app.toggleWipers());
    on('btn-hitch', () => this.app.toggleHitch());
    on('btn-handbrake', () => this.app.toggleHandbrake());
    on('btn-cruise', () => this.app.toggleCruise());
    on('btn-engine', () => this.app.toggleEngine());

    on('btn-jobs', () => this.openModal('jobs'));
    on('btn-company', () => this.openModal('company'));
    on('btn-settings', () => this.openModal('settings'));
    on('minimap-wrap', () => this.openModal('map'));
    on('btn-map-open', () => this.openModal('map'));

    on('btn-station-action', () => this.app.executeStationAction());
    on('btn-tilt-cal', () => {
      this.app.controls.calibrateTilt();
      this.showToast('Tilt steering calibrated to current angle!', 'info');
    });
    on('btn-cancel-job', () => {
      this.app.missionManager.cancelJob(this.app.physics, this.app.truckModel, this.app.trailerModel);
      this.showToast('Active contract cancelled. Free driving mode!', 'warn');
    });
  }

  _bindModals() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeModals());
    });

    // World Map interactions
    const mapCanvas = document.getElementById('worldmap-canvas');
    if (mapCanvas) {
      let dragging = false;
      let moved = false;
      let lx = 0, ly = 0;

      mapCanvas.addEventListener('pointerdown', (e) => {
        dragging = true;
        moved = false;
        lx = e.clientX;
        ly = e.clientY;
      });
      mapCanvas.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lx;
        const dy = e.clientY - ly;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
        lx = e.clientX;
        ly = e.clientY;
        const scale = (Math.min(mapCanvas.width, mapCanvas.height) * 0.92 * this.app.mapSystem.zoom) / 4000;
        this.app.mapSystem.panX -= dx / scale;
        this.app.mapSystem.panZ -= dy / scale;
      });
      mapCanvas.addEventListener('pointerup', (e) => {
        if (!dragging) return;
        dragging = false;
        if (!moved) {
          const wp = this.app.mapSystem.screenToWorld(e.clientX, e.clientY);
          // Check if clicked near an owned garage for fast travel prompt
          let hitGarage = null;
          for (const loc of LOCATIONS) {
            if (this.app.state.ownedGarages.includes(loc.id) && Math.hypot(wp.x - loc.x, wp.z - loc.z) < 110) {
              hitGarage = loc;
              break;
            }
          }
          if (hitGarage) {
            this.app.fastTravelTo(hitGarage);
            this.closeModals();
          } else {
            this.app.missionManager.setCustomWaypoint(wp.x, wp.z, this.app.physics.x, this.app.physics.z);
            this.showToast('GPS Waypoint placed! Follow the blue route.', 'info');
          }
        }
      });
      mapCanvas.addEventListener('wheel', (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.15 : 0.87;
        this.app.mapSystem.zoom = Math.max(0.7, Math.min(4.5, this.app.mapSystem.zoom * factor));
      });
    }

    const bindMapBtn = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', fn);
    };
    bindMapBtn('map-zoom-in', () => { this.app.mapSystem.zoom = Math.min(4.5, this.app.mapSystem.zoom * 1.25); });
    bindMapBtn('map-zoom-out', () => { this.app.mapSystem.zoom = Math.max(0.7, this.app.mapSystem.zoom * 0.8); });
    bindMapBtn('map-center-player', () => {
      this.app.mapSystem.panX = this.app.physics.x;
      this.app.mapSystem.panZ = this.app.physics.z;
    });
    bindMapBtn('map-clear-wp', () => {
      this.app.missionManager.clearCustomWaypoint(this.app.physics.x, this.app.physics.z);
      this.showToast('GPS Waypoint cleared.', 'info');
    });

    // Company tabs
    document.querySelectorAll('[data-company-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('[data-company-tab]').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        this.renderCompanyModal(tab.dataset.companyTab);
      });
    });
  }

  openModal(name) {
    if (this.activeModal === name) {
      this.closeModals();
      return;
    }
    this.closeModals();
    this.activeModal = name;
    const modal = document.getElementById(`modal-${name}`);
    if (modal) modal.classList.add('open');

    if (name === 'jobs') this.renderJobsModal();
    else if (name === 'company') {
      const activeTab = document.querySelector('[data-company-tab].active')?.dataset.companyTab || 'fleet';
      this.renderCompanyModal(activeTab);
    } else if (name === 'settings') this.renderSettingsModal();
    else if (name === 'map') {
      this.app.mapSystem.isOpen = true;
      this.app.mapSystem.panX = this.app.physics.x;
      this.app.mapSystem.panZ = this.app.physics.z;
    }
  }

  closeModals() {
    this.activeModal = null;
    document.querySelectorAll('.modal-overlay').forEach((m) => m.classList.remove('open'));
    this.app.mapSystem.isOpen = false;
  }

  showToast(msg, type = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      el.classList.remove('show');
    }, 3600);
  }

  renderJobsModal() {
    const list = document.getElementById('jobs-list');
    if (!list) return;

    const freeModeBanner = document.getElementById('free-drive-toggle-btn');
    if (freeModeBanner) {
      freeModeBanner.textContent = this.app.state.settings.freeDriveMode ? 'Free Drive Mode: ON (Click to disable)' : 'Free Drive Mode: OFF';
      freeModeBanner.onclick = () => {
        this.app.state.settings.freeDriveMode = !this.app.state.settings.freeDriveMode;
        if (this.app.state.settings.freeDriveMode && this.app.missionManager.activeJob) {
          this.app.missionManager.cancelJob(this.app.physics, this.app.truckModel, this.app.trailerModel);
        }
        SaveSystem.save(this.app.state);
        this.renderJobsModal();
      };
    }

    const refreshBtn = document.getElementById('btn-refresh-jobs');
    if (refreshBtn) {
      refreshBtn.onclick = () => {
        this.app.missionManager.refreshJobs(this.app.truckSpec, this.app.trailerSpec);
        this.renderJobsModal();
      };
    }

    list.innerHTML = '';
    for (const job of this.app.missionManager.availableJobs) {
      const card = document.createElement('div');
      card.className = 'card-item';
      const reqText = job.cargo.trailerStyles.join(' / ').toUpperCase();
      card.innerHTML = `
        <div class="card-head">
          <strong>${job.cargo.name}</strong>
          <span class="badge cash">$${job.reward.toLocaleString()}</span>
        </div>
        <div class="card-meta">
          <span>Route: <b>${job.fromLoc.name}</b> → <b>${job.toLoc.name}</b></span>
          <span>Distance: ${job.distKm} km • Weight: ${(job.cargo.weightKg / 1000).toFixed(1)}t • Needs: ${reqText}</span>
        </div>
      `;
      const btn = document.createElement('button');
      btn.className = 'btn-primary';
      btn.textContent = 'Accept Contract';
      btn.onclick = () => {
        this.app.state.settings.freeDriveMode = false;
        const ok = this.app.missionManager.acceptJob(
          job,
          this.app.truckSpec,
          this.app.trailerSpec,
          this.app.physics,
          this.app.truckModel,
          this.app.trailerModel,
          (m, t) => this.showToast(m, t)
        );
        if (ok) this.closeModals();
      };
      card.appendChild(btn);
      list.appendChild(card);
    }
  }

  renderCompanyModal(tab = 'fleet') {
    const body = document.getElementById('company-body');
    const summary = document.getElementById('company-summary');
    if (!body) return;

    const st = this.app.state;
    if (summary) {
      summary.innerHTML = `
        <span>🏢 <b>${st.companyName}</b> (Lv.${st.level})</span>
        <span>💵 <b>$${st.cash.toLocaleString()}</b></span>
        <span>🚚 Fleet: ${st.ownedTrucks.length}/${TRUCKS.length}</span>
        <span>👨‍✈️ AI Drivers: ${st.hiredDrivers.length}/${this.app.companyManager.getMaxDriverSlots()}</span>
        <span>🗺️ Secrets: ${st.discoveredHidden.length}/${HIDDEN_LOCATIONS.length}</span>
      `;
    }

    body.innerHTML = '';

    if (tab === 'fleet') {
      const h1 = document.createElement('h3');
      h1.textContent = 'Truck Dealership & Active Fleet';
      body.appendChild(h1);

      for (const tr of TRUCKS) {
        const owned = st.ownedTrucks.includes(tr.id);
        const active = st.activeTruckId === tr.id;
        const card = document.createElement('div');
        card.className = `card-item ${active ? 'selected' : ''}`;
        card.innerHTML = `
          <div class="card-head">
            <strong>${tr.name}</strong>
            <span class="badge">${owned ? (active ? 'ACTIVE' : 'OWNED') : '$' + tr.price.toLocaleString()}</span>
          </div>
          <div class="card-meta">
            <span>${tr.type} • ${tr.powerHP} HP • Offroad ${Math.round(tr.offroadRating * 100)}% • Tank ${tr.fuelCapacity}L</span>
            <span>${tr.description}</span>
          </div>
        `;
        const btn = document.createElement('button');
        btn.className = active ? 'btn-secondary' : 'btn-primary';
        btn.textContent = active ? 'Currently Driving' : owned ? 'Drive This Truck' : `Buy ($${tr.price.toLocaleString()})`;
        btn.disabled = active;
        btn.onclick = () => {
          const res = owned ? this.app.companyManager.selectTruck(tr.id) : this.app.companyManager.buyTruck(tr.id);
          this.showToast(res.msg, res.ok ? 'success' : 'warn');
          if (res.ok) {
            this.app.rebuildPlayerVehicles();
            SaveSystem.save(this.app.state);
            this.renderCompanyModal('fleet');
          }
        };
        card.appendChild(btn);
        body.appendChild(card);
      }

      const h2 = document.createElement('h3');
      h2.textContent = 'Semi-Trailers';
      body.appendChild(h2);

      for (const trl of TRAILERS) {
        const owned = st.ownedTrailers.includes(trl.id);
        const active = st.activeTrailerId === trl.id;
        const card = document.createElement('div');
        card.className = `card-item ${active ? 'selected' : ''}`;
        card.innerHTML = `
          <div class="card-head">
            <strong>${trl.name}</strong>
            <span class="badge">${owned ? (active ? 'HOOKED' : 'OWNED') : '$' + trl.price.toLocaleString()}</span>
          </div>
          <div class="card-meta">
            <span>${trl.description}</span>
          </div>
        `;
        const btn = document.createElement('button');
        btn.className = active ? 'btn-secondary' : 'btn-primary';
        btn.textContent = active ? 'Active Trailer' : owned ? 'Select Trailer' : `Buy ($${trl.price.toLocaleString()})`;
        btn.disabled = active;
        btn.onclick = () => {
          const res = owned ? this.app.companyManager.selectTrailer(trl.id) : this.app.companyManager.buyTrailer(trl.id);
          this.showToast(res.msg, res.ok ? 'success' : 'warn');
          if (res.ok) {
            this.app.rebuildPlayerVehicles();
            SaveSystem.save(this.app.state);
            this.renderCompanyModal('fleet');
          }
        };
        card.appendChild(btn);
        body.appendChild(card);
      }
    } else if (tab === 'custom') {
      const cfg = st.truckConfigs[st.activeTruckId];
      const trlCfg = st.trailerConfigs[st.activeTrailerId];

      const wrap = document.createElement('div');
      wrap.className = 'custom-grid';
      wrap.innerHTML = `
        <div class="card-item">
          <strong>Truck Paint & License Plate (${this.app.truckSpec.name})</strong>
          <div class="swatch-row" id="truck-swatches"></div>
          <div class="row-gap">
            <label>Custom Color: <input type="color" id="truck-color-picker" value="${cfg.color}"></label>
            <label>License Plate: <input type="text" id="truck-plate-input" maxlength="9" value="${cfg.plate}"></label>
            <button class="btn-primary" id="btn-apply-plate">Apply Plate</button>
          </div>
        </div>
        <div class="card-item">
          <strong>Trailer Paint & Plate (${this.app.trailerSpec.name})</strong>
          <div class="swatch-row" id="trailer-swatches"></div>
          <div class="row-gap">
            <label>Custom Color: <input type="color" id="trailer-color-picker" value="${trlCfg.color}"></label>
            <label>Trailer Plate: <input type="text" id="trailer-plate-input" maxlength="9" value="${trlCfg.plate}"></label>
            <button class="btn-primary" id="btn-apply-trl-plate">Apply Plate</button>
          </div>
        </div>
      `;
      body.appendChild(wrap);

      // Paint swatches
      const addSwatches = (containerId, onPick) => {
        const row = wrap.querySelector(containerId);
        for (const hex of PAINT_PRESETS) {
          const sw = document.createElement('button');
          sw.className = 'swatch';
          sw.style.background = hex;
          sw.onclick = () => onPick(hex);
          row.appendChild(sw);
        }
      };
      addSwatches('#truck-swatches', (hex) => {
        cfg.color = hex;
        this.app.truckModel.setColor(hex);
        SaveSystem.save(st);
      });
      addSwatches('#trailer-swatches', (hex) => {
        trlCfg.color = hex;
        this.app.trailerModel.setColor(hex);
        SaveSystem.save(st);
      });

      wrap.querySelector('#truck-color-picker').oninput = (e) => {
        cfg.color = e.target.value;
        this.app.truckModel.setColor(cfg.color);
        SaveSystem.save(st);
      };
      wrap.querySelector('#trailer-color-picker').oninput = (e) => {
        trlCfg.color = e.target.value;
        this.app.trailerModel.setColor(trlCfg.color);
        SaveSystem.save(st);
      };
      wrap.querySelector('#btn-apply-plate').onclick = () => {
        cfg.plate = wrap.querySelector('#truck-plate-input').value.toUpperCase() || 'TITAN-01';
        this.app.texFactory.updateLicensePlateTexture(this.app.truckModel.plateTex, cfg.plate);
        SaveSystem.save(st);
        this.showToast(`Truck plate updated to ${cfg.plate}`, 'success');
      };
      wrap.querySelector('#btn-apply-trl-plate').onclick = () => {
        trlCfg.plate = wrap.querySelector('#trailer-plate-input').value.toUpperCase() || 'TRL-01';
        this.app.texFactory.updateLicensePlateTexture(this.app.trailerModel.plateTex, trlCfg.plate);
        SaveSystem.save(st);
        this.showToast(`Trailer plate updated to ${trlCfg.plate}`, 'success');
      };

      // Performance Upgrades
      const upgTitle = document.createElement('h3');
      upgTitle.textContent = 'Performance Upgrades';
      body.appendChild(upgTitle);

      for (const cat of ['engine', 'tires', 'tank']) {
        for (const opt of UPGRADES[cat]) {
          if (opt.level === 0) continue;
          const installed = (cfg[cat] || 0) >= opt.level;
          const card = document.createElement('div');
          card.className = 'card-item';
          card.innerHTML = `
            <div class="card-head">
              <strong>${cat.toUpperCase()}: ${opt.name}</strong>
              <span class="badge">${installed ? 'INSTALLED' : '$' + opt.price.toLocaleString()}</span>
            </div>
          `;
          const btn = document.createElement('button');
          btn.className = installed ? 'btn-secondary' : 'btn-primary';
          btn.textContent = installed ? 'Equipped' : `Install ($${opt.price.toLocaleString()})`;
          btn.disabled = installed;
          btn.onclick = () => {
            const res = this.app.companyManager.buyUpgrade(st.activeTruckId, cat, opt.level);
            this.showToast(res.msg, res.ok ? 'success' : 'warn');
            if (res.ok) {
              this.app.physics.configure(this.app.truckSpec, this.app.trailerSpec, cfg, null);
              SaveSystem.save(st);
              this.renderCompanyModal('custom');
            }
          };
          card.appendChild(btn);
          body.appendChild(card);
        }
      }
    } else if (tab === 'empire') {
      const gh = document.createElement('h3');
      gh.textContent = 'Garages (Fast Travel & Driver Capacity)';
      body.appendChild(gh);

      for (const loc of LOCATIONS.filter((l) => l.hasGarage)) {
        const owned = st.ownedGarages.includes(loc.id);
        const card = document.createElement('div');
        card.className = 'card-item';
        card.innerHTML = `
          <div class="card-head">
            <strong>${loc.name} Garage</strong>
            <span class="badge">${owned ? 'OWNED' : '$' + loc.garagePrice.toLocaleString()}</span>
          </div>
          <div class="card-meta"><span>+2 AI Driver Slots • Instant Fast Travel on World Map</span></div>
        `;
        const btn = document.createElement('button');
        btn.className = owned ? 'btn-secondary' : 'btn-primary';
        btn.textContent = owned ? 'Fast Travel Here' : `Buy Garage ($${loc.garagePrice.toLocaleString()})`;
        btn.onclick = () => {
          if (owned) {
            this.app.fastTravelTo(loc);
            this.closeModals();
          } else {
            const res = this.app.companyManager.buyGarage(loc.id);
            this.showToast(res.msg, res.ok ? 'success' : 'warn');
            if (res.ok) {
              SaveSystem.save(st);
              this.renderCompanyModal('empire');
            }
          }
        };
        card.appendChild(btn);
        body.appendChild(card);
      }

      const dh = document.createElement('h3');
      dh.textContent = 'Hire AI Drivers (Autonomous Passive Income)';
      body.appendChild(dh);

      for (const drv of AI_DRIVERS_POOL) {
        const hired = st.hiredDrivers.find((d) => d.id === drv.id);
        const card = document.createElement('div');
        card.className = 'card-item';
        card.innerHTML = `
          <div class="card-head">
            <strong>${drv.name} (${drv.specialty})</strong>
            <span class="badge">${hired ? `ACTIVE (${hired.runsCompleted} runs)` : '$' + drv.hireCost.toLocaleString()}</span>
          </div>
          <div class="card-meta">
            <span>Skill Multiplier: ${drv.skill}x${hired ? ` • Earned: $${hired.totalEarned.toLocaleString()}` : ''}</span>
          </div>
        `;
        if (!hired) {
          const btn = document.createElement('button');
          btn.className = 'btn-primary';
          btn.textContent = `Hire ($${drv.hireCost.toLocaleString()})`;
          btn.onclick = () => {
            const res = this.app.companyManager.hireDriver(drv.id);
            this.showToast(res.msg, res.ok ? 'success' : 'warn');
            if (res.ok) {
              SaveSystem.save(st);
              this.renderCompanyModal('empire');
            }
          };
          card.appendChild(btn);
        }
        body.appendChild(card);
      }
    }
  }

  renderSettingsModal() {
    const body = document.getElementById('settings-body');
    if (!body) return;
    const st = this.app.state;

    body.innerHTML = `
      <div class="settings-section">
        <h3>Graphics & Performance (Android & Desktop)</h3>
        <div class="btn-row" id="quality-btns"></div>
        <label class="slider-row">Render Distance: <span id="rd-val">${st.settings.renderDistance}m</span>
          <input type="range" id="slider-render-dist" min="350" max="1550" step="50" value="${st.settings.renderDistance}">
        </label>
        <label class="check-row"><input type="checkbox" id="chk-fps" ${st.settings.showFPS ? 'checked' : ''}> Show Live FPS Counter</label>
      </div>

      <div class="settings-section">
        <h3>Controls & Steering</h3>
        <div class="btn-row" id="steer-btns"></div>
        <label class="slider-row">Steering Sensitivity: <span id="sens-val">${st.settings.sensitivity.toFixed(1)}x</span>
          <input type="range" id="slider-sens" min="0.5" max="1.8" step="0.1" value="${st.settings.sensitivity}">
        </label>
        <label class="slider-row">Master Audio Volume: <span id="vol-val">${Math.round(st.settings.soundVolume * 100)}%</span>
          <input type="range" id="slider-vol" min="0" max="1" step="0.05" value="${st.settings.soundVolume}">
        </label>
      </div>

      <div class="settings-section">
        <h3>Dynamic Weather & Time of Day</h3>
        <div class="btn-row" id="weather-btns"></div>
        <label class="slider-row">Time of Day: <span id="tod-val">${this._formatTime(st.worldState.timeOfDay)}</span>
          <input type="range" id="slider-tod" min="0" max="23.9" step="0.25" value="${st.worldState.timeOfDay}">
        </label>
        <label class="check-row"><input type="checkbox" id="chk-autoweather" ${st.worldState.autoWeather ? 'checked' : ''}> Dynamic Automatic Weather</label>
      </div>

      <div class="settings-section">
        <h3>Save & Reset Progress</h3>
        <div class="btn-row">
          <button class="btn-primary" id="btn-save-now">Save Game Now</button>
          <button class="btn-secondary" id="btn-reset-save">Reset Career</button>
        </div>
      </div>
    `;

    // Quality buttons
    const qRow = body.querySelector('#quality-btns');
    for (const qKey of Object.keys(QUALITY_PRESETS)) {
      const b = document.createElement('button');
      b.className = st.settings.quality === qKey ? 'btn-primary' : 'btn-secondary';
      b.textContent = qKey;
      b.onclick = () => {
        this.app.applyQualityPreset(qKey);
        this.renderSettingsModal();
      };
      qRow.appendChild(b);
    }

    // Steering mode buttons
    const sRow = body.querySelector('#steer-btns');
    for (const [mode, label] of [['wheel', '🎡 Steering Wheel'], ['buttons', '⬅➡ Touch Buttons'], ['tilt', '📱 Tilt Gyro']]) {
      const b = document.createElement('button');
      b.className = st.settings.steeringMode === mode ? 'btn-primary' : 'btn-secondary';
      b.textContent = label;
      b.onclick = () => {
        st.settings.steeringMode = mode;
        this.app.controls.setMode(mode);
        SaveSystem.save(st);
        this.renderSettingsModal();
      };
      sRow.appendChild(b);
    }

    // Weather buttons
    const wRow = body.querySelector('#weather-btns');
    for (const [w, lbl] of [['clear', '☀️ Clear'], ['fog', '🌫 Fog'], ['rain', '🌧 Rain'], ['storm', '⛈ Storm'], ['snow', '❄ Snow']]) {
      const b = document.createElement('button');
      b.className = st.worldState.weather === w ? 'btn-primary' : 'btn-secondary';
      b.textContent = lbl;
      b.onclick = () => {
        st.worldState.weather = w;
        st.worldState.autoWeather = false;
        this.renderSettingsModal();
      };
      wRow.appendChild(b);
    }

    body.querySelector('#slider-render-dist').oninput = (e) => {
      st.settings.renderDistance = Number(e.target.value);
      body.querySelector('#rd-val').textContent = `${st.settings.renderDistance}m`;
      this.app.camera.far = st.settings.renderDistance + 800;
      this.app.camera.updateProjectionMatrix();
      SaveSystem.save(st);
    };

    body.querySelector('#chk-fps').onchange = (e) => {
      st.settings.showFPS = e.target.checked;
      document.getElementById('fps-pill').style.display = st.settings.showFPS ? 'inline-flex' : 'none';
      SaveSystem.save(st);
    };

    body.querySelector('#slider-sens').oninput = (e) => {
      st.settings.sensitivity = Number(e.target.value);
      this.app.controls.sensitivity = st.settings.sensitivity;
      body.querySelector('#sens-val').textContent = `${st.settings.sensitivity.toFixed(1)}x`;
      SaveSystem.save(st);
    };

    body.querySelector('#slider-vol').oninput = (e) => {
      st.settings.soundVolume = Number(e.target.value);
      this.app.soundEngine.setVolume(st.settings.soundVolume);
      body.querySelector('#vol-val').textContent = `${Math.round(st.settings.soundVolume * 100)}%`;
      SaveSystem.save(st);
    };

    body.querySelector('#slider-tod').oninput = (e) => {
      st.worldState.timeOfDay = Number(e.target.value);
      body.querySelector('#tod-val').textContent = this._formatTime(st.worldState.timeOfDay);
    };

    body.querySelector('#chk-autoweather').onchange = (e) => {
      st.worldState.autoWeather = e.target.checked;
    };

    body.querySelector('#btn-save-now').onclick = () => {
      this.app.syncVehicleToSave();
      SaveSystem.save(st);
      this.showToast('Game progress saved!', 'success');
    };

    body.querySelector('#btn-reset-save').onclick = () => {
      if (confirm('Reset all money, trucks, garages, and discoveries?')) {
        SaveSystem.reset();
        location.reload();
      }
    };
  }

  _formatTime(h) {
    const hh = Math.floor(h) % 24;
    const mm = Math.floor((h - Math.floor(h)) * 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }

  updateHUD(fps, nearestStation) {
    const p = this.app.physics;
    const st = this.app.state;

    document.getElementById('hud-speed').textContent = Math.round(Math.abs(p.speed) * 3.6);
    document.getElementById('hud-gear').textContent = p.getGearLabel();
    document.getElementById('hud-cash').textContent = `$${st.cash.toLocaleString()}`;
    document.getElementById('hud-time').textContent = `${this._formatTime(st.worldState.timeOfDay)} • ${st.worldState.weather.toUpperCase()}`;
    document.getElementById('hud-surface').textContent = p.currentSurface.toUpperCase();

    const fuelPct = Math.max(0, Math.min(100, (p.fuel / p.maxFuel) * 100));
    document.getElementById('bar-fuel').style.width = `${fuelPct}%`;
    document.getElementById('bar-health').style.width = `${Math.max(0, p.health)}%`;
    document.getElementById('bar-clean').style.width = `${Math.round((1 - p.dirt) * 100)}%`;

    if (st.settings.showFPS) {
      document.getElementById('fps-pill').textContent = `${Math.round(fps)} FPS`;
    }

    // Active Mission Banner
    const mBanner = document.getElementById('mission-banner');
    const job = this.app.missionManager.activeJob;
    if (job) {
      mBanner.style.display = 'flex';
      const dist = Math.hypot(job.bayX - p.x, job.bayZ - p.z);
      const prog = this.app.missionManager.parkingProgress;
      document.getElementById('mission-text').textContent =
        job.stage === 'pickup'
          ? `📦 Pick up ${job.cargo.name} at ${job.fromLoc.name} (${(dist / 1000).toFixed(2)} km)`
          : `🏁 Deliver to ${job.toLoc.name} (${(dist / 1000).toFixed(2)} km) — $${job.reward.toLocaleString()}`;
      document.getElementById('parking-bar').style.width = `${Math.round(prog * 100)}%`;
    } else {
      mBanner.style.display = 'none';
    }

    // Station Action Prompt
    const stBtn = document.getElementById('btn-station-action');
    if (nearestStation) {
      stBtn.style.display = 'flex';
      if (nearestStation.type === 'fuel') stBtn.textContent = '⛽ Refuel Tank ($2/L)';
      else if (nearestStation.type === 'repair') stBtn.textContent = '🔧 Repair & Customize';
      else if (nearestStation.type === 'wash') stBtn.textContent = '🚿 Wash Truck ($75)';
      else if (nearestStation.type === 'garage') stBtn.textContent = '🏢 Open Garage / Fleet';
      else if (nearestStation.type === 'cargo') stBtn.textContent = '📦 Open Cargo Contracts';
    } else if (p.fuel <= 1) {
      stBtn.style.display = 'flex';
      stBtn.textContent = '⛽ Emergency Roadside Fuel ($250)';
    } else {
      stBtn.style.display = 'none';
    }

    // Toggle button active states
    document.getElementById('btn-lights')?.classList.toggle('on', p.headlights);
    document.getElementById('btn-highbeam')?.classList.toggle('on', p.highBeams);
    document.getElementById('btn-wipers')?.classList.toggle('on', p.wipersOn);
    document.getElementById('btn-handbrake')?.classList.toggle('on', p.handbrake);
    document.getElementById('btn-cruise')?.classList.toggle('on', p.cruiseControl);
    document.getElementById('btn-engine')?.classList.toggle('on', p.engineOn);
    document.getElementById('btn-hitch')?.classList.toggle('on', p.trailerAttached);
    document.getElementById('btn-ind-left')?.classList.toggle('on', p.leftSignal && p.signalBlink);
    document.getElementById('btn-ind-right')?.classList.toggle('on', p.rightSignal && p.signalBlink);
    document.getElementById('btn-hazard')?.classList.toggle('on', p.hazards && p.signalBlink);
  }
}
