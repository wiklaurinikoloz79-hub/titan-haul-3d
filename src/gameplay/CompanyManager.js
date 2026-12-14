import { AI_DRIVERS_POOL, LOCATIONS, TRAILERS, TRUCKS, UPGRADES } from '../data/Catalog.js';

export class CompanyManager {
  constructor(saveState, soundEngine) {
    this.state = saveState;
    this.soundEngine = soundEngine;
    this.aiTickTimer = 0;
  }

  getMaxDriverSlots() {
    // 1 slot per owned garage * 2
    return this.state.ownedGarages.length * 2;
  }

  buyTruck(truckId) {
    const spec = TRUCKS.find((t) => t.id === truckId);
    if (!spec) return { ok: false, msg: 'Unknown truck' };
    if (this.state.ownedTrucks.includes(truckId)) return { ok: false, msg: 'Already owned!' };
    if (this.state.cash < spec.price) return { ok: false, msg: `Need $${spec.price.toLocaleString()}` };

    this.state.cash -= spec.price;
    this.state.ownedTrucks.push(truckId);
    this.state.activeTruckId = truckId;
    this.soundEngine.playSuccess();
    return { ok: true, msg: `Purchased & equipped ${spec.name}!` };
  }

  selectTruck(truckId) {
    if (!this.state.ownedTrucks.includes(truckId)) return { ok: false, msg: 'You do not own this truck yet.' };
    this.state.activeTruckId = truckId;
    return { ok: true, msg: `Switched active truck.` };
  }

  buyTrailer(trailerId) {
    const spec = TRAILERS.find((t) => t.id === trailerId);
    if (!spec) return { ok: false, msg: 'Unknown trailer' };
    if (this.state.ownedTrailers.includes(trailerId)) return { ok: false, msg: 'Already owned!' };
    if (this.state.cash < spec.price) return { ok: false, msg: `Need $${spec.price.toLocaleString()}` };

    this.state.cash -= spec.price;
    this.state.ownedTrailers.push(trailerId);
    this.state.activeTrailerId = trailerId;
    this.soundEngine.playSuccess();
    return { ok: true, msg: `Purchased & hooked ${spec.name}!` };
  }

  selectTrailer(trailerId) {
    if (!this.state.ownedTrailers.includes(trailerId)) return { ok: false, msg: 'Not owned.' };
    this.state.activeTrailerId = trailerId;
    return { ok: true, msg: `Switched active trailer.` };
  }

  buyGarage(locationId) {
    const loc = LOCATIONS.find((l) => l.id === locationId && l.hasGarage);
    if (!loc) return { ok: false, msg: 'Invalid garage location' };
    if (this.state.ownedGarages.includes(locationId)) return { ok: false, msg: 'Garage already owned' };
    if (this.state.cash < loc.garagePrice) return { ok: false, msg: `Need $${loc.garagePrice.toLocaleString()}` };

    this.state.cash -= loc.garagePrice;
    this.state.ownedGarages.push(locationId);
    this.soundEngine.playSuccess();
    return { ok: true, msg: `Purchased Garage at ${loc.name}! (+2 AI Driver Slots & Fast Travel)` };
  }

  hireDriver(driverId) {
    const pool = AI_DRIVERS_POOL.find((d) => d.id === driverId);
    if (!pool) return { ok: false, msg: 'Driver not found' };
    if (this.state.hiredDrivers.some((d) => d.id === driverId)) return { ok: false, msg: 'Already hired' };
    if (this.state.hiredDrivers.length >= this.getMaxDriverSlots()) {
      return { ok: false, msg: `Garage full (${this.getMaxDriverSlots()} max). Buy another Garage!` };
    }
    if (this.state.cash < pool.hireCost) return { ok: false, msg: `Need $${pool.hireCost.toLocaleString()} signing bonus` };

    this.state.cash -= pool.hireCost;
    this.state.hiredDrivers.push({
      id: pool.id,
      name: pool.name,
      skill: pool.skill,
      specialty: pool.specialty,
      timer: 25,
      runsCompleted: 0,
      totalEarned: 0,
    });
    this.soundEngine.playSuccess();
    return { ok: true, msg: `Hired ${pool.name}! Generating passive fleet income.` };
  }

  buyUpgrade(truckId, category, level) {
    const opts = UPGRADES[category];
    if (!opts || !opts[level]) return { ok: false, msg: 'Invalid upgrade' };
    const cfg = this.state.truckConfigs[truckId];
    if ((cfg[category] || 0) >= level) return { ok: false, msg: 'Already installed or higher tier!' };
    const cost = opts[level].price;
    if (this.state.cash < cost) return { ok: false, msg: `Need $${cost.toLocaleString()}` };

    this.state.cash -= cost;
    cfg[category] = level;
    this.soundEngine.playSuccess();
    return { ok: true, msg: `Installed ${opts[level].name}!` };
  }

  update(dt, onToast) {
    if (!this.state.hiredDrivers.length) return;
    this.aiTickTimer += dt;
    if (this.aiTickTimer < 1.0) return;
    const step = this.aiTickTimer;
    this.aiTickTimer = 0;

    for (const drv of this.state.hiredDrivers) {
      drv.timer -= step;
      if (drv.timer <= 0) {
        drv.timer = 28 + Math.random() * 14;
        const payout = Math.round((480 + Math.random() * 420) * drv.skill);
        drv.runsCompleted += 1;
        drv.totalEarned += payout;
        this.state.cash += payout;
        this.state.xp += 15;
        onToast(`AI Driver ${drv.name} finished a haul (+$${payout.toLocaleString()})`, 'info');
      }
    }
  }
}
