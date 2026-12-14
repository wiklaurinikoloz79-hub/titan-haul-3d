import * as THREE from 'three';
import { CARGO_TYPES, HIDDEN_LOCATIONS, LOCATIONS } from '../data/Catalog.js';

export class MissionManager {
  constructor(scene, terrain, roadNetwork, soundEngine) {
    this.scene = scene;
    this.terrain = terrain;
    this.roadNetwork = roadNetwork;
    this.soundEngine = soundEngine;

    this.availableJobs = [];
    this.activeJob = null; // { id, cargo, fromLoc, toLoc, stage: 'pickup'|'deliver', distKm, reward, xp, bayPos, bayYaw }
    this.gpsRoute = [];
    this.customWaypoint = null;

    // 3D Glowing Parking/Loading Bay Marker
    this.bayGroup = new THREE.Group();
    this.bayBoxMat = new THREE.MeshBasicMaterial({ color: '#facc15', transparent: true, opacity: 0.35, side: THREE.DoubleSide });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 16.5), this.bayBoxMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.18;
    this.bayGroup.add(floor);

    this.bayPosts = [];
    const postGeo = new THREE.CylinderGeometry(0.14, 0.14, 2.8, 8);
    this.postMat = new THREE.MeshBasicMaterial({ color: '#facc15' });
    for (const [px, pz] of [[-2.6, -8.2], [2.6, -8.2], [-2.6, 8.2], [2.6, 8.2]]) {
      const post = new THREE.Mesh(postGeo, this.postMat);
      post.position.set(px, 1.4, pz);
      this.bayGroup.add(post);
      this.bayPosts.push(post);
    }
    this.bayGroup.visible = false;
    this.scene.add(this.bayGroup);

