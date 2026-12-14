import * as THREE from 'three';

// Road network connecting all towns, mountain switchbacks, bridges, tunnel, and dirt logging trails

export class RoadNetwork {
  constructor() {
    this.roads = []; // { id, name, type: 'asphalt'|'dirt', width, points: Vector3[], segments: [] }
    this.graphNodes = []; // { id, x, z, y, edges: [{ to, dist, roadType }] }
    this.intersections = []; // { x, z, y, phaseTimer, state: 'NS'|'EW' }
    this.bridges = []; // { x1, z1, x2, z2, y, width }
    this.tunnels = []; // { x1, z1, x2, z2, y, width, height }
    this.puddles = []; // { x, z, y, radius }

    this._buildNetwork();
  }

  // Deterministic base terrain height BEFORE road carving (used to assign realistic road elevations)
  static baseTerrainHeight(x, z) {
    // Sea / coastal south near z > 1350
    const southCoast = Math.max(0, (z - 1280) * 0.035);

    // Gentle rolling hills
    const h1 = Math.sin(x * 0.0022) * Math.cos(z * 0.0021) * 18;
    const h2 = Math.sin(x * 0.0055 + 1.3) * Math.sin(z * 0.0048 + 0.7) * 8;
    const h3 = Math.cos((x + z) * 0.011) * 2.5;

    // Northern Alpine Mountains (z < -450)
    const northFactor = Math.max(0, (-z - 350) / 1100);
    const mountain = Math.pow(northFactor, 1.55) * (88 + 38 * Math.sin(x * 0.004 + 0.5) * Math.cos(z * 0.005));

    // Western ridge near (-1200, -1350)
    const nwDist = Math.hypot(x + 1120, z + 1350);
    const nwPeak = Math.max(0, 1 - nwDist / 520) * 58;

    // Central Lake basin around (320, 260) radius ~240
    const lakeDist = Math.hypot((x - 320) * 0.85, (z - 260) * 1.15);
    const lakeDip = lakeDist < 280 ? -Math.cos((lakeDist / 280) * Math.PI * 0.5) * 14 : 0;

    // Harbor City flat plateau around (0, 920)
    const cityDist = Math.hypot(x, z - 920);
    const cityFlat = Math.max(0, 1 - cityDist / 420);

    let h = 6 + h1 + h2 + h3 + mountain + nwPeak + lakeDip - southCoast;
    h = THREE.MathUtils.lerp(h, 4.5, cityFlat * 0.88);
    return h;
  }

