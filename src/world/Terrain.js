import * as THREE from 'three';
import { WORLD_SIZE, WORLD_HALF } from '../data/Catalog.js';
import { RoadNetwork } from './RoadNetwork.js';

export class Terrain {
  constructor(roadNetwork, textureFactory) {
    this.roadNetwork = roadNetwork;
    this.texFactory = textureFactory;
    this.segments = 220;
    this.cellSize = WORLD_SIZE / this.segments;
    this.heights = new Float32Array((this.segments + 1) * (this.segments + 1));
    this.baseColors = new Float32Array((this.segments + 1) * (this.segments + 1) * 3);

    this.group = new THREE.Group();
    this.terrainMesh = null;
    this.asphaltMat = null;
    this.dirtMat = null;
    this.snowAccum = 0; // 0..1
    this.wetness = 0;   // 0..1

    this._buildTerrainMesh();
    this._buildRoadRibbons();
    this._buildPuddles();
  }

  _computeVertexHeight(x, z) {
    let baseH = RoadNetwork.baseTerrainHeight(x, z);

    // Check if near a road (excluding tunnel interior & bridge span)
    const tunnelCheck = this.roadNetwork.isInsideTunnel(x, z);
    const bridgeCheck = this.roadNetwork.isOnBridge(x, z);

    if (tunnelCheck.inside) {
      // Mountain rises OVER the tunnel! Keep terrain high (+22m above tunnel)
      return Math.max(baseH, tunnelCheck.y + 20);
    }

    if (bridgeCheck.onBridge) {
      // Lake bed dips below water level (y = 0) under the bridge
      return Math.min(baseH, -4.5);
    }

    const q = this.roadNetwork.queryRoad(x, z);
    if (q.road && !q.road.isTunnelSegment) {
      const halfW = q.road.width * 0.5;
      const blendEnd = halfW + 24;
      if (q.dist < blendEnd) {
        const t = Math.max(0, Math.min(1, (q.dist - halfW) / 24));
        const smooth = t * t * (3 - 2 * t);
        return THREE.MathUtils.lerp(q.roadY - 0.14, baseH, smooth);
      }
    } else if (q.road && q.road.isTunnelSegment) {
      // Smoothly blend tunnel approaches (outside tunnel portals)
      const halfW = q.road.width * 0.5;
      if (q.dist < halfW + 20) {
        const t = Math.max(0, Math.min(1, (q.dist - halfW) / 20));
        const smooth = t * t * (3 - 2 * t);
        return THREE.MathUtils.lerp(q.roadY - 0.14, baseH, smooth);
      }
    }

    return baseH;
  }

  _buildTerrainMesh() {
    const N = this.segments + 1;
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, this.segments, this.segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let iz = 0; iz < N; iz++) {
      for (let ix = 0; ix < N; ix++) {
        const idx = iz * N + ix;
        const x = pos.getX(idx);
        const z = pos.getZ(idx);
        const h = this._computeVertexHeight(x, z);
        this.heights[idx] = h;
        pos.setY(idx, h);
      }
    }

    geo.computeVertexNormals();

    // Compute realistic biome vertex colors
    const norm = geo.attributes.normal;
    const colors = new Float32Array(N * N * 3);
    const cGrass = new THREE.Color('#3b6e2e');
    const cDarkForest = new THREE.Color('#284b24');
    const cRock = new THREE.Color('#64686f');
    const cSand = new THREE.Color('#c2a97e');
    const cSnow = new THREE.Color('#eef4fb');
    const cMud = new THREE.Color('#5a422c');
    const tmp = new THREE.Color();

    for (let i = 0; i < N * N; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm.getY(i); // 1 = flat, < 0.78 = steep cliff

      // Base grass/forest variation
      const forestNoise = 0.5 + 0.5 * Math.sin(x * 0.008) * Math.cos(z * 0.008);
      tmp.copy(cGrass).lerp(cDarkForest, forestNoise * 0.7);

      // Muddy eastern logging valley
      const redwoodDist = Math.hypot(x - 840, z + 300);
      if (redwoodDist < 480) {
        tmp.lerp(cMud, (1 - redwoodDist / 480) * 0.65);
      }

      // Quarry gravel around Granite Bay Quarry
      const quarryDist = Math.hypot(x - 920, z - 740);
      if (quarryDist < 260) {
        tmp.lerp(cRock, (1 - quarryDist / 260) * 0.85);
      }

      // Sand near water level (y < 2.2)
      if (y < 2.4) {
        const sandFactor = Math.max(0, Math.min(1, (2.4 - y) / 2.2));
        tmp.lerp(cSand, sandFactor);
      }

      // Steep slopes become rock cliffs
      if (ny < 0.86) {
        const cliffFactor = Math.min(1, (0.86 - ny) / 0.22);
        tmp.lerp(cRock, cliffFactor);
      }

      // High elevation alpine snow (y > 38)
      if (y > 36) {
        const snowFactor = Math.min(1, (y - 36) / 18) * (ny > 0.68 ? 1 : 0.3);
        tmp.lerp(cSnow, snowFactor);
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
      this.baseColors[i * 3] = tmp.r;
      this.baseColors[i * 3 + 1] = tmp.g;
      this.baseColors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
    });

