import * as THREE from 'three';

export class TruckBuilder {
  constructor(texFactory) {
    this.texFactory = texFactory;
  }

  buildTruck(truckSpec, config) {
    const root = new THREE.Group();
    const chassisGroup = new THREE.Group(); // Suspends & pitches/rolls relative to ground
    root.add(chassisGroup);

    const baseColor = new THREE.Color(config.color || truckSpec.defaultColor);
    const paintMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: 0.28,
      metalness: 0.45,
    });
    const chromeMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      roughness: 0.14,
      metalness: 0.92,
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.65,
      metalness: 0.55,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: '#0f172a',
      roughness: 0.1,
      metalness: 0.85,
      transparent: true,
      opacity: 0.62,
    });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.88, metalness: 0.05 });

    // Frame rails (Z+ is forward, Z- is rear)
    const frameLen = truckSpec.style === 'dump' || truckSpec.style === 'boxtruck' ? 8.2 : 7.4;
    const frameH = truckSpec.style === 'offroad' ? 1.05 : 0.88;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.28, frameLen), darkMetalMat);
    frame.position.set(0, frameH, -0.3);
    frame.castShadow = true;
    chassisGroup.add(frame);

    // Fuel tanks on sides
    for (const side of [-1, 1]) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.8, 12), chromeMat);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(side * 0.95, frameH - 0.05, 0.2);
      chassisGroup.add(tank);
    }

    // Cab geometry by style
    const isLongnose = truckSpec.style === 'longnose' || truckSpec.style === 'offroad' || truckSpec.style === 'tanker_truck';
    const cabZ = isLongnose ? 1.15 : 2.15;
    const cabY = frameH + 0.15;

    if (isLongnose) {
      // Main sleeper + cab body
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.38, 2.2, 2.5), paintMat);
      cab.position.set(0, cabY + 1.1, cabZ - 0.2);
      cab.castShadow = true;
      chassisGroup.add(cab);

      // Sloped Engine Hood
      const hood = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.32, 2.15), paintMat);
      hood.position.set(0, cabY + 0.68, cabZ + 2.05);
      hood.castShadow = true;
      chassisGroup.add(hood);

      // Chrome Front Grille
      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.1, 0.14), chromeMat);
      grille.position.set(0, cabY + 0.68, cabZ + 3.14);
      chassisGroup.add(grille);

      // Twin Vertical Chrome Exhaust Stacks
      for (const side of [-1, 1]) {
        const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 2.9, 10), chromeMat);
        stack.position.set(side * 1.24, cabY + 1.55, cabZ - 1.15);
        chassisGroup.add(stack);
      }

      // Offroad Bullbar + Roof Lightbar
      if (truckSpec.style === 'offroad') {
        const bullbar = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 0.28), darkMetalMat);
        bullbar.position.set(0, cabY + 0.35, cabZ + 3.35);
        const lightbar = new THREE.Mesh(
          new THREE.BoxGeometry(1.8, 0.18, 0.24),
          new THREE.MeshBasicMaterial({ color: '#fef08a' })
        );
        lightbar.position.set(0, cabY + 2.35, cabZ + 0.7);
        chassisGroup.add(bullbar, lightbar);
      }

      // Sun visor
      const visor = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.18, 0.42), paintMat);
      visor.position.set(0, cabY + 2.02, cabZ + 1.18);
      visor.rotation.x = 0.25;
      chassisGroup.add(visor);
    } else {
      // Cab-over / Boxtruck / Dump forward cab
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.42, 2.35, 2.35), paintMat);
      cab.position.set(0, cabY + 1.18, cabZ);
      cab.castShadow = true;
      chassisGroup.add(cab);

      const grille = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.75, 0.12), darkMetalMat);
      grille.position.set(0, cabY + 0.48, cabZ + 1.19);
      chassisGroup.add(grille);

      if (truckSpec.style === 'cabover') {
        // Aero roof spoiler
        const aero = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.55, 1.5), paintMat);
        aero.position.set(0, cabY + 2.55, cabZ - 0.35);
        aero.rotation.x = -0.22;
        chassisGroup.add(aero);
      }
    }

    // Windshield & Side Windows (exterior view)
    const wsZ = isLongnose ? cabZ + 1.07 : cabZ + 1.19;
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.92, 0.06), glassMat);
    windshield.position.set(0, cabY + 1.48, wsZ);
    chassisGroup.add(windshield);

    // Built-in Cargo Body (Dump Truck or Box Truck)
    let dumpBed = null;
    let builtInLoadMesh = null;
    if (truckSpec.style === 'dump') {
      dumpBed = new THREE.Group();
      dumpBed.position.set(0, frameH + 0.2, -3.6);
      const bedMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.55, metalness: 0.35 });
      const floor = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.25, 5.1), bedMat);
      floor.position.set(0, 0.15, 2.2);
      const wallL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 5.1), bedMat);
      wallL.position.set(-1.15, 0.85, 2.2);
      const wallR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.35, 5.1), bedMat);
      wallR.position.set(1.15, 0.85, 2.2);
      const wallF = new THREE.Mesh(new THREE.BoxGeometry(2.45, 1.5, 0.18), bedMat);
      wallF.position.set(0, 0.92, 4.65);
      const wallB = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.2, 0.15), bedMat);
      wallB.position.set(0, 0.8, -0.3);
      dumpBed.add(floor, wallL, wallR, wallF, wallB);

      // Gravel load inside dump bed
      builtInLoadMesh = new THREE.Mesh(
        new THREE.ConeGeometry(1.5, 0.9, 6),
        new THREE.MeshStandardMaterial({ color: '#78716c', roughness: 0.95 })
      );
      builtInLoadMesh.scale.set(0.75, 1, 1.8);
      builtInLoadMesh.position.set(0, 1.15, 2.2);
      builtInLoadMesh.visible = false;
      dumpBed.add(builtInLoadMesh);
      chassisGroup.add(dumpBed);
    } else if (truckSpec.style === 'boxtruck') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2.48, 2.55, 5.3),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 })
      );
      box.position.set(0, frameH + 1.4, -1.65);
      box.castShadow = true;
      chassisGroup.add(box);
    } else {
      // Fifth-wheel hitch plate on semi tractors
      const fifthWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.14, 14), darkMetalMat);
      fifthWheel.position.set(0, frameH + 0.22, -2.55);
      chassisGroup.add(fifthWheel);
    }

    // Front & Rear Bumpers + License Plate
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.34, 0.26), chromeMat);
    frontBumper.position.set(0, frameH - 0.05, isLongnose ? cabZ + 3.22 : cabZ + 1.25);
    chassisGroup.add(frontBumper);

    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(2.32, 0.28, 0.22), darkMetalMat);
    rearBumper.position.set(0, frameH - 0.08, -frameLen * 0.5 - 0.25);
    chassisGroup.add(rearBumper);

    const plateTex = this.texFactory.createLicensePlateTexture(config.plate || 'TITAN-01');
    const plateMat = new THREE.MeshBasicMaterial({ map: plateTex });
    const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.2), plateMat);
    frontPlate.position.set(0, frameH - 0.05, frontBumper.position.z + 0.14);
    const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.2), plateMat);
    rearPlate.rotation.y = Math.PI;
    rearPlate.position.set(0, frameH - 0.08, rearBumper.position.z - 0.12);
    chassisGroup.add(frontPlate, rearPlate);

    // Wheels (Front Steer Axle + Rear Tandem Drive Axles)
    const wheelRadius = truckSpec.style === 'offroad' ? 0.62 : 0.54;
    const steerWheelGroups = [];
    const allWheels = [];
    const frontZ = isLongnose ? cabZ + 2.25 : cabZ + 0.2;
    const rearZList = [-1.95, -3.18];

    const createWheel = (x, y, z, isSteer) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.36, 16), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.56, wheelRadius * 0.56, 0.38, 12), chromeMat);
      rim.rotation.z = Math.PI / 2;
      wg.add(tire, rim);
      root.add(wg);
      allWheels.push(tire);
      if (isSteer) steerWheelGroups.push(wg);
    };

    for (const side of [-1, 1]) createWheel(side * 1.05, wheelRadius, frontZ, true);
    for (const rz of rearZList) {
      for (const side of [-1, 1]) createWheel(side * 1.05, wheelRadius, rz, false);
    }

    // Functional Lights (Headlights + SpotLights + Brake Lights + Indicators + Reverse)
    const headLightSpot = new THREE.SpotLight('#fffbeb', 0, 95, Math.PI / 4.2, 0.45, 1.2);
    headLightSpot.position.set(0, cabY + 0.55, frontBumper.position.z);
    const spotTarget = new THREE.Object3D();
    spotTarget.position.set(0, 0.2, frontBumper.position.z + 28);
    chassisGroup.add(headLightSpot, spotTarget);
    headLightSpot.target = spotTarget;

    const headLensMat = new THREE.MeshBasicMaterial({ color: '#fef9c3' });
    const brakeMat = new THREE.MeshBasicMaterial({ color: '#7f1d1d' });
    const reverseMat = new THREE.MeshBasicMaterial({ color: '#334155' });
    const indLeftMat = new THREE.MeshBasicMaterial({ color: '#451a03' });
    const indRightMat = new THREE.MeshBasicMaterial({ color: '#451a03' });

    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.08), headLensMat);
      hl.position.set(side * 0.82, cabY + 0.3, frontBumper.position.z + 0.02);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), brakeMat);
      bl.position.set(side * 0.82, frameH - 0.05, rearBumper.position.z - 0.12);
      const rl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.08), reverseMat);
      rl.position.set(side * 0.52, frameH - 0.05, rearBumper.position.z - 0.12);

      const indMat = side < 0 ? indRightMat : indLeftMat; // +X is left in truck forward (+Z)
      const indF = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), indMat);
      indF.position.set(side * 1.05, cabY + 0.3, frontBumper.position.z + 0.02);
      const indR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), indMat);
      indR.position.set(side * 1.05, frameH - 0.05, rearBumper.position.z - 0.12);
      chassisGroup.add(hl, bl, rl, indF, indR);
    }

    // Functional Side Wing Mirrors (Left & Right)
    const mirrorLeftMat = new THREE.MeshBasicMaterial({ color: '#64748b' });
    const mirrorRightMat = new THREE.MeshBasicMaterial({ color: '#64748b' });
    const buildMirror = (side, mat) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.06), darkMetalMat);
      arm.position.set(side * 1.32, cabY + 1.38, wsZ - 0.12);
      const housing = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.1), darkMetalMat);
      housing.position.set(side * 1.48, cabY + 1.38, wsZ - 0.06);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.4), mat);
      glass.position.set(side * 1.48, cabY + 1.38, wsZ - 0.12);
      glass.rotation.y = Math.PI + side * 0.22;
      chassisGroup.add(arm, housing, glass);
    };
    buildMirror(1, mirrorLeftMat);   // Left side (+X)
    buildMirror(-1, mirrorRightMat); // Right side (-X)

    // Windshield Wipers
    const wipers = [];
    for (const wx of [-0.45, 0.35]) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, cabY + 1.04, wsZ + 0.05);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.62, 0.03), darkMetalMat);
      blade.position.y = 0.31;
      pivot.add(blade);
      chassisGroup.add(pivot);
      wipers.push(pivot);
    }

    // Detailed 3D Interior Cockpit (Visible in First-Person Camera!)
    const dashTex = this.texFactory.createDashboardTexture();
    const dashGroup = new THREE.Group();
    const driverX = 0.56; // Left-hand drive (+X is driver left when facing +Z)
    const dashZ = wsZ - 0.45;
    const dashY = cabY + 1.02;

    const dashBody = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.55), darkMetalMat);
    dashBody.position.set(0, dashY - 0.12, dashZ);
    const dashScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(1.18, 0.3),
      new THREE.MeshBasicMaterial({ map: dashTex })
    );
    dashScreen.position.set(driverX - 0.28, dashY + 0.02, dashZ - 0.28);
    dashScreen.rotation.y = Math.PI;
    dashScreen.rotation.x = 0.25;

    // Animated 3D Steering Wheel
    const steeringWheel = new THREE.Group();
    steeringWheel.position.set(driverX, dashY + 0.04, dashZ - 0.38);
    steeringWheel.rotation.x = -0.52;
    const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.024, 8, 22), darkMetalMat);
    const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.035, 0.02), darkMetalMat);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.21, 0.02), darkMetalMat);
    spoke2.position.y = -0.1;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12), chromeMat);
    hub.rotation.x = Math.PI / 2;
    steeringWheel.add(wheelRim, spoke1, spoke2, hub);

    // Interior camera eye anchor
    const interiorCamAnchor = new THREE.Object3D();
    interiorCamAnchor.position.set(driverX, cabY + 1.66, dashZ - 0.65);

    dashGroup.add(dashBody, dashScreen, steeringWheel, interiorCamAnchor);
    chassisGroup.add(dashGroup);

    const hitchPosLocal = new THREE.Vector3(0, frameH + 0.25, -2.55);

    return {
      root,
      chassisGroup,
      paintMat,
      baseColor,
      plateTex,
      dashTex,
      steeringWheel,
      steerWheelGroups,
      allWheels,
      wipers,
      interiorCamAnchor,
      headLightSpot,
      headLensMat,
      brakeMat,
      reverseMat,
      indLeftMat,
      indRightMat,
      mirrorLeftMat,
      mirrorRightMat,
      hitchPosLocal,
      dumpBed,
      builtInLoadMesh,
      setColor: (hex) => {
        baseColor.set(hex);
        paintMat.color.copy(baseColor);
      },
      setDirt: (dirtNorm) => {
        const mud = new THREE.Color('#5a422c');
        paintMat.color.copy(baseColor).lerp(mud, dirtNorm * 0.55);
        paintMat.roughness = THREE.MathUtils.lerp(0.26, 0.88, dirtNorm);
      },
    };
  }

  buildTrailer(trailerSpec, config) {
    const root = new THREE.Group();
    const chassisGroup = new THREE.Group();
    root.add(chassisGroup);

    const baseColor = new THREE.Color(config.color || trailerSpec.defaultColor);
    const bodyMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.35, metalness: 0.35 });
    const steelMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.6, metalness: 0.55 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.14, metalness: 0.92 });
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 });

    const len = trailerSpec.length || 12.0;
    // Kingpin is at local z = +len*0.42; rear axles at z = -len*0.36
    const kingpinZ = len * 0.42;
    const deckY = 1.05;

    // Steel underframe
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.24, len), steelMat);
    frame.position.set(0, deckY, 0);
    frame.castShadow = true;
    chassisGroup.add(frame);

    // Retractable Landing Gear Legs
    const landingGear = new THREE.Group();
    for (const side of [-0.95, 0.95]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.95, 0.14), steelMat);
      leg.position.set(side, deckY - 0.5, kingpinZ - 1.6);
      landingGear.add(leg);
    }
    landingGear.position.y = 0.42; // Retracted by default when attached
    chassisGroup.add(landingGear);

    // Cargo Visual Group (toggled/populated when cargo is loaded!)
    const cargoGroup = new THREE.Group();
    cargoGroup.position.set(0, deckY + 0.14, 0);
    chassisGroup.add(cargoGroup);

    if (trailerSpec.style === 'dryvan') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.75, len), bodyMat);
      box.position.set(0, deckY + 1.48, 0);
      box.castShadow = true;
      box.receiveShadow = true;
      chassisGroup.add(box);
    } else if (trailerSpec.style === 'flatbed') {
      const woodMat = new THREE.MeshStandardMaterial({ map: this.texFactory.getWoodTexture(), roughness: 0.85 });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.12, len), woodMat);
      deck.position.set(0, deckY + 0.14, 0);
      chassisGroup.add(deck);
    } else if (trailerSpec.style === 'logging') {
      // Heavy red steel logging bunks
      for (const bz of [-4.2, -1.4, 1.4, 4.2]) {
        const cross = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.22, 0.24), bodyMat);
        cross.position.set(0, deckY + 0.22, bz);
        chassisGroup.add(cross);
        for (const side of [-1.22, 1.22]) {
          const stake = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.95, 0.18), bodyMat);
          stake.position.set(side, deckY + 1.15, bz);
          chassisGroup.add(stake);
        }
      }
    } else if (trailerSpec.style === 'container') {
      const corrTex = this.texFactory.getCorrugatedTexture(config.color || '#1e3a8a');
      const contMat = new THREE.MeshStandardMaterial({ map: corrTex, roughness: 0.55, metalness: 0.3 });
      const cont = new THREE.Mesh(new THREE.BoxGeometry(2.44, 2.6, len - 0.4), contMat);
      cont.position.set(0, deckY + 1.42, 0);
      cont.castShadow = true;
      chassisGroup.add(cont);
    } else if (trailerSpec.style === 'tanker') {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, len - 0.6, 18), chromeMat);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(0, deckY + 1.35, 0);
      tank.castShadow = true;
      chassisGroup.add(tank);
    } else if (trailerSpec.style === 'lowboy') {
      const lowDeck = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.22, len * 0.66), bodyMat);
      lowDeck.position.set(0, 0.68, -0.4);
      const neck = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.24, 2.8), bodyMat);
      neck.position.set(0, deckY + 0.1, kingpinZ - 1.3);
      chassisGroup.add(lowDeck, neck);
    }

    // Rear bumper, brake/indicator lights, and license plate
    const rearZ = -len * 0.5;
    const plateTex = this.texFactory.createLicensePlateTexture(config.plate || 'TRL-01');
    const plateMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.65, 0.2),
      new THREE.MeshBasicMaterial({ map: plateTex })
    );
    plateMesh.rotation.y = Math.PI;
    plateMesh.position.set(0, deckY - 0.18, rearZ - 0.04);
    chassisGroup.add(plateMesh);

    const brakeMat = new THREE.MeshBasicMaterial({ color: '#7f1d1d' });
    const indLeftMat = new THREE.MeshBasicMaterial({ color: '#451a03' });
    const indRightMat = new THREE.MeshBasicMaterial({ color: '#451a03' });

    for (const side of [-1, 1]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.06), brakeMat);
      bl.position.set(side * 0.86, deckY - 0.15, rearZ - 0.03);
      const ind = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.06), side > 0 ? indLeftMat : indRightMat);
      ind.position.set(side * 1.12, deckY - 0.15, rearZ - 0.03);
      chassisGroup.add(bl, ind);
    }

    // Tandem Rear Trailer Wheels
    const wheelRadius = 0.52;
    const allWheels = [];
    for (const wz of [rearZ + 1.35, rearZ + 2.55]) {
      for (const side of [-1.05, 1.05]) {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.36, 14), tireMat);
        tire.rotation.z = Math.PI / 2;
        tire.position.set(side, wheelRadius, wz);
        tire.castShadow = true;
        root.add(tire);
        allWheels.push(tire);
      }
    }

    const setCargoVisual = (cargoVisualType) => {
      while (cargoGroup.children.length > 0) cargoGroup.remove(cargoGroup.children[0]);
      if (!cargoVisualType) return;

      const woodMat = new THREE.MeshStandardMaterial({ map: this.texFactory.getWoodTexture(), roughness: 0.85 });
      const steelCargoMat = new THREE.MeshStandardMaterial({ color: '#64748b', metalness: 0.7, roughness: 0.35 });

      if (cargoVisualType === 'logs') {
        for (let row = 0; row < 3; row++) {
          for (let col = -1; col <= 1; col++) {
            const log = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, len - 1.2, 8), woodMat);
            log.rotation.x = Math.PI / 2;
            log.position.set(col * 0.68, 0.38 + row * 0.55, 0);
            log.castShadow = true;
            cargoGroup.add(log);
          }
        }
      } else if (cargoVisualType === 'steel') {
        for (let i = -2; i <= 2; i++) {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.42, len - 1.5), steelCargoMat);
          beam.position.set(i * 0.45, 0.25, 0);
          beam.castShadow = true;
          cargoGroup.add(beam);
        }
      } else if (cargoVisualType === 'lumber') {
        for (let z = -3.2; z <= 3.2; z += 3.2) {
          const stack = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.15, 2.8), woodMat);
          stack.position.set(0, 0.6, z);
          stack.castShadow = true;
          cargoGroup.add(stack);
        }
      } else if (cargoVisualType === 'concrete') {
        for (let z = -3; z <= 3; z += 3) {
          const blk = new THREE.Mesh(
            new THREE.BoxGeometry(2.1, 1.2, 2.2),
            new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.9 })
          );
          blk.position.set(0, 0.62, z);
          blk.castShadow = true;
          cargoGroup.add(blk);
        }
      } else if (cargoVisualType === 'vehicles') {
        for (const z of [-2.8, 2.4]) {
          const truckBody = new THREE.Mesh(
            new THREE.BoxGeometry(1.85, 0.9, 4.1),
            new THREE.MeshStandardMaterial({ color: z < 0 ? '#2563eb' : '#dc2626', roughness: 0.35 })
          );
          truckBody.position.set(0, 0.6, z);
          truckBody.castShadow = true;
          cargoGroup.add(truckBody);
        }
      } else if (cargoVisualType === 'excavator') {
        const catMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.45 });
        const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.65, 3.8), steelCargoMat);
        base.position.set(0, 0.05, -0.5);
        const body = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.4, 2.4), catMat);
        body.position.set(0, 1.0, -0.7);
        const boom = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 3.6), catMat);
        boom.position.set(0, 1.7, 1.4);
        boom.rotation.x = 0.45;
        cargoGroup.add(base, body, boom);
      }
    };

    return {
      root,
      chassisGroup,
      bodyMat,
      baseColor,
      plateTex,
      landingGear,
      allWheels,
      brakeMat,
      indLeftMat,
      indRightMat,
      kingpinLocalZ: kingpinZ,
      rearAxleLocalZ: rearZ + 1.95,
      setCargoVisual,
      setColor: (hex) => {
        baseColor.set(hex);
        bodyMat.color.copy(baseColor);
      },
      setDirt: (dirtNorm) => {
        const mud = new THREE.Color('#5a422c');
        bodyMat.color.copy(baseColor).lerp(mud, dirtNorm * 0.5);
      },
    };
  }
}
