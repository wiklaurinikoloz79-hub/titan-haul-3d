import * as THREE from 'three';
import { UPGRADES, WORLD_HALF } from '../data/Catalog.js';

export class VehiclePhysics {
  constructor(terrain, roadNetwork, trafficManager, soundEngine) {
    this.terrain = terrain;
    this.roadNetwork = roadNetwork;
    this.trafficManager = trafficManager;
    this.soundEngine = soundEngine;

    // Truck state
    this.x = -25;
    this.y = 5;
    this.z = 920;
    this.yaw = 0; // 0 faces +Z
    this.speed = 0; // m/s (forward positive, reverse negative)
    this.steerAngle = 0; // radians (-0.58 .. +0.58)
    this.wheelSpin = 0;

    // Suspension visual state
    this.pitch = 0;
    this.roll = 0;
    this.suspPitch = 0;
    this.suspRoll = 0;
    this.suspBounce = 0;

    // Trailer state
    this.trailerAttached = true;
    this.tx = -25;
    this.ty = 5;
    this.tz = 911;
    this.trailerYaw = 0;
    this.trailerPitch = 0;
    this.trailerRoll = 0;

    // Specs & upgrades
    this.truckSpec = null;
    this.trailerSpec = null;
    this.truckConfig = null;
    this.cargoWeightKg = 0;

    // Drivetrain & systems
    this.engineOn = true;
    this.gear = 1; // -1 = R, 0 = N, 1..12 = D1..D12
    this.rpmNorm = 0.15;
    this.fuel = 480;
    this.maxFuel = 520;
    this.health = 100;
    this.dirt = 0.05;
    this.cruiseControl = false;
    this.cruiseSpeedMs = 0;
    this.handbrake = false;

    // Lighting & wipers
    this.headlights = false;
    this.highBeams = false;
    this.leftSignal = false;
    this.rightSignal = false;
    this.hazards = false;
    this.wipersOn = false;
    this.wiperPhase = 0;
    this.signalTimer = 0;
    this.signalBlink = false;

    // Dump bed tipping animation (0..1)
    this.dumpTipAmount = 0;
    this.tippingActive = false;

    // Surface & feedback
    this.currentSurface = 'asphalt';
    this.shakeIntensity = 0;
    this.distanceDrivenKm = 0;
  }

  configure(truckSpec, trailerSpec, truckConfig, savedVehState) {
    this.truckSpec = truckSpec;
    this.trailerSpec = trailerSpec;
    this.truckConfig = truckConfig;

    const tankMult = UPGRADES.tank[truckConfig.tank || 0]?.fuelMult || 1.0;
    this.maxFuel = Math.round(truckSpec.fuelCapacity * tankMult);

    if (savedVehState) {
      this.x = savedVehState.x;
      this.z = savedVehState.z;
      this.yaw = savedVehState.yaw || 0;
      this.fuel = Math.min(this.maxFuel, savedVehState.fuel ?? this.maxFuel);
      this.health = savedVehState.health ?? 100;
      this.dirt = savedVehState.dirt ?? 0;
      this.trailerAttached = truckSpec.canTowSemi ? (savedVehState.trailerAttached ?? true) : false;
    }

    this.y = this.terrain.getHeightAt(this.x, this.z);
    if (this.trailerAttached) {
      this.trailerYaw = this.yaw;
      this._snapTrailerToHitch();
    } else {
      this.tx = this.x - Math.sin(this.yaw) * 14;
      this.tz = this.z - Math.cos(this.yaw) * 14;
      this.ty = this.terrain.getHeightAt(this.tx, this.tz);
    }
    this.speed = 0;
  }

  _snapTrailerToHitch() {
    if (!this.trailerSpec) return;
    const hitchDistBack = 2.55;
    const hx = this.x - Math.sin(this.yaw) * hitchDistBack;
    const hz = this.z - Math.cos(this.yaw) * hitchDistBack;
    const kingpinOffset = (this.trailerSpec.length || 12) * 0.42;
    this.tx = hx - Math.sin(this.trailerYaw) * kingpinOffset;
    this.tz = hz - Math.cos(this.trailerYaw) * kingpinOffset;
    this.ty = this.terrain.getHeightAt(this.tx, this.tz);
  }

