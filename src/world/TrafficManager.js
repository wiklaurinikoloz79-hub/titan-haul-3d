import * as THREE from 'three';
import { LOCATIONS } from '../data/Catalog.js';

export class TrafficManager {
  constructor(scene, roadNetwork, terrain) {
    this.scene = scene;
    this.roadNetwork = roadNetwork;
    this.terrain = terrain;

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.vehicles = []; // { mesh, road, segIdx, t, dir, speed, maxSpeed, isTruck, headMat, length }
    this.pedestrians = []; // { mesh, leftLeg, rightLeg, centerX, centerZ, angle, radius, speed, walkPhase }

    this.asphaltRoads = this.roadNetwork.roads.filter((r) => r.type === 'asphalt' && r.points.length >= 4);
    this.setCounts(24, 20);
  }

  setCounts(trafficCount, pedestrianCount) {
    // Clear existing
    for (const v of this.vehicles) this.group.remove(v.mesh);
    for (const p of this.pedestrians) this.group.remove(p.mesh);
    this.vehicles = [];
    this.pedestrians = [];

    const carColors = ['#ef4444', '#3b82f6', '#eab308', '#10b981', '#f8fafc', '#475569', '#8b5cf6'];

    for (let i = 0; i < trafficCount; i++) {
      const road = this.asphaltRoads[i % this.asphaltRoads.length];
      const isTruck = i % 4 === 0;
      const color = carColors[i % carColors.length];
      const vObj = this._createVehicleMesh(isTruck, color);
      const segIdx = Math.floor(Math.random() * Math.max(1, road.points.length - 2));
      const dir = Math.random() > 0.5 ? 1 : -1;

      this.group.add(vObj.mesh);
      this.vehicles.push({
        ...vObj,
        road,
        segIdx,
        t: Math.random(),
        dir,
        speed: 10,
        maxSpeed: isTruck ? 15 + Math.random() * 4 : 18 + Math.random() * 7,
        isTruck,
        length: isTruck ? 8.5 : 4.4,
      });
    }

    // Pedestrians in Port Aurelia & Oakridge Village
    const townCenters = LOCATIONS.filter((l) => l.type === 'city' || l.type === 'village');
    const shirtColors = ['#ef4444', '#38bdf8', '#facc15', '#a855f7', '#22c55e', '#f97316'];

    for (let i = 0; i < pedestrianCount; i++) {
      const town = townCenters[i % townCenters.length];
      const ped = this._createPedestrianMesh(shirtColors[i % shirtColors.length]);
      const angle = Math.random() * Math.PI * 2;
      const radius = 26 + Math.random() * 55;
      this.group.add(ped.mesh);
      this.pedestrians.push({
        ...ped,
        centerX: town.x + (Math.random() - 0.5) * 40,
        centerZ: town.z + (Math.random() - 0.5) * 40,
        angle,
        radius,
        speed: (0.04 + Math.random() * 0.04) * (Math.random() > 0.5 ? 1 : -1),
        walkPhase: Math.random() * 6,
      });
    }
  }