    this.terrainMesh = new THREE.Mesh(geo, mat);
    this.terrainMesh.receiveShadow = true;
    this.group.add(this.terrainMesh);
  }

  _buildRoadRibbons() {
    const asphaltTex = this.texFactory.getAsphaltTexture();
    const dirtTex = this.texFactory.getDirtRoadTexture();

    this.asphaltMat = new THREE.MeshStandardMaterial({
      map: asphaltTex,
      roughness: 0.78,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    this.dirtMat = new THREE.MeshStandardMaterial({
      map: dirtTex,
      roughness: 0.94,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    for (const road of this.roadNetwork.roads) {
      const pts = road.points;
      const halfW = road.width * 0.5;
      const positions = [];
      const uvs = [];
      const indices = [];

      let accumLen = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        let dir;
        if (i < pts.length - 1) {
          dir = new THREE.Vector3().subVectors(pts[i + 1], p);
        } else {
          dir = new THREE.Vector3().subVectors(p, pts[i - 1]);
        }
        if (i > 0) accumLen += pts[i].distanceTo(pts[i - 1]);

        const right = new THREE.Vector3(-dir.z, 0, dir.x).normalize();
        const lx = p.x - right.x * halfW;
        const lz = p.z - right.z * halfW;
        const rx = p.x + right.x * halfW;
        const rz = p.z + right.z * halfW;
        const y = p.y + 0.05;

        positions.push(lx, y, lz, rx, y, rz);
        const vCoord = accumLen / 16;
        uvs.push(0, vCoord, 1, vCoord);

        if (i < pts.length - 1) {
          const base = i * 2;
          indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mat = road.type === 'asphalt' ? this.asphaltMat : this.dirtMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  _buildPuddles() {
    const puddleMat = new THREE.MeshStandardMaterial({
      color: '#3b4e5a',
      roughness: 0.08,
      metalness: 0.55,
      transparent: true,
      opacity: 0.78,
    });
    for (const pd of this.roadNetwork.puddles) {
      const geo = new THREE.CircleGeometry(pd.radius, 18);
      geo.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(geo, puddleMat);
      mesh.position.set(pd.x, pd.y + 0.08, pd.z);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  // Fast bilinear interpolation height query for physics & object placement
  getHeightAt(x, z) {
    // Bridge deck & tunnel floor override terrain height!
    const bridge = this.roadNetwork.isOnBridge(x, z);
    if (bridge.onBridge) return bridge.y + 0.08;

    const tunnel = this.roadNetwork.isInsideTunnel(x, z);
    if (tunnel.inside) return tunnel.y + 0.08;

    const gx = (x + WORLD_HALF) / this.cellSize;
    const gz = (z + WORLD_HALF) / this.cellSize;

    const ix = Math.max(0, Math.min(this.segments - 1, Math.floor(gx)));
    const iz = Math.max(0, Math.min(this.segments - 1, Math.floor(gz)));
    const fx = Math.max(0, Math.min(1, gx - ix));
    const fz = Math.max(0, Math.min(1, gz - iz));

    const N = this.segments + 1;
    const h00 = this.heights[iz * N + ix];
    const h10 = this.heights[iz * N + ix + 1];
    const h01 = this.heights[(iz + 1) * N + ix];
    const h11 = this.heights[(iz + 1) * N + ix + 1];

    const h0 = h00 + (h10 - h00) * fx;
    const h1 = h01 + (h11 - h01) * fx;
    return h0 + (h1 - h0) * fz;
  }

  getSurfaceAt(x, z) {
    // Check puddles first
    for (const pd of this.roadNetwork.puddles) {
      if (Math.hypot(x - pd.x, z - pd.z) < pd.radius) return 'mud';
    }
    const q = this.roadNetwork.queryRoad(x, z);
    if (q.onRoad) {
      if (this.snowAccum > 0.45) return 'snow';
      if (q.road.type === 'dirt') return this.wetness > 0.45 ? 'mud' : 'gravel';
      return this.wetness > 0.35 ? 'wet' : 'asphalt';
    }
    if (this.snowAccum > 0.35 || this.getHeightAt(x, z) > 40) return 'snow';
    const redwoodDist = Math.hypot(x - 840, z + 300);
    if (redwoodDist < 420 || this.wetness > 0.5) return 'mud';
    return 'gravel';
  }

  // Update surface wetness & snow accumulation smoothly from weather
  updateWeatherSurface(dt, weather) {
    const targetWet = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.78 : 0.0;
    const targetSnow = weather === 'snow' ? 0.85 : 0.0;

    this.wetness += (targetWet - this.wetness) * Math.min(1, dt * 0.18);
    const prevSnow = this.snowAccum;
    this.snowAccum += (targetSnow - this.snowAccum) * Math.min(1, dt * 0.08);

    // Wet asphalt shines realistically!
    if (this.asphaltMat) {
      this.asphaltMat.roughness = THREE.MathUtils.lerp(0.82, 0.14, this.wetness);
      this.asphaltMat.metalness = THREE.MathUtils.lerp(0.05, 0.35, this.wetness);
      const tint = THREE.MathUtils.lerp(1.0, 0.62, this.wetness);
      this.asphaltMat.color.setRGB(tint, tint, tint);
      if (this.snowAccum > 0.1) {
        this.asphaltMat.color.lerp(new THREE.Color('#dbeafe'), this.snowAccum * 0.65);
      }
    }

    if (this.terrainMesh && Math.abs(this.snowAccum - prevSnow) > 0.004) {
      const colAttr = this.terrainMesh.geometry.attributes.color;
      const arr = colAttr.array;
      const s = this.snowAccum * 0.75;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] = this.baseColors[i] + (0.93 - this.baseColors[i]) * s;
        arr[i + 1] = this.baseColors[i + 1] + (0.96 - this.baseColors[i + 1]) * s;
        arr[i + 2] = this.baseColors[i + 2] + (1.0 - this.baseColors[i + 2]) * s;
      }
      colAttr.needsUpdate = true;
    }
  }
}