  toggleTrailerHitch() {
    if (!this.truckSpec || !this.truckSpec.canTowSemi) {
      return { ok: false, msg: 'This rigid truck cannot tow semi-trailers.' };
    }
    if (this.trailerAttached) {
      this.trailerAttached = false;
      this.soundEngine.playHitchClunk();
      return { ok: true, msg: 'Trailer uncoupled! Landing gear lowered.' };
    } else {
      // Check distance from fifth wheel to trailer kingpin
      const hx = this.x - Math.sin(this.yaw) * 2.55;
      const hz = this.z - Math.cos(this.yaw) * 2.55;
      const kingpinOffset = (this.trailerSpec.length || 12) * 0.42;
      const kx = this.tx + Math.sin(this.trailerYaw) * kingpinOffset;
      const kz = this.tz + Math.cos(this.trailerYaw) * kingpinOffset;
      const dist = Math.hypot(hx - kx, hz - kz);
      if (dist < 4.5) {
        this.trailerAttached = true;
        this.soundEngine.playHitchClunk();
        return { ok: true, msg: 'Trailer coupled and locked!' };
      }
      return { ok: false, msg: `Back closer to trailer kingpin (${dist.toFixed(1)}m away)` };
    }
  }

  update(dt, input, weather, isInterior = false) {
    if (!this.truckSpec) return;

    // Indicator blink timer
    const anyInd = this.leftSignal || this.rightSignal || this.hazards;
    if (anyInd) {
      this.signalTimer += dt;
      if (this.signalTimer >= 0.38) {
        this.signalTimer = 0;
        this.signalBlink = !this.signalBlink;
        this.soundEngine.playIndicatorClick(this.signalBlink);
      }
    } else {
      this.signalTimer = 0;
      this.signalBlink = false;
    }

    // Windshield wipers
    if (this.wipersOn) {
      this.wiperPhase += dt * (weather === 'storm' ? 6.5 : 4.2);
    } else {
      this.wiperPhase += (0 - (this.wiperPhase % Math.PI)) * Math.min(1, dt * 6);
    }

    // Dump bed tipping
    const targetTip = this.tippingActive ? 1 : 0;
    this.dumpTipAmount += (targetTip - this.dumpTipAmount) * Math.min(1, dt * 1.8);

    // Fuel & engine check
    if (this.fuel <= 0) {
      this.fuel = 0;
      this.engineOn = false;
    }

    // Steering response (speed-sensitive smoothing)
    const speedKmh = Math.abs(this.speed) * 3.6;
    const maxSteer = THREE.MathUtils.lerp(0.56, 0.24, Math.min(1, speedKmh / 105));
    const targetSteer = input.steer * maxSteer;
    const steerRate = Math.abs(input.steer) > 0.05 ? 3.2 : 4.8;
    this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * steerRate);

    // Surface & Tire Grip
    this.currentSurface = this.terrain.getSurfaceAt(this.x, this.z);
    const tireUpg = UPGRADES.tires[this.truckConfig?.tires || 0] || UPGRADES.tires[0];
    const engineUpg = UPGRADES.engine[this.truckConfig?.engine || 0] || UPGRADES.engine[0];

    let surfaceGrip = 1.0;
    let rollingDrag = 0.012;
    if (this.currentSurface === 'wet') { surfaceGrip = 0.85; rollingDrag = 0.016; }
    else if (this.currentSurface === 'gravel') { surfaceGrip = 0.80; rollingDrag = 0.028; }
    else if (this.currentSurface === 'mud') {
      const offBonus = Math.min(0.42, (this.truckSpec.offroadRating - 0.5) * 0.6 + tireUpg.offroadBonus);
      surfaceGrip = 0.52 + Math.max(0, offBonus);
      rollingDrag = 0.068 - Math.max(0, offBonus * 0.07);
    } else if (this.currentSurface === 'snow') {
      surfaceGrip = 0.56 + tireUpg.offroadBonus * 0.7;
      rollingDrag = 0.036;
    }
    surfaceGrip = Math.min(1.08, surfaceGrip * tireUpg.gripMult);

