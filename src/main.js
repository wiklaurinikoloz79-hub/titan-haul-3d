import * as THREE from 'three';
import { LOCATIONS, QUALITY_PRESETS, TRAILERS, TRUCKS } from './data/Catalog.js';
import { SaveSystem } from './core/SaveSystem.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { TextureFactory } from './graphics/TextureFactory.js';
import { RoadNetwork } from './world/RoadNetwork.js';
import { Terrain } from './world/Terrain.js';
import { Environment } from './world/Environment.js';
import { TrafficManager } from './world/TrafficManager.js';
import { TruckBuilder } from './vehicles/TruckModels.js';
import { VehiclePhysics } from './vehicles/VehiclePhysics.js';
import { MissionManager } from './gameplay/MissionManager.js';
import { CompanyManager } from './gameplay/CompanyManager.js';
import { MapSystem } from './ui/MapSystem.js';
import { Controls } from './ui/Controls.js';
import { UIManager } from './ui/UIManager.js';

class TitanHaulGame {
  constructor() {
    this.state = SaveSystem.load();
    this.soundEngine = new SoundEngine();
    this.soundEngine.setVolume(this.state.settings.soundVolume);

    this.canvas = document.getElementById('game-canvas');
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 2200);

    // Rear-view Wing Mirror Cameras & RenderTargets
    this.mirrorCamL = new THREE.PerspectiveCamera(50, 0.65, 0.5, 280);
    this.mirrorCamR = new THREE.PerspectiveCamera(50, 0.65, 0.5, 280);
    this.mirrorRT_L = new THREE.WebGLRenderTarget(256, 256);
    this.mirrorRT_R = new THREE.WebGLRenderTarget(256, 256);
    this.mirrorFrameCounter = 0;

    // Build Core World Systems
    this.texFactory = new TextureFactory();
    this.roadNetwork = new RoadNetwork();
    this.terrain = new Terrain(this.roadNetwork, this.texFactory);
    this.scene.add(this.terrain.group);

    this.environment = new Environment(this.scene, this.terrain, this.roadNetwork, this.texFactory, this.soundEngine);
    this.trafficManager = new TrafficManager(this.scene, this.roadNetwork, this.terrain);

    // Vehicles
    this.truckBuilder = new TruckBuilder(this.texFactory);
    this.physics = new VehiclePhysics(this.terrain, this.roadNetwork, this.trafficManager, this.soundEngine);
    this.truckSpec = null;
    this.trailerSpec = null;
    this.truckModel = null;
    this.trailerModel = null;

    // Gameplay & UI
    this.missionManager = new MissionManager(this.scene, this.terrain, this.roadNetwork, this.soundEngine);
    this.companyManager = new CompanyManager(this.state, this.soundEngine);
    this.mapSystem = new MapSystem(this.roadNetwork, this.terrain, this.missionManager);

    this.controls = new Controls({
      onUserInteract: () => this.soundEngine.init(),
      onToggleHandbrake: () => this.toggleHandbrake(),
      onToggleLights: () => this.toggleLights(),
      onToggleHighBeams: () => this.toggleHighBeams(),
      onToggleIndicator: (dir) => this.toggleIndicator(dir),
      onToggleWipers: () => this.toggleWipers(),
      onToggleHitch: () => this.toggleHitch(),
      onCycleCamera: () => this.cycleCamera(),
      onToggleCruise: () => this.toggleCruise(),
      onToggleEngine: () => this.toggleEngine(),
      onHorn: (active) => this.soundEngine.setHorn(active),
      onToggleModal: (m) => this.ui.openModal(m),
      onStationAction: () => this.executeStationAction(),
      isFreeCam: () => this.cameraMode === 3,
    });

    this.ui = new UIManager(this);

    // Camera state
    this.cameraMode = this.state.settings.cameraMode ?? 1; // 0: Cockpit, 1: Chase, 2: Hood, 3: Free Drone
    this.camCurrentPos = new THREE.Vector3(0, 12, 900);
    this.camCurrentLook = new THREE.Vector3(0, 6, 920);
    this.freeCamDist = 18;