    this.parkingProgress = 0; // 0..1 hold inside bay for 1.8s
    this.refreshJobs();
  }

  refreshJobs(activeTruckSpec = null, activeTrailerSpec = null) {
    this.availableJobs = [];
    const hubs = LOCATIONS.filter((l) => l.cargoHub);

    for (let i = 0; i < 8; i++) {
      const fromLoc = hubs[i % hubs.length];
      let toLoc = hubs[(i + 1 + Math.floor(Math.random() * (hubs.length - 1))) % hubs.length];
      if (toLoc.id === fromLoc.id) toLoc = hubs[(i + 2) % hubs.length];

      // Pick compatible cargo if specs provided, plus a few diverse contracts
      let compatibleCargos = CARGO_TYPES;
      if (activeTruckSpec && i < 5) {
        const style = activeTruckSpec.hasBuiltInCargo
          ? (activeTruckSpec.style === 'dump' ? 'dump' : 'boxtruck')
          : (activeTrailerSpec?.style || 'dryvan');
        const filtered = CARGO_TYPES.filter((c) => c.trailerStyles.includes(style));
        if (filtered.length > 0) compatibleCargos = filtered;
      }
      const cargo = compatibleCargos[Math.floor(Math.random() * compatibleCargos.length)];
      const distKm = Math.max(0.8, Math.hypot(toLoc.x - fromLoc.x, toLoc.z - fromLoc.z) / 1000 * 1.25);
      const reward = Math.round(450 + distKm * cargo.payPerKm * 480);
      const xp = Math.round(40 + distKm * 65);

      this.availableJobs.push({
        id: `job_${Date.now()}_${i}`,
        cargo,
        fromLoc,
        toLoc,
        distKm: Number(distKm.toFixed(2)),
        reward,
        xp,
      });
    }
  }

  acceptJob(job, truckSpec, trailerSpec, physics, truckModel, trailerModel, onToast) {
    // Verify vehicle/trailer compatibility
    if (truckSpec.hasBuiltInCargo) {
      const reqStyle = truckSpec.style === 'dump' ? 'dump' : 'boxtruck';
      if (!job.cargo.trailerStyles.includes(reqStyle)) {
        onToast(`Incompatible truck! Needs ${job.cargo.trailerStyles.join('/')} trailer.`, 'warn');
        return false;
      }
    } else {
      if (!physics.trailerAttached) {
        onToast('Couple your trailer first before accepting a contract!', 'warn');
        return false;
      }
      if (!job.cargo.trailerStyles.includes(trailerSpec.style)) {
        onToast(`Switch trailer in Garage! This cargo needs: ${job.cargo.trailerStyles.join(', ')}`, 'warn');
        return false;
      }
    }

    const from = job.fromLoc;
    const bayX = from.x + 14;
    const bayZ = from.z + 44;
    const bayY = this.terrain.getHeightAt(bayX, bayZ);

    this.activeJob = {
      ...job,
      stage: 'pickup',
      bayX,
      bayY,
      bayZ,
      bayYaw: 0,
    };
    this.parkingProgress = 0;
    this._placeBay(bayX, bayY, bayZ, 0, '#facc15');
    this.recomputeGPS(physics.x, physics.z);
    onToast(`Contract Accepted: Pick up ${job.cargo.name} at ${from.name}`, 'info');
    return true;
  }

  cancelJob(physics, truckModel, trailerModel) {
    this.activeJob = null;
    this.bayGroup.visible = false;
    this.parkingProgress = 0;
    physics.cargoWeightKg = 0;
    if (trailerModel) trailerModel.setCargoVisual(null);
    if (truckModel?.builtInLoadMesh) truckModel.builtInLoadMesh.visible = false;
    this.recomputeGPS(physics.x, physics.z);
  }

  setCustomWaypoint(x, z, px, pz) {
    this.customWaypoint = { x, z };
    this.recomputeGPS(px, pz);
  }

  clearCustomWaypoint(px, pz) {
    this.customWaypoint = null;
    this.recomputeGPS(px, pz);
  }

  recomputeGPS(px, pz) {
    const target = this.getGPSTarget();
    if (!target) {
      this.gpsRoute = [];
      return;
    }
    this.gpsRoute = this.roadNetwork.findGPSPath(px, pz, target.x, target.z);
  }

  getGPSTarget() {
    if (this.activeJob) {
      return { x: this.activeJob.bayX, z: this.activeJob.bayZ, label: this.activeJob.stage === 'pickup' ? 'Pickup Bay' : 'Delivery Bay' };
    }
    if (this.customWaypoint) {
      return { x: this.customWaypoint.x, z: this.customWaypoint.z, label: 'Waypoint' };
    }
    return null;
  }

  _placeBay(x, y, z, yaw, colorHex) {
    this.bayGroup.position.set(x, y, z);
    this.bayGroup.rotation.y = yaw;
    this.bayBoxMat.color.set(colorHex);
    this.postMat.color.set(colorHex);
    this.bayGroup.visible = true;
  }

  update(dt, physics, truckSpec, truckModel, trailerModel, saveState, callbacks) {
    // 1. Check Town & Hidden Location Discovery
    for (const loc of LOCATIONS) {
      if (!saveState.discoveredTowns.includes(loc.id)) {
        if (Math.hypot(physics.x - loc.x, physics.z - loc.z) < loc.radius * 0.7) {
          saveState.discoveredTowns.push(loc.id);
          saveState.xp += 80;
          callbacks.onToast(`Discovered ${loc.name}! (+80 XP)`, 'success');
          this.soundEngine.playSuccess();
        }
      }
    }

    for (const hid of HIDDEN_LOCATIONS) {
      if (!saveState.discoveredHidden.includes(hid.id)) {
        if (Math.hypot(physics.x - hid.x, physics.z - hid.z) < hid.radius) {
          saveState.discoveredHidden.push(hid.id);
          saveState.cash += hid.rewardCash;
          saveState.xp += hid.rewardXP;
          callbacks.onToast(`SECRET FOUND: ${hid.name}! +$${hid.rewardCash} & +${hid.rewardXP} XP`, 'success');
          this.soundEngine.playSuccess();
          callbacks.onStateChanged();
        }
      }
    }

    // Clear custom waypoint when reached
    if (this.customWaypoint && Math.hypot(physics.x - this.customWaypoint.x, physics.z - this.customWaypoint.z) < 20) {
      this.customWaypoint = null;
      this.recomputeGPS(physics.x, physics.z);
      callbacks.onToast('Destination waypoint reached!', 'info');
    }

    // 2. Active Job Loading / Parking & Unloading Challenge
    if (!this.activeJob) return;

    const job = this.activeJob;
    // Check alignment of trailer (if semi) or truck (if rigid) inside the glowing bay
    const checkX = (!truckSpec.hasBuiltInCargo && physics.trailerAttached) ? physics.tx : physics.x;
    const checkZ = (!truckSpec.hasBuiltInCargo && physics.trailerAttached) ? physics.tz : physics.z;
    const distToBay = Math.hypot(checkX - job.bayX, checkZ - job.bayZ);
    const speedKmh = Math.abs(physics.speed) * 3.6;

    // Pulse bay posts
    const pulse = 0.25 + 0.2 * Math.sin(performance.now() * 0.006);
    this.bayBoxMat.opacity = distToBay < 7 ? 0.65 : pulse;

    if (distToBay < 6.2 && speedKmh < 4.0) {
      this.parkingProgress = Math.min(1, this.parkingProgress + dt / 1.4);
      if (this.parkingProgress >= 1) {
        this.parkingProgress = 0;
        if (job.stage === 'pickup') {
          // Load cargo!
          job.stage = 'deliver';
          physics.cargoWeightKg = job.cargo.weightKg;
          if (trailerModel && !truckSpec.hasBuiltInCargo) {
            trailerModel.setCargoVisual(job.cargo.visual);
          }
          if (truckModel?.builtInLoadMesh) {
            truckModel.builtInLoadMesh.visible = true;
          }

          const dest = job.toLoc;
          job.bayX = dest.x - 16;
          job.bayZ = dest.z + 44;
          job.bayY = this.terrain.getHeightAt(job.bayX, job.bayZ);
          this._placeBay(job.bayX, job.bayY, job.bayZ, 0, '#22c55e');
          this.recomputeGPS(physics.x, physics.z);
          this.soundEngine.playSuccess();
          callbacks.onToast(`Loaded ${job.cargo.name} (${(job.cargo.weightKg / 1000).toFixed(1)}t)! Drive to ${dest.name}`, 'success');
        } else {
          // Delivered! Calculate precision parking bonus
          const alignment = Math.abs(Math.cos((physics.trailerAttached ? physics.trailerYaw : physics.yaw) - job.bayYaw));
          const precisionBonus = distToBay < 3.0 && alignment > 0.92 ? Math.round(job.reward * 0.2) : 0;
          const totalPay = job.reward + precisionBonus;

          if (truckModel?.dumpBed) {
            physics.tippingActive = true;
            setTimeout(() => { physics.tippingActive = false; }, 2200);
          }

          saveState.cash += totalPay;
          saveState.xp += job.xp;
          saveState.totalDeliveries += 1;
          saveState.level = Math.floor(saveState.xp / 500) + 1;

          physics.cargoWeightKg = 0;
          if (trailerModel) trailerModel.setCargoVisual(null);
          if (truckModel?.builtInLoadMesh) truckModel.builtInLoadMesh.visible = false;

          this.activeJob = null;
          this.bayGroup.visible = false;
          this.recomputeGPS(physics.x, physics.z);
          this.refreshJobs(truckSpec, null);
          this.soundEngine.playSuccess();
          callbacks.onToast(
            `DELIVERY COMPLETE! +$${totalPay.toLocaleString()}${precisionBonus > 0 ? ` (incl. $${precisionBonus} Precision Parking Bonus!)` : ''}`,
            'success'
          );
          callbacks.onStateChanged();
        }
      }
    } else {
      this.parkingProgress = Math.max(0, this.parkingProgress - dt * 1.5);
    }
  }
}