    // Total mass (kg) -> heavily impacts acceleration, hills, braking!
    const trailerMass = (this.trailerAttached && this.trailerSpec) ? this.trailerSpec.emptyMassKg : 0;
    const totalMass = this.truckSpec.massKg + trailerMass + this.cargoWeightKg;

    // Throttle / Brake / Reverse handling
    let throttle = input.throttle; // 0..1
    let brake = input.brake;       // 0..1

    if (brake > 0.1 || this.handbrake) {
      this.cruiseControl = false;
    }
    if (this.cruiseControl && this.engineOn && this.speed > 3) {
      if (this.speed < this.cruiseSpeedMs) {
        throttle = Math.max(throttle, Math.min(0.85, (this.cruiseSpeedMs - this.speed) * 0.4));
      }
    }

    // Automatic Forward / Reverse transitions
    let driveForce = 0;
    let reversing = false;

    const healthFactor = 0.55 + 0.45 * (this.health / 100);
    const maxPowerWatts = this.truckSpec.powerHP * 745.7 * engineUpg.powerMult * healthFactor;
    const maxTractiveForce = this.truckSpec.maxTorqueNm * engineUpg.powerMult * 4.8 * surfaceGrip;

    if (this.engineOn && !this.handbrake) {
      if (brake > 0.05 && this.speed <= 0.6) {
        // Engage Reverse
        reversing = true;
        this.gear = -1;
        const revRatio = brake;
        const maxRevMs = 7.8; // ~28 km/h reverse
        if (this.speed > -maxRevMs) {
          driveForce = -maxTractiveForce * 0.58 * revRatio;
        }
      } else if (throttle > 0.02) {
        if (this.speed < -0.5) {
          // Braking out of reverse
          driveForce = maxTractiveForce * 0.9 * throttle;
        } else {
          // Forward acceleration limited by power/speed & max speed
          const maxSpdMs = this.truckSpec.maxSpeedKmh / 3.6;
          const speedRatio = Math.max(0, this.speed / maxSpdMs);
          if (speedRatio < 1.0) {
            const powerLimited = maxPowerWatts / Math.max(2.6, Math.abs(this.speed));
            driveForce = Math.min(maxTractiveForce, powerLimited) * throttle * (1 - Math.pow(speedRatio, 4));
          }
        }
      }
    }

    // Braking & Engine Braking
    let brakeForce = 0;
    if (this.handbrake) {
      brakeForce = totalMass * 7.5;
    } else if (brake > 0.02 && this.speed > 0.6) {
      brakeForce = totalMass * 6.8 * brake * surfaceGrip;
    }

    // Slope gravity along forward axis
    const fwdX = Math.sin(this.yaw);
    const fwdZ = Math.cos(this.yaw);
    const hFront = this.terrain.getHeightAt(this.x + fwdX * 3.0, this.z + fwdZ * 3.0);
    const hBack = this.terrain.getHeightAt(this.x - fwdX * 3.0, this.z - fwdZ * 3.0);
    const slopeSin = THREE.MathUtils.clamp((hFront - hBack) / 6.0, -0.45, 0.45);
    const gravityForce = -totalMass * 9.81 * slopeSin;

    // Aerodynamic + Rolling resistance
    const aeroDrag = 0.5 * 1.225 * 6.5 * this.speed * Math.abs(this.speed);
    const rollRes = totalMass * 9.81 * rollingDrag * Math.sign(this.speed);

    let netForce = driveForce + gravityForce - aeroDrag - rollRes;
    if (brakeForce > 0 && Math.abs(this.speed) > 0.05) {
      netForce -= Math.sign(this.speed) * brakeForce;
    }

    const accel = netForce / totalMass;
    const prevSpeed = this.speed;
    this.speed += accel * dt;