  _buildNetwork() {
    // Define major control splines (x, z, optional fixed y)
    const rawRoutes = [
      {
        id: 'hwy_west',
        name: 'Coastal & Pinewood Highway',
        type: 'asphalt',
        width: 14,
        pts: [
          [0, 920, 4.5],
          [-260, 880, 5.2],
          [-580, 740, 8.0],
          [-840, 500, 11.5],
          [-960, 180, 13.0], // Oakridge Village
          [-980, -160, 16.5],
          [-760, -480, 22.0],
          [-450, -640, 27.0],
          [-140, -690, 29.0], // South Tunnel Portal
        ],
      },
      {
        id: 'hwy_tunnel_alpine',
        name: 'Granite Ridge Tunnel & Summit Pass',
        type: 'asphalt',
        width: 13,
        isTunnelSegment: true,
        pts: [
          [-140, -690, 29.0],
          [-155, -830, 31.0],
          [-170, -970, 33.0], // North Tunnel Portal
          [-320, -1080, 42.0],
          [-180, -1180, 50.0], // Frostpeak Summit Station
        ],
      },
      {
        id: 'hwy_east_bridge',
        name: 'Lakeside Bridge & Quarry Expressway',
        type: 'asphalt',
        width: 14,
        pts: [
          [0, 920, 4.5],
          [220, 880, 5.5],
          [560, 840, 7.5],
          [920, 740, 10.0], // Granite Bay Quarry
          [760, 460, 9.0],
          [520, 310, 8.5],
          [320, 260, 8.5], // Bridge across Central Lake!
          [110, 210, 8.5],
          [-160, 240, 10.5],
          [-560, 210, 12.0],
          [-960, 180, 13.0], // Connects back to Oakridge
        ],
      },
      {
        id: 'hwy_central_north',
        name: 'Central Valley Highway',
        type: 'asphalt',
        width: 13,
        pts: [
          [0, 920, 4.5],
          [-40, 620, 7.5],
          [-120, 420, 9.0],
          [-160, 240, 10.5],
          [-120, -60, 14.0],
          [-80, -380, 21.0],
          [-140, -690, 29.0],
        ],
      },
      {
        id: 'hwy_east_loop',
        name: 'Eastern Timber & Alpine Connector',
        type: 'asphalt',
        width: 12,
        pts: [
          [920, 740, 10.0],
          [1160, 440, 13.0],
          [1220, 60, 16.0],
          [1080, -420, 18.0], // Redwood Logging Camp
          [780, -760, 28.0],
          [340, -1040, 39.0],
          [-180, -1180, 50.0], // Frostpeak Summit
        ],
      },
      {
        id: 'city_grid_ns',
        name: 'Port Aurelia Harbor Blvd',
        type: 'asphalt',
        width: 14,
        pts: [
          [0, 1180, 4.5],
          [0, 920, 4.5],
          [0, 680, 5.5],
        ],
      },
      {
        id: 'city_grid_ew',
        name: 'Port Aurelia Dockside Ave',
        type: 'asphalt',
        width: 14,
        pts: [
          [-260, 920, 4.5],
          [0, 920, 4.5],
          [260, 920, 4.5],
        ],
      },
      // Off-road dirt & logging trails
      {
        id: 'dirt_redwood_mud',
        name: 'Redwood Mud Flats Trail',
        type: 'dirt',
        width: 9,
        pts: [
          [1080, -420, 18.0],
          [820, -280, 14.0],
          [560, -240, 11.5],
          [420, -240, 12.0], // Hidden Waterfall Overlook
          [220, -160, 13.5],
          [-120, -60, 14.0],
        ],
      },
      {
        id: 'dirt_airfield',
        name: 'Northeast Ridge Logging Track',
        type: 'dirt',
        width: 8.5,
        pts: [
          [1080, -420, 18.0],
          [1340, -720, 26.0],
          [1460, -1020, 35.0],
          [1420, -1280, 42.0], // Hidden Abandoned Airstrip
        ],
      },
      {
        id: 'dirt_lighthouse',
        name: 'Cape Solitude Coastal Track',
        type: 'dirt',
        width: 8.5,
        pts: [
          [-580, 740, 8.0],
          [-920, 960, 8.5],
          [-1220, 1180, 7.5],
          [-1450, 1380, 8.0], // Hidden Lighthouse
        ],
      },
      {
        id: 'dirt_radio_spire',
        name: 'Eagle Crest Summit Track',
        type: 'dirt',
        width: 8.5,
        pts: [
          [-320, -1080, 42.0],
          [-680, -1220, 56.0],
          [-940, -1310, 68.0],
          [-1120, -1350, 74.0], // Hidden Radio Tower
        ],
      },
      {
        id: 'dirt_quarry_ruins',
        name: 'Southeast Canyon Track',
        type: 'dirt',
        width: 8.5,
        pts: [
          [920, 740, 10.0],
          [1240, 940, 11.0],
          [1440, 1120, 10.0],
          [1560, 1260, 9.0], // Hidden Quarry Ruins
        ],
      },
    ];

    for (const r of rawRoutes) {
      const controlPts = r.pts.map((p) => new THREE.Vector3(p[0], p[2], p[1]));
      const curve = new THREE.CatmullRomCurve3(controlPts, false, 'catmullrom', 0.35);
      const totalLen = curve.getLength();
      const steps = Math.max(12, Math.ceil(totalLen / 18));
      const sampled = [];
      for (let i = 0; i <= steps; i++) {
        sampled.push(curve.getPoint(i / steps));
      }

      const segments = [];
      for (let i = 0; i < sampled.length - 1; i++) {
        const a = sampled[i];
        const b = sampled[i + 1];
        segments.push({
          a,
          b,
          len: a.distanceTo(b),
          dir: new THREE.Vector3().subVectors(b, a).normalize(),
        });
      }

      this.roads.push({
        id: r.id,
        name: r.name,
        type: r.type,
        width: r.width,
        isTunnelSegment: !!r.isTunnelSegment,
        points: sampled,
        segments,
      });
    }

    // Define Bridge over Central Lake
    this.bridges.push({
      x1: 140,
      z1: 215,
      x2: 500,
      z2: 305,
      y: 8.5,
      width: 15,
    });

    // Define Granite Ridge Mountain Tunnel
    this.tunnels.push({
      x1: -140,
      z1: -690,
      x2: -170,
      z2: -970,
      y1: 29.0,
      y2: 33.0,
      width: 15,
      height: 9.5,
    });

    // Traffic light intersections in Port Aurelia & Oakridge
    this.intersections.push(
      { x: 0, z: 920, y: 4.5, timer: 0, cycle: 14, state: 'NS' },
      { x: 0, z: 680, y: 5.5, timer: 5, cycle: 14, state: 'EW' },
      { x: -960, z: 180, y: 13.0, timer: 3, cycle: 16, state: 'NS' }
    );

    // Puddles along dirt logging trails & coastal tracks
    this.puddles = [
      { x: 820, z: -280, y: 14.0, radius: 14 },
      { x: 560, z: -240, y: 11.5, radius: 16 },
      { x: 1340, z: -720, y: 26.0, radius: 12 },
      { x: -920, z: 960, y: 8.5, radius: 13 },
      { x: 1240, z: 940, y: 11.0, radius: 14 },
    ];

    this._buildGraph();
  }

