import * as THREE from 'three';
import { LOCATIONS, HIDDEN_LOCATIONS, WORLD_HALF } from '../data/Catalog.js';

export class Environment {
  constructor(scene, terrain, roadNetwork, texFactory, soundEngine) {
    this.scene = scene;
    this.terrain = terrain;
    this.roadNetwork = roadNetwork;
    this.texFactory = texFactory;
    this.soundEngine = soundEngine;

    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.stationMarkers = []; // { type, locationId, name, x, y, z, radius, padMesh }
    this.trafficLightMeshes = []; // { inter, nsRed, nsGreen, ewRed, ewGreen }
    this.streetLampBulbs = [];
    this.nightWindows = [];
    this.lighthouseBeam = null;

    this.sunLight = null;
    this.hemiLight = null;
    this.skyMat = null;
    this.waterMesh = null;
    this.starsPoints = null;

    this.precipPoints = null;
    this.precipVel = null;
    this.precipCount = 1000;
    this.lightningTimer = 6;
    this.lightningFlash = 0;

    this.foliageInstanced = [];
    this.qualityFoliageDensity = 0.9;

    this._buildSkyAndLighting();
    this._buildWater();
    this._buildBridgeAndTunnel();
    this._buildSettlementsAndStations();
    this._buildHiddenLandmarks();
    this._buildTrafficLightsAndSigns();
    this._buildPrecipitation(1100);
    this.rebuildFoliage(0.9);
  }