  _createVehicleMesh(isTruck, colorHex) {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4, metalness: 0.35 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.15, metalness: 0.8 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });
    const headMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    const tailMat = new THREE.MeshBasicMaterial({ color: '#ef4444' });

    if (isTruck) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.4, 2.5), bodyMat);
      cab.position.set(0, 1.5, 2.1);
      cab.castShadow = true;
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 2.8, 5.4),
        new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.6 })
      );
      box.position.set(0, 1.9, -1.8);
      box.castShadow = true;
      const ws = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.9, 0.1), glassMat);
      ws.position.set(0, 2.1, 3.36);
      g.add(cab, box, ws);
      for (const wz of [-3.2, -1.0, 2.2]) {
        for (const wx of [-1.1, 1.1]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.35, 10), wheelMat);
          w.rotation.z = Math.PI / 2;
          w.position.set(wx, 0.48, wz);
          g.add(w);
        }
      }
      for (const lx of [-0.8, 0.8]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.1), headMat);
        hl.position.set(lx, 0.85, 3.38);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.2, 0.1), tailMat);
        tl.position.set(lx, 0.9, -4.52);
        g.add(hl, tl);
      }
    } else {
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.72, 4.1), bodyMat);
      chassis.position.set(0, 0.62, 0);
      chassis.castShadow = true;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.62, 2.1), glassMat);
      cabin.position.set(0, 1.25, -0.15);
      g.add(chassis, cabin);
      for (const wz of [-1.3, 1.3]) {
        for (const wx of [-0.9, 0.9]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 10), wheelMat);
          w.rotation.z = Math.PI / 2;
          w.position.set(wx, 0.34, wz);
          g.add(w);
        }
      }
      for (const lx of [-0.62, 0.62]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headMat);
        hl.position.set(lx, 0.65, 2.06);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), tailMat);
        tl.position.set(lx, 0.65, -2.06);
        g.add(hl, tl);
      }
    }

    return { mesh: g, headMat };
  }

  _createPedestrianMesh(shirtHex) {
    const g = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.8 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: shirtHex, roughness: 0.85 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.9 });

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), skinMat);
    head.position.y = 1.62;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.24), shirtMat);
    torso.position.y = 1.15;
    torso.castShadow = true;

    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.16), pantsMat);
    leftLeg.position.set(-0.1, 0.45, 0);
    const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.72, 0.16), pantsMat);
    rightLeg.position.set(0.1, 0.45, 0);

    g.add(head, torso, leftLeg, rightLeg);
    return { mesh: g, leftLeg, rightLeg };
  }

  update(dt, playerPos, isNight) {
    // Update AI vehicles
    for (const v of this.vehicles) {
      const pts = v.road.points;
      const maxSeg = pts.length - 2;
      if (maxSeg < 1) continue;

      const a = pts[v.segIdx];
      const b = pts[v.segIdx + 1];
      const segLen = Math.max(1, a.distanceTo(b));

      const px = THREE.MathUtils.lerp(a.x, b.x, v.t);
      const pz = THREE.MathUtils.lerp(a.z, b.z, v.t);

      // Travel direction
      const fwdX = (b.x - a.x) / segLen * v.dir;
      const fwdZ = (b.z - a.z) / segLen * v.dir;

      // Lane offset (right-hand drive)
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const laneOffset = 3.2;
      const wx = px + rightX * laneOffset;
      const wz = pz + rightZ * laneOffset;

      // Stop if player truck is directly ahead, or at a red traffic light!
      let targetSpeed = v.maxSpeed;
      const distToPlayer = Math.hypot(playerPos.x - wx, playerPos.z - wz);
      if (distToPlayer < 24) {
        const toPlayerDot = ((playerPos.x - wx) * fwdX + (playerPos.z - wz) * fwdZ) / Math.max(1, distToPlayer);
        if (toPlayerDot > 0.6) targetSpeed = 0;
      }

      for (const inter of this.roadNetwork.intersections) {
        const dInt = Math.hypot(inter.x - wx, inter.z - wz);
        if (dInt < 24 && dInt > 9) {
          const approachDot = ((inter.x - wx) * fwdX + (inter.z - wz) * fwdZ) / dInt;
          if (approachDot > 0.65) {
            const movingNS = Math.abs(fwdZ) > Math.abs(fwdX);
            if ((movingNS && inter.state !== 'NS') || (!movingNS && inter.state !== 'EW')) {
              targetSpeed = 0;
            }
          }
        }
      }

      v.speed += (targetSpeed - v.speed) * Math.min(1, dt * 3.5);
      const dtProg = (v.speed * dt * v.dir) / segLen;
      v.t += dtProg;

      if (v.t > 1) {
        v.t = 0;
        v.segIdx++;
        if (v.segIdx > maxSeg) {
          v.dir = -1;
          v.segIdx = maxSeg;
          v.t = 1;
        }
      } else if (v.t < 0) {
        v.t = 1;
        v.segIdx--;
        if (v.segIdx < 0) {
          v.dir = 1;
          v.segIdx = 0;
          v.t = 0;
        }
      }

      const wy = this.terrain.getHeightAt(wx, wz);
      v.mesh.position.set(wx, wy, wz);
      v.mesh.rotation.y = Math.atan2(fwdX, fwdZ);
      v.headMat.color.set(isNight ? '#fffbeb' : '#cbd5e1');
    }

    // Update Pedestrians
    for (const p of this.pedestrians) {
      p.angle += p.speed * dt;
      const x = p.centerX + Math.cos(p.angle) * p.radius;
      const z = p.centerZ + Math.sin(p.angle) * p.radius;
      const y = this.terrain.getHeightAt(x, z);
      p.mesh.position.set(x, y, z);

      const tangentAngle = p.angle + (p.speed > 0 ? Math.PI / 2 : -Math.PI / 2);
      p.mesh.rotation.y = Math.atan2(-Math.sin(p.angle) * Math.sign(p.speed), Math.cos(p.angle) * Math.sign(p.speed));
      p.mesh.rotation.y = -tangentAngle + Math.PI / 2;

      p.walkPhase += dt * 7.5;
      const swing = Math.sin(p.walkPhase) * 0.45;
      p.leftLeg.rotation.x = swing;
      p.rightLeg.rotation.x = -swing;
    }
  }

  checkPlayerCollision(px, pz, radius = 2.6) {
    for (const v of this.vehicles) {
      const dx = px - v.mesh.position.x;
      const dz = pz - v.mesh.position.z;
      const dist = Math.hypot(dx, dz);
      const hitDist = radius + (v.isTruck ? 2.4 : 1.7);
      if (dist < hitDist && dist > 0.01) {
        return {
          hit: true,
          nx: dx / dist,
          nz: dz / dist,
          penetration: hitDist - dist,
          vehicleSpeed: v.speed,
        };
      }
    }
    return { hit: false };
  }
}