  _buildGraph() {
    // Merge nearby road points into navigation graph nodes for GPS A* routing
    const mergeDist = 26;
    const addOrGetNode = (pt) => {
      for (const n of this.graphNodes) {
        if (Math.hypot(n.x - pt.x, n.z - pt.z) < mergeDist) return n;
      }
      const node = {
        id: this.graphNodes.length,
        x: pt.x,
        y: pt.y,
        z: pt.z,
        edges: [],
      };
      this.graphNodes.push(node);
      return node;
    };

    for (const road of this.roads) {
      let prevNode = null;
      for (let i = 0; i < road.points.length; i += 2) {
        const pt = road.points[Math.min(i, road.points.length - 1)];
        const node = addOrGetNode(pt);
        if (prevNode && prevNode.id !== node.id) {
          const d = Math.hypot(node.x - prevNode.x, node.z - prevNode.z);
          if (!prevNode.edges.some((e) => e.to === node.id)) {
            prevNode.edges.push({ to: node.id, dist: d, roadType: road.type });
            node.edges.push({ to: prevNode.id, dist: d, roadType: road.type });
          }
        }
        prevNode = node;
      }
      // Ensure endpoint is connected
      const lastPt = road.points[road.points.length - 1];
      const lastNode = addOrGetNode(lastPt);
      if (prevNode && prevNode.id !== lastNode.id) {
        const d = Math.hypot(lastNode.x - prevNode.x, lastNode.z - prevNode.z);
        if (!prevNode.edges.some((e) => e.to === lastNode.id)) {
          prevNode.edges.push({ to: lastNode.id, dist: d, roadType: road.type });
          lastNode.edges.push({ to: prevNode.id, dist: d, roadType: road.type });
        }
      }
    }
  }

  // Query nearest road info at world (x, z)
  queryRoad(x, z) {
    let bestDist = Infinity;
    let bestRoad = null;
    let bestY = 0;

    for (const road of this.roads) {
      for (const seg of road.segments) {
        const ax = seg.a.x;
        const az = seg.a.z;
        const bx = seg.b.x;
        const bz = seg.b.z;
        const abx = bx - ax;
        const abz = bz - az;
        const abLenSq = abx * abx + abz * abz;
        if (abLenSq < 0.001) continue;
        let t = ((x - ax) * abx + (z - az) * abz) / abLenSq;
        t = Math.max(0, Math.min(1, t));
        const px = ax + abx * t;
        const pz = az + abz * t;
        const dist = Math.hypot(x - px, z - pz);
        if (dist < bestDist) {
          bestDist = dist;
          bestRoad = road;
          bestY = seg.a.y + (seg.b.y - seg.a.y) * t;
        }
      }
    }

    const halfW = bestRoad ? bestRoad.width * 0.5 : 0;
    const onRoad = bestRoad !== null && bestDist <= halfW + 1.2;
    return {
      onRoad,
      dist: bestDist,
      road: bestRoad,
      roadY: bestY,
      surfaceType: onRoad ? bestRoad.type : 'offroad',
    };
  }