  _buildSkyAndLighting() {
    this.hemiLight = new THREE.HemisphereLight('#b9dcff', '#3b4a30', 0.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff5e4', 1.8);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    const d = 120;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Procedural atmospheric gradient SkyDome
    const skyGeo = new THREE.SphereGeometry(2600, 32, 20);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color('#1d4ed8') },
        uHorizonColor: { value: new THREE.Color('#93c5fd') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.2) },
        uSunColor: { value: new THREE.Color('#fff3c4') },
        uNightAmount: { value: 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = position;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uNightAmount;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.55));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunDot, 42.0) * (1.0 - uNightAmount * 0.7);
          col += uSunColor * smoothstep(0.997, 0.9994, sunDot) * 1.4;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(this.skyMesh);

    // Starfield for night sky
    const starCount = 700;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.46;
      const r = 2350;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi) + 80;
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: '#ffffff', size: 5, transparent: true, opacity: 0, depthWrite: false });
    this.starsPoints = new THREE.Points(starGeo, starMat);
    this.scene.add(this.starsPoints);

    this.scene.fog = new THREE.FogExp2('#93c5fd', 0.0008);
  }

  _buildWater() {
    // Central Lake + Southern Coastal Ocean at y = 0.2
    const waterGeo = new THREE.PlaneGeometry(WORLD_HALF * 2.2, WORLD_HALF * 2.2, 48, 48);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: '#0e4d64',
      roughness: 0.12,
      metalness: 0.72,
      transparent: true,
      opacity: 0.86,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.position.y = 0.25;
    this.waterMesh.receiveShadow = true;
    this.worldGroup.add(this.waterMesh);
  }

  _buildBridgeAndTunnel() {
    // 1. Central Lake Steel Truss Bridge
    const steelMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.5, metalness: 0.7 });
    const deckMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85 });

    for (const b of this.roadNetwork.bridges) {
      const dx = b.x2 - b.x1;
      const dz = b.z2 - b.z1;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dx, dz);

      const bridgeGroup = new THREE.Group();
      bridgeGroup.position.set((b.x1 + b.x2) / 2, b.y, (b.z1 + b.z2) / 2);
      bridgeGroup.rotation.y = angle;

      // Concrete deck slab
      const deck = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.9, len + 10), deckMat);
      deck.position.y = -0.45;
      deck.receiveShadow = true;
      deck.castShadow = true;
      bridgeGroup.add(deck);

      // Guardrails & truss arches
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.3, len + 10), steelMat);
        rail.position.set(side * (b.width * 0.5 - 0.3), 0.65, 0);
        rail.castShadow = true;
        bridgeGroup.add(rail);

        const topBeam = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.6, len * 0.8), steelMat);
        topBeam.position.set(side * (b.width * 0.5 - 0.3), 6.5, 0);
        bridgeGroup.add(topBeam);
      }

      // Vertical truss posts & crossbars
      const postCount = 9;
      for (let i = 0; i < postCount; i++) {
        const pz = -len * 0.4 + (i / (postCount - 1)) * (len * 0.8);
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 6.8, 0.5), steelMat);
          post.position.set(side * (b.width * 0.5 - 0.3), 3.4, pz);
          bridgeGroup.add(post);
        }
        const cross = new THREE.Mesh(new THREE.BoxGeometry(b.width, 0.45, 0.5), steelMat);
        cross.position.set(0, 6.5, pz);
        bridgeGroup.add(cross);
      }

      // Bridge support piers into water
      for (let i = -2; i <= 2; i++) {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.8, 16, 10), deckMat);
        pier.position.set(0, -8.5, i * (len * 0.19));
        bridgeGroup.add(pier);
      }

      this.worldGroup.add(bridgeGroup);
    }

    // 2. Granite Ridge Mountain Tunnel
    const concMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.92, side: THREE.DoubleSide });
    const innerDarkMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.95, side: THREE.BackSide });
    const lightMat = new THREE.MeshBasicMaterial({ color: '#fb923c' });

    for (const t of this.roadNetwork.tunnels) {
      const dx = t.x2 - t.x1;
      const dy = t.y2 - t.y1;
      const dz = t.z2 - t.z1;
      const len = Math.hypot(dx, dy, dz);
      const yaw = Math.atan2(dx, dz);

      const tg = new THREE.Group();
      tg.position.set((t.x1 + t.x2) / 2, (t.y1 + t.y2) / 2, (t.z1 + t.z2) / 2);
      tg.rotation.y = yaw;

      // Tunnel vault arch
      const archGeo = new THREE.CylinderGeometry(t.width * 0.54, t.width * 0.54, len, 14, 1, true, 0, Math.PI);
      archGeo.rotateZ(Math.PI / 2);
      archGeo.rotateY(Math.PI / 2);
      const arch = new THREE.Mesh(archGeo, innerDarkMat);
      arch.position.y = 0.5;
      tg.add(arch);

      // Portals at both ends
      for (const end of [-1, 1]) {
        const portal = new THREE.Mesh(new THREE.BoxGeometry(t.width + 4, t.height + 2, 3), concMat);
        portal.position.set(0, t.height * 0.5, end * (len * 0.48));
        // Punch visual opening using dark frame + side pillars
        const leftP = new THREE.Mesh(new THREE.BoxGeometry(2.5, t.height, 4), concMat);
        leftP.position.set(-t.width * 0.52, t.height * 0.5, end * (len * 0.48));
        const rightP = new THREE.Mesh(new THREE.BoxGeometry(2.5, t.height, 4), concMat);
        rightP.position.set(t.width * 0.52, t.height * 0.5, end * (len * 0.48));
        const topBeam = new THREE.Mesh(new THREE.BoxGeometry(t.width + 5, 2.5, 4), concMat);
        topBeam.position.set(0, t.height + 0.5, end * (len * 0.48));
        tg.add(leftP, rightP, topBeam);
      }

      // Tunnel ceiling lights
      for (let i = -5; i <= 5; i++) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.2, 0.8), lightMat);
        lamp.position.set(0, t.width * 0.51, i * (len / 12));
        tg.add(lamp);
      }

      this.worldGroup.add(tg);
    }
  }

  _buildSettlementsAndStations() {
    const dayFacade1 = this.texFactory.getBuildingFacadeTexture(false, '#475569');
    const nightFacade1 = this.texFactory.getBuildingFacadeTexture(true, '#334155');
    const woodTex = this.texFactory.getWoodTexture();
    const corrBlue = this.texFactory.getCorrugatedTexture('#1d4ed8');
    const corrRed = this.texFactory.getCorrugatedTexture('#b91c1c');
    const corrAmber = this.texFactory.getCorrugatedTexture('#d97706');

    const bldMat = new THREE.MeshStandardMaterial({ map: dayFacade1, roughness: 0.75 });
    this.bldNightMat = bldMat;
    this.dayFacadeTex = dayFacade1;
    this.nightFacadeTex = nightFacade1;

    const concreteMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.88 });
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85 });

    // Place towns & service stations
    for (const loc of LOCATIONS) {
      const baseY = this.terrain.getHeightAt(loc.x, loc.z);

      if (loc.type === 'city') {
        // Port Aurelia Skyscrapers & Port Cranes
        const offsets = [
          [-55, -45, 26, 52, 26], [55, -45, 28, 64, 24], [-65, 55, 24, 42, 28],
          [65, 55, 30, 48, 26], [-130, -40, 22, 36, 22], [130, -45, 26, 58, 26],
          [-135, 60, 24, 34, 24], [140, 65, 24, 38, 22], [190, -10, 28, 24, 46],
        ];
        for (const [ox, oz, w, h, d] of offsets) {
          const bx = loc.x + ox;
          const bz = loc.z + oz;
          const by = this.terrain.getHeightAt(bx, bz);
          const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bldMat);
          m.position.set(bx, by + h * 0.5, bz);
          m.castShadow = true;
          m.receiveShadow = true;
          this.worldGroup.add(m);
        }

        // Stacked Shipping Containers at Port Docks
        const contMats = [
          new THREE.MeshStandardMaterial({ map: corrBlue }),
          new THREE.MeshStandardMaterial({ map: corrRed }),
          new THREE.MeshStandardMaterial({ map: corrAmber }),
        ];
        for (let i = 0; i < 12; i++) {
          const cx = loc.x - 160 + (i % 4) * 16;
          const cz = loc.z + 135 + Math.floor(i / 4) * 9;
          const cy = this.terrain.getHeightAt(cx, cz);
          const cont = new THREE.Mesh(new THREE.BoxGeometry(12, 3.2, 3.0), contMats[i % 3]);
          cont.position.set(cx, cy + 1.6, cz);
          cont.castShadow = true;
          this.worldGroup.add(cont);
        }
      } else if (loc.type === 'village') {
        // Oakridge Village Timber Houses & Sawmill
        const houseMat = new THREE.MeshStandardMaterial({ color: '#d6d3d1', roughness: 0.9 });
        const roofMat = new THREE.MeshStandardMaterial({ color: '#7c2d12', roughness: 0.85 });
        const spots = [[-45, -35], [45, -35], [-50, 40], [50, 40], [-95, 25], [90, -25]];
        for (const [ox, oz] of spots) {
          const hx = loc.x + ox;
          const hz = loc.z + oz;
          const hy = this.terrain.getHeightAt(hx, hz);
          const body = new THREE.Mesh(new THREE.BoxGeometry(14, 7, 11), houseMat);
          body.position.set(hx, hy + 3.5, hz);
          body.castShadow = true;
          const roof = new THREE.Mesh(new THREE.ConeGeometry(10.5, 5, 4), roofMat);
          roof.rotation.y = Math.PI / 4;
          roof.position.set(hx, hy + 9.5, hz);
          this.worldGroup.add(body, roof);
        }
      } else if (loc.type === 'logging') {
        // Redwood Logging Camp: Log piles & Wooden Crane
        for (let i = 0; i < 6; i++) {
          const lx = loc.x - 40 + (i % 3) * 18;
          const lz = loc.z + 35 + Math.floor(i / 3) * 14;
          const ly = this.terrain.getHeightAt(lx, lz);
          for (let r = 0; r < 3; r++) {
            const log = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 12, 8), woodMat);
            log.rotation.z = Math.PI / 2;
            log.position.set(lx, ly + 0.9 + r * 1.3, lz);
            log.castShadow = true;
            this.worldGroup.add(log);
          }
        }
      } else if (loc.type === 'quarry') {
        // Granite Bay Quarry Silos & Aggregate Mounds
        const siloMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.5, roughness: 0.45 });
        for (let i = 0; i < 3; i++) {
          const sx = loc.x + 55 + i * 16;
          const sz = loc.z - 45;
          const sy = this.terrain.getHeightAt(sx, sz);
          const silo = new THREE.Mesh(new THREE.CylinderGeometry(5, 5, 22, 12), siloMat);
          silo.position.set(sx, sy + 11, sz);
          silo.castShadow = true;
          this.worldGroup.add(silo);
        }
      } else if (loc.type === 'mountain') {
        // Frostpeak Alpine Lodge
        const lodge = new THREE.Mesh(new THREE.BoxGeometry(22, 9, 16), woodMat);
        lodge.position.set(loc.x - 45, baseY + 4.5, loc.z - 35);
        lodge.castShadow = true;
        this.worldGroup.add(lodge);
      }

      // Interactive Service Stations at each location!
      if (loc.hasFuel) this._addStation(loc, 'fuel', -28, 22, '#22c55e', '⛽ FUEL');
      if (loc.hasRepair) this._addStation(loc, 'repair', 28, 22, '#f97316', '🔧 REPAIR');
      if (loc.hasWash) this._addStation(loc, 'wash', -28, -26, '#38bdf8', '🚿 WASH');
      if (loc.hasGarage) this._addStation(loc, 'garage', 28, -26, '#a855f7', '🏢 GARAGE');
      if (loc.cargoHub) this._addStation(loc, 'cargo', 0, 38, '#facc15', '📦 CARGO');
    }
  }

  _addStation(loc, type, ox, oz, colorHex, label) {
    const x = loc.x + ox;
    const z = loc.z + oz;
    const y = this.terrain.getHeightAt(x, z);

    // Glowing interactive pad on the ground
    const padGeo = new THREE.RingGeometry(5.5, 7.0, 24);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, transparent: true, opacity: 0.85 });
    const padMesh = new THREE.Mesh(padGeo, padMat);
    padMesh.position.set(x, y + 0.16, z);
    this.worldGroup.add(padMesh);

    // Canopy / Booth structure
    const pillarMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.5, metalness: 0.4 });
    const roofMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45 });

    if (type === 'fuel' || type === 'wash' || type === 'repair') {
      const roof = new THREE.Mesh(new THREE.BoxGeometry(11, 0.8, 8), roofMat);
      roof.position.set(x, y + 5.8, z);
      roof.castShadow = true;
      this.worldGroup.add(roof);
      for (const px of [-4.5, 4.5]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.8, 0.6), pillarMat);
        p.position.set(x + px, y + 2.9, z - 3.2);
        this.worldGroup.add(p);
      }
    } else {
      // Beacon sign pillar for Cargo / Garage
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 7, 8), pillarMat);
      post.position.set(x + 6, y + 3.5, z);
      const sign = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 0.4), roofMat);
      sign.position.set(x + 6, y + 6.5, z);
      this.worldGroup.add(post, sign);
    }

    this.stationMarkers.push({
      type,
      locationId: loc.id,
      locationName: loc.name,
      label,
      x,
      y,
      z,
      radius: 9.5,
      padMesh,
    });
  }

  _buildHiddenLandmarks() {
    const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.6 });
    const redMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.6 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.6, roughness: 0.4 });

    for (const h of HIDDEN_LOCATIONS) {
      const y = this.terrain.getHeightAt(h.x, h.z);
      if (h.id === 'hidden_lighthouse') {
        const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4.2, 28, 12), whiteMat);
        tower.position.set(h.x, y + 14, h.z);
        tower.castShadow = true;
        const top = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 4, 12), redMat);
        top.position.set(h.x, y + 29, h.z);
        const beam = new THREE.Mesh(
          new THREE.ConeGeometry(4, 34, 12, 1, true),
          new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.22, side: THREE.DoubleSide })
        );
        beam.rotation.z = Math.PI / 2;
        beam.position.set(h.x, y + 29, h.z);
        this.lighthouseBeam = beam;
        this.worldGroup.add(tower, top, beam);
      } else if (h.id === 'hidden_airfield') {
        const runway = new THREE.Mesh(
          new THREE.BoxGeometry(22, 0.3, 140),
          new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.9 })
        );
        runway.position.set(h.x, y + 0.15, h.z);
        const hangar = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 24, 12, 1, false, 0, Math.PI), steelMat);
        hangar.rotation.z = Math.PI / 2;
        hangar.position.set(h.x + 22, y, h.z);
        this.worldGroup.add(runway, hangar);
      } else if (h.id === 'hidden_radio_tower') {
        const spire = new THREE.Mesh(new THREE.ConeGeometry(3.5, 42, 4), redMat);
        spire.position.set(h.x, y + 21, h.z);
        spire.castShadow = true;
        this.worldGroup.add(spire);
      } else {
        const monument = new THREE.Mesh(new THREE.DodecahedronGeometry(4.5), steelMat);
        monument.position.set(h.x, y + 4.5, h.z);
        this.worldGroup.add(monument);
      }
    }
  }

  _buildTrafficLightsAndSigns() {
    const poleMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5 });

    for (const inter of this.roadNetwork.intersections) {
      const y = this.terrain.getHeightAt(inter.x, inter.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 6.5, 8), poleMat);
      pole.position.set(inter.x + 9, y + 3.25, inter.z + 9);

      const box = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.4, 1.1), poleMat);
      box.position.set(inter.x + 9, y + 6.2, inter.z + 9);

      const nsLight = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), new THREE.MeshBasicMaterial({ color: '#22c55e' }));
      nsLight.position.set(inter.x + 9, y + 6.6, inter.z + 9.6);

      const ewLight = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 8), new THREE.MeshBasicMaterial({ color: '#ef4444' }));
      ewLight.position.set(inter.x + 9.6, y + 6.6, inter.z + 9);

      this.worldGroup.add(pole, box, nsLight, ewLight);
      this.trafficLightMeshes.push({ inter, nsLight, ewLight });
    }

    // Highway Speed & Warning Signs + Streetlights along main roads
    const signBoardMat = new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.5 });
    const bulbMat = new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#f59e0b', emissiveIntensity: 0 });
    this.lampBulbMat = bulbMat;

    for (const road of this.roadNetwork.roads) {
      if (road.type !== 'asphalt') continue;
      for (let i = 2; i < road.points.length - 2; i += 6) {
        const p = road.points[i];
        const next = road.points[i + 1];
        const dir = new THREE.Vector3().subVectors(next, p).normalize();
        const right = new THREE.Vector3(-dir.z, 0, dir.x);
        const sx = p.x + right.x * (road.width * 0.5 + 2.2);
        const sz = p.z + right.z * (road.width * 0.5 + 2.2);
        if (this.roadNetwork.isInsideTunnel(sx, sz).inside || this.roadNetwork.isOnBridge(sx, sz).onBridge) continue;
        const sy = this.terrain.getHeightAt(sx, sz);

        if (i % 12 === 2) {
          // Road sign
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.2, 6), poleMat);
          post.position.set(sx, sy + 1.6, sz);
          const sign = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 0.1), signBoardMat);
          sign.position.set(sx, sy + 3.0, sz);
          sign.rotation.y = Math.atan2(dir.x, dir.z);
          this.worldGroup.add(post, sign);
        } else {
          // Streetlight
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.5, 6), poleMat);
          post.position.set(sx, sy + 3.75, sz);
          const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.25, 0.45), bulbMat);
          bulb.position.set(sx - right.x * 0.8, sy + 7.4, sz - right.z * 0.8);
          this.worldGroup.add(post, bulb);
        }
      }
    }
  }

  rebuildFoliage(density = 0.9) {
    // Remove previous instanced foliage
    for (const m of this.foliageInstanced) {
      this.worldGroup.remove(m);
      m.geometry.dispose();
    }
    this.foliageInstanced = [];
    this.qualityFoliageDensity = density;

    const maxTrees = Math.floor(2400 * density);
    const maxRocks = Math.floor(450 * density);

    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.55, 4.5, 6);
    trunkGeo.translate(0, 2.25, 0);
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#4a3525', roughness: 0.95 });

    const crownGeo = new THREE.ConeGeometry(2.9, 9.5, 7);
    crownGeo.translate(0, 7.5, 0);
    const crownMat = new THREE.MeshStandardMaterial({ color: '#1e4d2b', roughness: 0.9 });

    const rockGeo = new THREE.DodecahedronGeometry(1.8, 0);
    const rockMat = new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.92 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
    const crowns = new THREE.InstancedMesh(crownGeo, crownMat, maxTrees);
    const rocks = new THREE.InstancedMesh(rockGeo, rockMat, maxRocks);
    crowns.castShadow = true;

    const dummy = new THREE.Object3D();
    let placedTrees = 0;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let attempt = 0; attempt < maxTrees * 3 && placedTrees < maxTrees; attempt++) {
      const x = (rand() - 0.5) * 3650;
      const z = (rand() - 0.5) * 3650;
      const y = this.terrain.getHeightAt(x, z);
      if (y < 1.5 || y > 54) continue;

      // Avoid roads & settlements
      const rq = this.roadNetwork.queryRoad(x, z);
      if (rq.dist < 17) continue;
      let nearTown = false;
      for (const loc of LOCATIONS) {
        if (Math.hypot(x - loc.x, z - loc.z) < 95) { nearTown = true; break; }
      }
      if (nearTown) continue;

      const s = 0.75 + rand() * 1.15;
      dummy.position.set(x, y - 0.2, z);
      dummy.rotation.y = rand() * Math.PI * 2;
      dummy.scale.set(s, s * (0.9 + rand() * 0.4), s);
      dummy.updateMatrix();

      trunks.setMatrixAt(placedTrees, dummy.matrix);
      crowns.setMatrixAt(placedTrees, dummy.matrix);
      placedTrees++;
    }
    trunks.count = placedTrees;
    crowns.count = placedTrees;
    trunks.instanceMatrix.needsUpdate = true;
    crowns.instanceMatrix.needsUpdate = true;

    let placedRocks = 0;
    for (let i = 0; i < maxRocks * 2 && placedRocks < maxRocks; i++) {
      const x = (rand() - 0.5) * 3600;
      const z = (rand() - 0.5) * 3600;
      const y = this.terrain.getHeightAt(x, z);
      if (y < 1.0) continue;
      const rq = this.roadNetwork.queryRoad(x, z);
      if (rq.dist < 14) continue;

      const s = 0.6 + rand() * 2.2;
      dummy.position.set(x, y + s * 0.3, z);
      dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      dummy.scale.set(s, s * 0.7, s);
      dummy.updateMatrix();
      rocks.setMatrixAt(placedRocks, dummy.matrix);
      placedRocks++;
    }
    rocks.count = placedRocks;
    rocks.instanceMatrix.needsUpdate = true;

    this.worldGroup.add(trunks, crowns, rocks);
    this.foliageInstanced.push(trunks, crowns, rocks);
  }

  _buildPrecipitation(count) {
    this.precipCount = count;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 120;
      pos[i * 3 + 1] = Math.random() * 55;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 120;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: '#cbd5e1',
      size: 0.42,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.precipPoints = new THREE.Points(geo, mat);
    this.precipPoints.frustumCulled = false;
    this.scene.add(this.precipPoints);
  }

  setPrecipitationCount(count) {
    if (this.precipPoints) {
      this.scene.remove(this.precipPoints);
      this.precipPoints.geometry.dispose();
    }
    this._buildPrecipitation(count);
  }

  update(dt, timeOfDay, weather, playerPos) {
    // 1. Sun & Sky Cycle (0..24h)
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.85;
    const sunZ = 0.45;
    const sunDir = new THREE.Vector3(sunX, sunY, sunZ).normalize();

    const daylight = THREE.MathUtils.clamp((sunY + 0.14) / 0.45, 0, 1);
    const nightAmount = 1 - daylight;
    const sunsetFactor = Math.exp(-Math.pow((sunY - 0.05) * 5.5, 2));

    // Sky colors
    const topDay = new THREE.Color('#1d63c9');
    const topNight = new THREE.Color('#040814');
    const topStorm = new THREE.Color('#1e293b');
    const horDay = new THREE.Color('#9dd3fa');
    const horSunset = new THREE.Color('#fb923c');
    const horNight = new THREE.Color('#0b1326');
    const horStorm = new THREE.Color('#475569');

    const stormDim = (weather === 'storm' || weather === 'rain') ? 0.55 : weather === 'fog' ? 0.45 : 0;

    const topCol = topDay.clone().lerp(topNight, nightAmount).lerp(topStorm, stormDim);
    const horCol = horDay.clone().lerp(horSunset, sunsetFactor * 0.85).lerp(horNight, nightAmount).lerp(horStorm, stormDim);

    this.skyMat.uniforms.uTopColor.value.copy(topCol);
    this.skyMat.uniforms.uHorizonColor.value.copy(horCol);
    this.skyMat.uniforms.uSunDir.value.copy(sunDir);
    this.skyMat.uniforms.uNightAmount.value = nightAmount;

    this.skyMesh.position.copy(playerPos);
    this.starsPoints.position.copy(playerPos);
    this.starsPoints.material.opacity = Math.max(0, (nightAmount - 0.35) * 1.4) * (1 - stormDim);

    // Fog density by weather
    let fogDensity = 0.00055 + nightAmount * 0.00025;
    if (weather === 'fog') fogDensity = 0.0042;
    else if (weather === 'rain') fogDensity = 0.0014;
    else if (weather === 'storm') fogDensity = 0.0022;
    else if (weather === 'snow') fogDensity = 0.0020;

    this.scene.fog.color.copy(horCol);
    this.scene.fog.density = fogDensity;

    // Directional Sun / Moon light following player for crisp shadows
    this.sunLight.position.copy(playerPos).addScaledVector(sunDir.y > -0.05 ? sunDir : new THREE.Vector3(-sunX, 0.5, -sunZ).normalize(), 160);
    this.sunLight.target.position.copy(playerPos);
    this.sunLight.target.updateMatrixWorld();

    const sunColor = new THREE.Color('#fff7e6').lerp(new THREE.Color('#ff8c42'), sunsetFactor * 0.75);
    if (sunY <= -0.05) sunColor.set('#64748b'); // cool moonlight
    this.sunLight.color.copy(sunColor);

    let sunIntensity = sunY > -0.05 ? (0.35 + daylight * 1.65) * (1 - stormDim * 0.6) : 0.32;

    // Lightning in storm!
    if (weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 4 + Math.random() * 9;
        this.lightningFlash = 1.0;
        this.soundEngine.playThunder();
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
        sunIntensity += this.lightningFlash * 3.5;
        this.scene.fog.color.lerp(new THREE.Color('#e2e8f0'), this.lightningFlash * 0.5);
      }
    }
    this.sunLight.intensity = sunIntensity;
    this.hemiLight.intensity = 0.28 + daylight * 0.55;
    this.hemiLight.color.copy(horCol);

    // Streetlights & building night windows
    const isNight = nightAmount > 0.52;
    if (this.lampBulbMat) {
      this.lampBulbMat.emissiveIntensity = isNight ? 1.8 : 0;
    }
    if (this.bldNightMat) {
      const targetTex = isNight ? this.nightFacadeTex : this.dayFacadeTex;
      if (this.bldNightMat.map !== targetTex) {
        this.bldNightMat.map = targetTex;
        this.bldNightMat.needsUpdate = true;
      }
    }

    // Rotate lighthouse beacon
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y += dt * 1.1;
    }

    // Update traffic lights
    for (const tm of this.trafficLightMeshes) {
      const nsGreen = tm.inter.state === 'NS';
      tm.nsLight.material.color.set(nsGreen ? '#22c55e' : '#ef4444');
      tm.ewLight.material.color.set(nsGreen ? '#ef4444' : '#22c55e');
    }

    // Water subtle shimmer
    if (this.waterMesh) {
      this.waterMesh.position.y = 0.25 + Math.sin(performance.now() * 0.0015) * 0.05;
    }

    // Precipitation particles (Rain / Snow)
    this._updatePrecipitation(dt, weather, playerPos);
  }

  _updatePrecipitation(dt, weather, playerPos) {
    if (!this.precipPoints) return;
    const isRain = weather === 'rain' || weather === 'storm';
    const isSnow = weather === 'snow';
    const active = isRain || isSnow;

    this.precipPoints.material.opacity = isRain ? 0.65 : isSnow ? 0.85 : 0;
    this.precipPoints.material.size = isSnow ? 0.65 : 0.32;
    this.precipPoints.material.color.set(isSnow ? '#ffffff' : '#93c5fd');
    this.precipPoints.visible = active;
    if (!active) return;

    this.precipPoints.position.set(playerPos.x, playerPos.y, playerPos.z);
    const pos = this.precipPoints.geometry.attributes.position;
    const arr = pos.array;
    const fallSpeed = isSnow ? 7.5 : weather === 'storm' ? 46 : 34;
    const driftX = isSnow ? 3.5 : weather === 'storm' ? 9 : 2;

    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += driftX * dt;
      arr[i + 1] -= fallSpeed * dt;
      if (arr[i + 1] < -4) {
        arr[i] = (Math.random() - 0.5) * 120;
        arr[i + 1] = 48 + Math.random() * 12;
        arr[i + 2] = (Math.random() - 0.5) * 120;
      }
    }
    pos.needsUpdate = true;
  }
}