    // Prevent micro-creep when stopped on flat or braking
    if ((this.handbrake || (brake > 0.1 && prevSpeed > 0)) && Math.sign(this.speed) !== Math.sign(prevSpeed)) {
      this.speed = 0;
    }
    if (Math.abs(this.speed) < 0.04 && throttle < 0.02 && brake < 0.02 && Math.abs(slopeSin) < 0.03) {
      this.speed = 0;
    }

    // Automatic 12-speed transmission & RPM calculation
    if (!reversing) {
      if (Math.abs(this.speed) < 0.25 && throttle < 0.02) {
        this.gear = 0; // Neutral / Idle
      } else if (this.speed >= 0) {
        this.gear = Math.max(1, Math.min(12, Math.floor(speedKmh / 9.2) + 1));
      }
    }
    const gearMinKmh = this.gear <= 1 ? 0 : (this.gear - 1) * 9.2;
    const gearSpan = 10.5;
    const gearProgress = THREE.MathUtils.clamp((speedKmh - gearMinKmh) / gearSpan, 0, 1);
    const targetRpm = this.engineOn
      ? (this.gear === 0 ? 0.14 + throttle * 0.45 : 0.22 + gearProgress * 0.65 + throttle * 0.12)
      : 0;
    this.rpmNorm += (Math.min(1, targetRpm) - this.rpmNorm) * Math.min(1, dt * 8);

    // Steering kinematics (bicycle model with wheelbase 5.2m)
    const wheelbase = 5.2;
    if (Math.abs(this.speed) > 0.05) {
      const turnRate = (this.speed / wheelbase) * Math.tan(this.steerAngle) * surfaceGrip;
      this.yaw += turnRate * dt;
    }

    // Integrate position
    const moveX = Math.sin(this.yaw) * this.speed * dt;
    const moveZ = Math.cos(this.yaw) * this.speed * dt;
    this.x += moveX;
    this.z += moveZ;
    this.distanceDrivenKm += Math.hypot(moveX, moveZ) / 1000;

    // World boundary guard
    const limit = WORLD_HALF - 45;
    if (Math.abs(this.x) > limit) { this.x = Math.sign(this.x) * limit; this.speed *= -0.2; }
    if (Math.abs(this.z) > limit) { this.z = Math.sign(this.z) * limit; this.speed *= -0.2; }

    // Prevent driving into deep lake water (y < 0.0)
    const groundY = this.terrain.getHeightAt(this.x, this.z);
    if (groundY < -0.3) {
      this.x -= moveX * 1.4;
      this.z -= moveZ * 1.4;
      this.speed *= -0.25;
    }

    // AI Traffic Collision check
    const col = this.trafficManager.checkPlayerCollision(this.x, this.z, 2.5);
    if (col.hit) {
      this.x += col.nx * col.penetration;
      this.z += col.nz * col.penetration;
      const impact = Math.abs(this.speed - col.vehicleSpeed);
      if (impact > 3.5) {
        const dmg = Math.min(18, (impact - 3) * 0.85);
        this.health = Math.max(5, this.health - dmg);
        this.shakeIntensity = Math.min(1, impact / 18);
        this.soundEngine.playCrash(this.shakeIntensity);
      }
      this.speed *= 0.35;
    }

    // Sample 4-corner terrain for realistic Pitch & Roll + Suspension
    this.y = this.terrain.getHeightAt(this.x, this.z);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const hL = this.terrain.getHeightAt(this.x + rightX * 1.2, this.z + rightZ * 1.2);
    const hR = this.terrain.getHeightAt(this.x - rightX * 1.2, this.z - rightZ * 1.2);