  isInsideTunnel(x, z) {
    for (const t of this.tunnels) {
      const abx = t.x2 - t.x1;
      const abz = t.z2 - t.z1;
      const lenSq = abx * abx + abz * abz;
      const proj = ((x - t.x1) * abx + (z - t.z1) * abz) / lenSq;
      if (proj >= 0.06 && proj <= 0.94) {
        const px = t.x1 + abx * proj;
        const pz = t.z1 + abz * proj;
        const d = Math.hypot(x - px, z - pz);
        if (d < t.width * 0.85) {
          return { inside: true, y: t.y1 + (t.y2 - t.y1) * proj, tunnel: t };
        }
      }
    }
    return { inside: false };
  }

  isOnBridge(x, z) {
    for (const b of this.bridges) {
      const abx = b.x2 - b.x1;
      const abz = b.z2 - b.z1;
      const lenSq = abx * abx + abz * abz;
      const proj = ((x - b.x1) * abx + (z - b.z1) * abz) / lenSq;
      if (proj >= 0 && proj <= 1) {
        const px = b.x1 + abx * proj;
        const pz = b.z1 + abz * proj;
        const d = Math.hypot(x - px, z - pz);
        if (d <= b.width * 0.6) {
          return { onBridge: true, y: b.y, bridge: b };
        }
      }
    }
    return { onBridge: false };
  }

  // A* GPS shortest road path from (sx, sz) to (tx, tz)
  findGPSPath(sx, sz, tx, tz) {
    if (this.graphNodes.length === 0) return [{ x: sx, z: sz }, { x: tx, z: tz }];

    const nearestNode = (x, z) => {
      let best = this.graphNodes[0];
      let bestD = Infinity;
      for (const n of this.graphNodes) {
        const d = Math.hypot(n.x - x, n.z - z);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      return best;
    };

    const startNode = nearestNode(sx, sz);
    const goalNode = nearestNode(tx, tz);

    const open = new Set([startNode.id]);
    const cameFrom = new Map();
    const gScore = new Map([[startNode.id, 0]]);
    const fScore = new Map([[startNode.id, Math.hypot(goalNode.x - startNode.x, goalNode.z - startNode.z)]]);

    while (open.size > 0) {
      let currentId = null;
      let lowestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < lowestF) {
          lowestF = f;
          currentId = id;
        }
      }
      if (currentId === goalNode.id) {
        const path = [];
        let cur = currentId;
        while (cur !== undefined) {
          const nd = this.graphNodes[cur];
          path.unshift({ x: nd.x, z: nd.z });
          cur = cameFrom.get(cur);
        }
        path.unshift({ x: sx, z: sz });
        path.push({ x: tx, z: tz });
        return path;
      }

      open.delete(currentId);
      const currNode = this.graphNodes[currentId];
      for (const edge of currNode.edges) {
        // Slightly prefer asphalt over dirt for GPS routing
        const weight = edge.dist * (edge.roadType === 'dirt' ? 1.35 : 1.0);
        const tentativeG = (gScore.get(currentId) ?? Infinity) + weight;
        if (tentativeG < (gScore.get(edge.to) ?? Infinity)) {
          cameFrom.set(edge.to, currentId);
          gScore.set(edge.to, tentativeG);
          const nb = this.graphNodes[edge.to];
          fScore.set(edge.to, tentativeG + Math.hypot(goalNode.x - nb.x, goalNode.z - nb.z));
          open.add(edge.to);
        }
      }
    }

    return [{ x: sx, z: sz }, { x: tx, z: tz }];
  }

  updateTrafficLights(dt) {
    for (const inter of this.intersections) {
      inter.timer += dt;
      if (inter.timer >= inter.cycle) {
        inter.timer = 0;
        inter.state = inter.state === 'NS' ? 'EW' : 'NS';
      }
    }
  }
}