    // Timers & counters
    this.lastTime = performance.now();
    this.fps = 60;
    this.dashUpdateTimer = 0;
    this.gpsUpdateTimer = 0;
    this.autoSaveTimer = 0;
    this.weatherTimer = 45;
    this.nearestStation = null;

    this.rebuildPlayerVehicles(true);
    this.applyQualityPreset(this.state.settings.quality || 'HIGH', false);
    this.controls.setMode(this.state.settings.steeringMode || 'wheel');
    this.controls.sensitivity = this.state.settings.sensitivity || 1.0;

    this._bindResizeAndStart();
    requestAnimationFrame((t) => this._loop(t));
  }

  _bindResizeAndStart() {
    const onResize = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', onResize);
    onResize();

    const startBtn = document.getElementById('btn-start-drive');
    const splash = document.getElementById('splash-screen');
    if (startBtn && splash) {
      startBtn.addEventListener('click', () => {
        this.soundEngine.init();
        splash.classList.add('hidden');
        this.ui.showToast(`Welcome to ${this.state.companyName}! Explore freely or open Jobs.`, 'success');
      });
    }
  }

  rebuildPlayerVehicles(useSavedPos = false) {
    if (this.truckModel) {
      this.scene.remove(this.truckModel.root);
    }
    if (this.trailerModel) {
      this.scene.remove(this.trailerModel.root);
    }

    this.truckSpec = TRUCKS.find((t) => t.id === this.state.activeTruckId) || TRUCKS[0];
    this.trailerSpec = TRAILERS.find((t) => t.id === this.state.activeTrailerId) || TRAILERS[0];

    const tCfg = this.state.truckConfigs[this.truckSpec.id] || {};
    const trlCfg = this.state.trailerConfigs[this.trailerSpec.id] || {};

    this.truckModel = this.truckBuilder.buildTruck(this.truckSpec, tCfg);
    this.trailerModel = this.truckBuilder.buildTrailer(this.trailerSpec, trlCfg);
    this.scene.add(this.truckModel.root);
    this.scene.add(this.trailerModel.root);

    this.physics.configure(
      this.truckSpec,
      this.trailerSpec,
      tCfg,
      useSavedPos ? this.state.vehicleState : null
    );
    this.missionManager.refreshJobs(this.truckSpec, this.trailerSpec);
  }

  applyQualityPreset(qualityKey, save = true) {
    const q = QUALITY_PRESETS[qualityKey] || QUALITY_PRESETS.HIGH;
    this.state.settings.quality = qualityKey;
    this.state.settings.renderDistance = q.renderDistance;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.environment.sunLight.castShadow = q.shadows;
    if (q.shadows) {
      this.environment.sunLight.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      if (this.environment.sunLight.shadow.map) {
        this.environment.sunLight.shadow.map.dispose();
        this.environment.sunLight.shadow.map = null;
      }
    }

    this.camera.far = q.renderDistance + 800;
    this.camera.updateProjectionMatrix();

    if (q.liveMirrors && q.mirrorSize) {
      this.mirrorRT_L.setSize(q.mirrorSize, q.mirrorSize);
      this.mirrorRT_R.setSize(q.mirrorSize, q.mirrorSize);
    }

    this.environment.rebuildFoliage(q.foliageDensity);
    this.environment.setPrecipitationCount(q.weatherParticles);
    this.trafficManager.setCounts(q.trafficCount, q.pedestrianCount);

    document.getElementById('fps-pill').style.display = this.state.settings.showFPS ? 'inline-flex' : 'none';
    if (save) {
      SaveSystem.save(this.state);
      this.ui.showToast(`Graphics set to ${qualityKey}`, 'info');
    }
  }

  // Vehicle Actions
  toggleHandbrake() {
    this.physics.handbrake = !this.physics.handbrake;
    this.soundEngine.playAirBrake();
  }
  toggleLights() { this.physics.headlights = !this.physics.headlights; }
  toggleHighBeams() {
    this.physics.highBeams = !this.physics.highBeams;
    if (this.physics.highBeams) this.physics.headlights = true;
  }
  toggleIndicator(dir) {
    if (dir === 'hazard') {
      this.physics.hazards = !this.physics.hazards;
      this.physics.leftSignal = false;
      this.physics.rightSignal = false;
    } else if (dir === 'left') {
      this.physics.leftSignal = !this.physics.leftSignal;
      this.physics.rightSignal = false;
      this.physics.hazards = false;
    } else {
      this.physics.rightSignal = !this.physics.rightSignal;
      this.physics.leftSignal = false;
      this.physics.hazards = false;
    }
  }
  toggleWipers() { this.physics.wipersOn = !this.physics.wipersOn; }
  toggleEngine() {
    if (this.physics.fuel <= 0) {
      this.ui.showToast('Out of diesel! Use Emergency Refuel.', 'warn');
      return;
    }
    this.physics.engineOn = !this.physics.engineOn;
    this.ui.showToast(this.physics.engineOn ? 'Engine Started' : 'Engine Shut Off', 'info');
  }
  toggleCruise() {
    if (this.physics.speed * 3.6 < 15) {
      this.ui.showToast('Cruise Control requires > 15 km/h', 'warn');
      return;
    }
    this.physics.cruiseControl = !this.physics.cruiseControl;
    this.physics.cruiseSpeedMs = this.physics.speed;
    this.ui.showToast(
      this.physics.cruiseControl ? `Cruise Set: ${Math.round(this.physics.cruiseSpeedMs * 3.6)} km/h` : 'Cruise Off',
      'info'
    );
  }
  toggleHitch() {
    const res = this.physics.toggleTrailerHitch();
    this.ui.showToast(res.msg, res.ok ? 'success' : 'warn');
  }

  cycleCamera() {
    this.cameraMode = (this.cameraMode + 1) % 4;
    this.state.settings.cameraMode = this.cameraMode;
    this.controls.camYawOffset = 0;
    this.controls.camPitchOffset = 0;
    const names = ['First-Person Cockpit', 'Third-Person Chase', 'Hood / Bumper Cam', 'Free Drone Camera'];
    document.getElementById('btn-cam').textContent = `📷 ${['Cab', 'Chase', 'Hood', 'Free'][this.cameraMode]}`;
    this.ui.showToast(`Camera: ${names[this.cameraMode]}`, 'info');
  }

  fastTravelTo(loc) {
    this.physics.x = loc.x - 18;
    this.physics.z = loc.z + 18;
    this.physics.y = this.terrain.getHeightAt(this.physics.x, this.physics.z);
    this.physics.speed = 0;
    this.physics.yaw = 0;
    if (this.physics.trailerAttached) {
      this.physics.trailerYaw = 0;
      this.physics._snapTrailerToHitch();
    }
    this.missionManager.recomputeGPS(this.physics.x, this.physics.z);
    this.ui.showToast(`Fast-traveled to ${loc.name}`, 'success');
  }

  executeStationAction() {
    const p = this.physics;
    if (p.fuel <= 1 && !this.nearestStation) {
      if (this.state.cash >= 250) {
        this.state.cash -= 250;
        p.fuel = Math.min(p.maxFuel, 120);
        p.engineOn = true;
        this.soundEngine.playSuccess();
        this.ui.showToast('Roadside assistance added 120L diesel (-$250)', 'success');
      }
      return;
    }

    if (!this.nearestStation) return;
    const st = this.nearestStation;

    if (st.type === 'fuel') {
      const needed = Math.max(0, p.maxFuel - p.fuel);
      if (needed < 2) { this.ui.showToast('Fuel tank is already full!', 'info'); return; }
      const cost = Math.round(needed * 2);
      const affordableL = this.state.cash >= cost ? needed : Math.floor(this.state.cash / 2);
      if (affordableL <= 0) { this.ui.showToast('Not enough cash for fuel!', 'warn'); return; }
      const paid = Math.round(affordableL * 2);
      this.state.cash -= paid;
      p.fuel += affordableL;
      p.engineOn = true;
      this.soundEngine.playSuccess();
      this.ui.showToast(`Refueled ${Math.round(affordableL)}L for $${paid.toLocaleString()}`, 'success');
    } else if (st.type === 'wash') {
      if (p.dirt < 0.05) { this.ui.showToast('Truck is already spotless!', 'info'); return; }
      if (this.state.cash < 75) { this.ui.showToast('Need $75 for Truck Wash!', 'warn'); return; }
      this.state.cash -= 75;
      p.dirt = 0;
      this.soundEngine.playSuccess();
      this.ui.showToast('Truck & Trailer washed sparkling clean! (-$75)', 'success');
    } else if (st.type === 'repair') {
      if (p.health < 99) {
        const dmgCost = Math.round((100 - p.health) * 18);
        if (this.state.cash >= dmgCost) {
          this.state.cash -= dmgCost;
          p.health = 100;
          this.soundEngine.playSuccess();
          this.ui.showToast(`Full mechanical repair complete (-$${dmgCost})`, 'success');
        } else {
          this.ui.showToast(`Need $${dmgCost} to repair`, 'warn');
        }
      }
      this.ui.openModal('company');
      document.querySelector('[data-company-tab="custom"]')?.click();
    } else if (st.type === 'garage') {
      this.ui.openModal('company');
    } else if (st.type === 'cargo') {
      this.ui.openModal('jobs');
    }
    this.syncVehicleToSave();
    SaveSystem.save(this.state);
  }

  syncVehicleToSave() {
    this.state.vehicleState = {
      x: this.physics.x,
      z: this.physics.z,
      yaw: this.physics.yaw,
      fuel: this.physics.fuel,
      health: this.physics.health,
      dirt: this.physics.dirt,
      trailerAttached: this.physics.trailerAttached,
    };
  }

  _updateCamera(dt) {
    const p = this.physics;
    const shakeX = (Math.random() - 0.5) * p.shakeIntensity * 0.6;
    const shakeY = (Math.random() - 0.5) * p.shakeIntensity * 0.6;

    if (this.cameraMode === 0 && this.truckModel) {
      // First-Person Interior Cockpit Camera
      const worldEye = new THREE.Vector3();
      this.truckModel.interiorCamAnchor.getWorldPosition(worldEye);
      this.camera.position.copy(worldEye);
      this.camera.position.x += shakeX;
      this.camera.position.y += shakeY;

      const lookYaw = p.yaw + this.controls.camYawOffset;
      const lookPitch = p.pitch - 0.05 - this.controls.camPitchOffset;
      const lookTarget = new THREE.Vector3(
        worldEye.x + Math.sin(lookYaw) * 20,
        worldEye.y + Math.sin(lookPitch) * 20,
        worldEye.z + Math.cos(lookYaw) * 20
      );
      this.camera.lookAt(lookTarget);
    } else if (this.cameraMode === 1) {
      // Third-Person Smooth Chase Camera
      const dist = p.trailerAttached && this.truckSpec.canTowSemi ? 16.5 : 12.8;
      const yaw = p.yaw + this.controls.camYawOffset;
      const pitch = 0.24 + this.controls.camPitchOffset;

      const desiredPos = new THREE.Vector3(
        p.x - Math.sin(yaw) * Math.cos(pitch) * dist,
        p.y + Math.sin(pitch) * dist + 2.8,
        p.z - Math.cos(yaw) * Math.cos(pitch) * dist
      );
      const groundH = this.terrain.getHeightAt(desiredPos.x, desiredPos.z) + 1.4;
      if (desiredPos.y < groundH) desiredPos.y = groundH;

      this.camCurrentPos.lerp(desiredPos, Math.min(1, dt * 8.5));
      const desiredLook = new THREE.Vector3(
        p.x + Math.sin(p.yaw) * 4,
        p.y + 2.2,
        p.z + Math.cos(p.yaw) * 4
      );
      this.camCurrentLook.lerp(desiredLook, Math.min(1, dt * 11));

      this.camera.position.copy(this.camCurrentPos);
      this.camera.position.x += shakeX;
      this.camera.position.y += shakeY;
      this.camera.lookAt(this.camCurrentLook);
    } else if (this.cameraMode === 2) {
      // Hood / Bumper Camera
      const hx = p.x + Math.sin(p.yaw) * 3.1;
      const hz = p.z + Math.cos(p.yaw) * 3.1;
      this.camera.position.set(hx, p.y + 2.35, hz);
      this.camera.lookAt(hx + Math.sin(p.yaw) * 24, p.y + 1.9 + p.pitch * 15, hz + Math.cos(p.yaw) * 24);
    } else {
      // Free Drone Camera orbiting freely around truck
      const yaw = p.yaw + this.controls.camYawOffset;
      const pitch = Math.max(0.05, Math.min(1.1, 0.38 + this.controls.camPitchOffset));
      const desiredPos = new THREE.Vector3(
        p.x - Math.sin(yaw) * Math.cos(pitch) * 26,
        p.y + Math.sin(pitch) * 26 + 3,
        p.z - Math.cos(yaw) * Math.cos(pitch) * 26
      );
      this.camera.position.lerp(desiredPos, Math.min(1, dt * 6));
      this.camera.lookAt(p.x, p.y + 2.0, p.z);
    }
  }

  _updateMirrors() {
    const q = QUALITY_PRESETS[this.state.settings.quality || 'HIGH'];
    if (!q.liveMirrors || this.cameraMode !== 0 || !this.truckModel) {
      if (this.truckModel && this.truckModel.mirrorLeftMat.map) {
        this.truckModel.mirrorLeftMat.map = null;
        this.truckModel.mirrorLeftMat.color.set('#64748b');
        this.truckModel.mirrorLeftMat.needsUpdate = true;
        this.truckModel.mirrorRightMat.map = null;
        this.truckModel.mirrorRightMat.color.set('#64748b');
        this.truckModel.mirrorRightMat.needsUpdate = true;
      }
      return;
    }

    this.mirrorFrameCounter++;
    if (this.mirrorFrameCounter % 2 !== 0) return; // Render mirrors at 30fps for smooth Android performance!

    const p = this.physics;
    const renderSideMirror = (side, cam, rt, mat) => {
      const rightX = Math.cos(p.yaw);
      const rightZ = -Math.sin(p.yaw);
      const mx = p.x + rightX * (side * 1.48) + Math.sin(p.yaw) * 1.6;
      const mz = p.z + rightZ * (side * 1.48) + Math.cos(p.yaw) * 1.6;
      cam.position.set(mx, p.y + 2.45, mz);
      cam.lookAt(
        mx - Math.sin(p.yaw) * 22 + rightX * (side * 1.8),
        p.y + 1.7,
        mz - Math.cos(p.yaw) * 22 + rightZ * (side * 1.8)
      );

      this.renderer.setRenderTarget(rt);
      this.renderer.render(this.scene, cam);
      this.renderer.setRenderTarget(null);

      if (mat.map !== rt.texture) {
        mat.map = rt.texture;
        mat.color.set('#ffffff');
        mat.needsUpdate = true;
      }
    };

    renderSideMirror(1, this.mirrorCamL, this.mirrorRT_L, this.truckModel.mirrorLeftMat);
    renderSideMirror(-1, this.mirrorCamR, this.mirrorRT_R, this.truckModel.mirrorRightMat);
  }

  _loop(now) {
    requestAnimationFrame((t) => this._loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (dt <= 0) return;

    this.fps += (1 / dt - this.fps) * 0.08;

    // Day/Night & Automatic Weather progression
    this.state.worldState.timeOfDay = (this.state.worldState.timeOfDay + (dt * 0.055)) % 24;
    if (this.state.worldState.autoWeather) {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 50 + Math.random() * 55;
        const pool = ['clear', 'clear', 'fog', 'rain', 'storm', 'snow'];
        this.state.worldState.weather = pool[Math.floor(Math.random() * pool.length)];
        this.ui.showToast(`Weather shifted to ${this.state.worldState.weather.toUpperCase()}`, 'info');
      }
    }

    // Inputs & Physics
    this.controls.update(dt);
    this.physics.brakeVisual = this.controls.brake > 0.05;
    this.physics.update(dt, this.controls, this.state.worldState.weather, this.cameraMode === 0);
    this.physics.applyToModels(this.truckModel, this.trailerModel);

    // World, Traffic, Terrain Weather Surface
    this.roadNetwork.updateTrafficLights(dt);
    const playerPos = new THREE.Vector3(this.physics.x, this.physics.y, this.physics.z);
    const isNight = this.state.worldState.timeOfDay < 6.2 || this.state.worldState.timeOfDay > 19.2;

    this.environment.update(dt, this.state.worldState.timeOfDay, this.state.worldState.weather, playerPos);
    this.terrain.updateWeatherSurface(dt, this.state.worldState.weather);
    this.trafficManager.update(dt, playerPos, isNight);

    // Gameplay Missions & Company AI Drivers
    this.missionManager.update(
      dt,
      this.physics,
      this.truckSpec,
      this.truckModel,
      this.trailerModel,
      this.state,
      {
        onToast: (m, t) => this.ui.showToast(m, t),
        onStateChanged: () => SaveSystem.save(this.state),
      }
    );
    this.companyManager.update(dt, (m, t) => this.ui.showToast(m, t));

    // Find nearest interactive station
    this.nearestStation = null;
    for (const st of this.environment.stationMarkers) {
      if (Math.hypot(this.physics.x - st.x, this.physics.z - st.z) < st.radius) {
        this.nearestStation = st;
        break;
      }
    }

    // Live 3D Interior Dashboard & GPS Re-routing
    this.dashUpdateTimer += dt;
    if (this.dashUpdateTimer > 0.08 && this.truckModel) {
      this.dashUpdateTimer = 0;
      if (this.cameraMode === 0) {
        this.texFactory.updateDashboardTexture(this.truckModel.dashTex, {
          speedKmh: this.physics.speed * 3.6,
          rpmNorm: this.physics.rpmNorm,
          gearLabel: this.physics.getGearLabel(),
          fuelPct: this.physics.fuel / this.physics.maxFuel,
          health: this.physics.health,
          leftSignal: this.physics.leftSignal || this.physics.hazards,
          rightSignal: this.physics.rightSignal || this.physics.hazards,
          headlights: this.physics.headlights,
          trailerAttached: this.physics.trailerAttached,
          gpsTarget: this.missionManager.getGPSTarget(),
          px: this.physics.x,
          pz: this.physics.z,
          yaw: this.physics.yaw,
        });
      }
    }

    this.gpsUpdateTimer += dt;
    if (this.gpsUpdateTimer > 1.5) {
      this.gpsUpdateTimer = 0;
      if (this.missionManager.getGPSTarget()) {
        this.missionManager.recomputeGPS(this.physics.x, this.physics.z);
      }
    }

    // Periodic Auto-Save
    this.autoSaveTimer += dt;
    if (this.autoSaveTimer > 12) {
      this.autoSaveTimer = 0;
      this.state.totalDistanceKm += this.physics.distanceDrivenKm;
      this.physics.distanceDrivenKm = 0;
      this.syncVehicleToSave();
      SaveSystem.save(this.state);
    }

    // UI & Maps
    this.ui.updateHUD(this.fps, this.nearestStation);
    this.mapSystem.renderMinimap(this.physics, this.state);
    this.mapSystem.renderWorldMap(this.physics, this.state);

    // Render Mirrors & Main Scene
    this._updateCamera(dt);
    this._updateMirrors();
    this.renderer.render(this.scene, this.camera);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__titanHaul = new TitanHaulGame();
});