    const targetPitch = -Math.atan2(hFront - hBack, 6.0);
    const targetRoll = Math.atan2(hL - hR, 2.4);
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 10);
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 10);

    // Dynamic chassis squat/dive/body roll & gravel bumpiness
    const latAccel = (this.speed * this.speed * Math.tan(this.steerAngle)) / wheelbase;
    const targetSuspRoll = THREE.MathUtils.clamp(-latAccel * 0.015, -0.09, 0.09);
    const targetSuspPitch = THREE.MathUtils.clamp(-accel * 0.012, -0.07, 0.07);
    this.suspRoll += (targetSuspRoll - this.suspRoll) * Math.min(1, dt * 7);
    this.suspPitch += (targetSuspPitch - this.suspPitch) * Math.min(1, dt * 7);

    const bumpAmp = (this.currentSurface === 'gravel' || this.currentSurface === 'mud') ? Math.min(0.06, speedKmh * 0.0012) : 0.004;
    this.suspBounce = Math.sin(performance.now() * 0.022) * bumpAmp;

    // Articulated Trailer Kinematics
    if (this.trailerAttached && this.trailerSpec) {
      const hitchDistBack = 2.55;
      const hx = this.x - Math.sin(this.yaw) * hitchDistBack;
      const hz = this.z - Math.cos(this.yaw) * hitchDistBack;
      const kingpinOffset = (this.trailerSpec.length || 12) * 0.42;

      // Vector from trailer rear axle toward fifth wheel
      const rearOffset = Math.abs(this.trailerSpec.length * 0.36);
      const ax = this.tx - Math.sin(this.trailerYaw) * rearOffset;
      const az = this.tz - Math.cos(this.trailerYaw) * rearOffset;

      const targetYaw = Math.atan2(hx - ax, hz - az);
      let yawDiff = targetYaw - this.trailerYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      // Prevent extreme jackknife clipping (> 78 deg)
      let relAngle = this.yaw - targetYaw;
      while (relAngle > Math.PI) relAngle -= Math.PI * 2;
      while (relAngle < -Math.PI) relAngle += Math.PI * 2;
      if (Math.abs(relAngle) > 1.36) {
        this.trailerYaw = this.yaw - Math.sign(relAngle) * 1.36;
      } else {
        this.trailerYaw = targetYaw;
      }

      this.tx = hx - Math.sin(this.trailerYaw) * kingpinOffset;
      this.tz = hz - Math.cos(this.trailerYaw) * kingpinOffset;
      this.ty = this.terrain.getHeightAt(this.tx, this.tz);

      const tfX = Math.sin(this.trailerYaw);
      const tfZ = Math.cos(this.trailerYaw);
      const thF = this.terrain.getHeightAt(this.tx + tfX * 4.5, this.tz + tfZ * 4.5);
      const thB = this.terrain.getHeightAt(this.tx - tfX * 4.5, this.tz - tfZ * 4.5);
      this.trailerPitch += (-Math.atan2(thF - thB, 9.0) - this.trailerPitch) * Math.min(1, dt * 8);
      this.trailerRoll += (this.roll * 0.7 - this.trailerRoll) * Math.min(1, dt * 6);
    }

    // Wheel spin rotation
    this.wheelSpin += (this.speed / 0.55) * dt;

    // Fuel consumption (liters/sec scaled for realistic gameplay feel)
    if (this.engineOn) {
      const loadFactor = 1 + (this.cargoWeightKg / 30000) * 0.45;
      const litersPerSec = (0.012 + throttle * 0.085 * (0.4 + this.rpmNorm)) * loadFactor;
      this.fuel = Math.max(0, this.fuel - litersPerSec * dt);
    }

    // Mud & Dirt accumulation when driving off-road or in rain
    if (Math.abs(this.speed) > 1.5) {
      const dirtGain =
        this.currentSurface === 'mud' ? 0.025 :
        this.currentSurface === 'gravel' ? 0.008 :
        (weather === 'rain' || weather === 'storm') ? 0.004 : 0.0005;
      this.dirt = Math.min(1, this.dirt + dirtGain * dt);
    }

    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.5);

    // Update sound engine
    this.soundEngine.update(dt, {
      rpmNorm: this.rpmNorm,
      throttle,
      speedKmh,
      gear: this.gear,
      surface: this.currentSurface,
      weather,
      engineOn: this.engineOn,
      isInterior,
      reversing: this.gear === -1,
    });
  }

  getGearLabel() {
    if (this.handbrake) return 'P';
    if (this.gear === -1) return 'R';
    if (this.gear === 0) return 'N';
    return `D${this.gear}`;
  }

  applyToModels(truckModel, trailerModel) {
    if (!truckModel) return;
    truckModel.root.position.set(this.x, this.y, this.z);
    truckModel.root.rotation.order = 'YXZ';
    truckModel.root.rotation.y = this.yaw;
    truckModel.root.rotation.x = this.pitch;
    truckModel.root.rotation.z = this.roll;

    truckModel.chassisGroup.rotation.x = this.suspPitch;
    truckModel.chassisGroup.rotation.z = this.suspRoll;
    truckModel.chassisGroup.position.y = this.suspBounce;

    // Steer front wheels & interior steering wheel (multi-turn 3.2x!)
    for (const sw of truckModel.steerWheelGroups) {
      sw.rotation.y = this.steerAngle;
    }
    if (truckModel.steeringWheel) {
      truckModel.steeringWheel.rotation.z = -this.steerAngle * 5.2;
    }

    // Spin tires
    for (const w of truckModel.allWheels) {
      w.rotation.x = this.wheelSpin;
    }

    // Wipers
    if (truckModel.wipers) {
      const sweep = Math.sin(this.wiperPhase) * 0.72;
      truckModel.wipers[0].rotation.z = -0.35 + sweep;
      truckModel.wipers[1].rotation.z = -0.35 + sweep;
    }

    // Dump bed tipping
    if (truckModel.dumpBed) {
      truckModel.dumpBed.rotation.x = -this.dumpTipAmount * 0.62;
    }

    // Lights
    const headIntensity = !this.engineOn ? 0 : this.highBeams ? 115 : this.headlights ? 55 : 0;
    truckModel.headLightSpot.intensity = headIntensity;
    truckModel.headLightSpot.distance = this.highBeams ? 145 : 95;
    truckModel.headLensMat.color.set(headIntensity > 0 ? '#ffffff' : '#64748b');

    const braking = this.handbrake || (this.gear !== -1 && Math.abs(this.speed) > 0.2 && this.brakeVisual);
    truckModel.brakeMat.color.set(braking ? '#ff1e1e' : this.headlights ? '#991b1b' : '#450a0a');
    truckModel.reverseMat.color.set(this.gear === -1 ? '#f8fafc' : '#334155');

    const leftOn = (this.leftSignal || this.hazards) && this.signalBlink;
    const rightOn = (this.rightSignal || this.hazards) && this.signalBlink;
    truckModel.indLeftMat.color.set(leftOn ? '#f59e0b' : '#451a03');
    truckModel.indRightMat.color.set(rightOn ? '#f59e0b' : '#451a03');

    truckModel.setDirt(this.dirt);

    // Trailer Model Sync
    if (trailerModel) {
      trailerModel.root.visible = this.truckSpec.canTowSemi;
      trailerModel.root.position.set(this.tx, this.ty, this.tz);
      trailerModel.root.rotation.order = 'YXZ';
      trailerModel.root.rotation.y = this.trailerYaw;
      trailerModel.root.rotation.x = this.trailerPitch;
      trailerModel.root.rotation.z = this.trailerRoll;

      // Landing gear drops when uncoupled!
      trailerModel.landingGear.position.y = this.trailerAttached ? 0.42 : 0.0;

      for (const w of trailerModel.allWheels) {
        w.rotation.x = this.trailerAttached ? this.wheelSpin : 0;
      }
      trailerModel.brakeMat.color.set(braking ? '#ff1e1e' : this.headlights ? '#991b1b' : '#450a0a');
      trailerModel.indLeftMat.color.set(leftOn ? '#f59e0b' : '#451a03');
      trailerModel.indRightMat.color.set(rightOn ? '#f59e0b' : '#451a03');
      trailerModel.setDirt(this.dirt);
    }
  }
}
