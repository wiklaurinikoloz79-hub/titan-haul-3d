// Persistent Save & Load System (localStorage + JSON export/import)

const SAVE_KEY = 'titan_haul_open_road_save_v1';

export function createDefaultState() {
  return {
    version: 1,
    companyName: 'Apex Horizon Logistics',
    cash: 15000,
    xp: 0,
    level: 1,
    totalDeliveries: 0,
    totalDistanceKm: 0,
    activeTruckId: 'titan_v8',
    activeTrailerId: 'dryvan_53',
    ownedTrucks: ['titan_v8'],
    ownedTrailers: ['dryvan_53'],
    ownedGarages: ['harbor_city'],
    hiredDrivers: [],
    discoveredHidden: [],
    discoveredTowns: ['harbor_city'],
    truckConfigs: {
      titan_v8: { color: '#b91c1c', plate: 'TITAN-01', engine: 0, tires: 0, tank: 0 },
      eurohaul_r580: { color: '#1d4ed8', plate: 'EURO-580', engine: 0, tires: 0, tank: 0 },
      timberking_6x6: { color: '#d97706', plate: 'TMBR-6X6', engine: 0, tires: 0, tank: 0 },
      terradump_8x4: { color: '#eab308', plate: 'DUMP-804', engine: 0, tires: 0, tank: 0 },
      cargomaster_box: { color: '#f8fafc', plate: 'CRGO-102', engine: 0, tires: 0, tank: 0 },
      tankermax_pro: { color: '#0f766e', plate: 'FUEL-900', engine: 0, tires: 0, tank: 0 },
    },
    trailerConfigs: {
      dryvan_53: { color: '#e2e8f0', plate: 'TRL-5301' },
      flatbed_heavy: { color: '#334155', plate: 'FLT-204' },
      logging_bunk: { color: '#991b1b', plate: 'LOG-881' },
      container_40: { color: '#1e3a8a', plate: 'CNT-400' },
      chrome_tanker: { color: '#cbd5e1', plate: 'TNK-770' },
      lowboy_xl: { color: '#ca8a04', plate: 'LOW-999' },
    },
    vehicleState: {
      x: -25,
      z: 920,
      yaw: 0,
      fuel: 480,
      health: 100,
      dirt: 0.05,
      trailerAttached: true,
    },
    worldState: {
      timeOfDay: 9.5, // 0..24 hours (9:30 AM bright morning)
      weather: 'clear', // clear, fog, rain, storm, snow
      autoWeather: true,
      timeSpeed: 12, // game minutes per real minute
    },
    settings: {
      quality: 'HIGH',
      renderDistance: 980,
      steeringMode: 'wheel', // 'wheel', 'buttons', 'tilt'
      sensitivity: 1.0,
      soundVolume: 0.75,
      showFPS: true,
      freeDriveMode: false,
      cameraMode: 1, // 0: Interior, 1: Chase, 2: Hood/Bumper, 3: Free Drone
    },
  };
}

export class SaveSystem {
  static load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      return {
        ...def,
        ...parsed,
        truckConfigs: { ...def.truckConfigs, ...(parsed.truckConfigs || {}) },
        trailerConfigs: { ...def.trailerConfigs, ...(parsed.trailerConfigs || {}) },
        vehicleState: { ...def.vehicleState, ...(parsed.vehicleState || {}) },
        worldState: { ...def.worldState, ...(parsed.worldState || {}) },
        settings: { ...def.settings, ...(parsed.settings || {}) },
      };
    } catch (err) {
      console.warn('SaveSystem load fallback:', err);
      return createDefaultState();
    }
  }

  static save(state) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
      return true;
    } catch (err) {
      console.warn('SaveSystem save error:', err);
      return false;
    }
  }

  static reset() {
    const def = createDefaultState();
    this.save(def);
    return def;
  }
}
