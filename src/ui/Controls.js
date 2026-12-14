// Unified Input Controller: Keyboard, Mouse Camera Orbit, Multi-Touch Pedals, Steering Wheel, Touch Buttons, and Tilt Gyroscope

export class Controls {
  constructor(callbacks) {
    this.cb = callbacks;
    this.keys = new Set();

    // Normalized output (-1..+1 steer, 0..1 throttle, 0..1 brake)
    this.steer = 0;
    this.throttle = 0;
    this.brake = 0;

    // Touch states
    this.touchThrottle = false;
    this.touchBrake = false;
    this.touchLeft = false;
    this.touchRight = false;

    // Steering wheel drag state
    this.wheelEl = document.getElementById('touch-wheel');
    this.wheelContainer = document.getElementById('steering-wheel-wrap');
    this.buttonsWrap = document.getElementById('steering-buttons-wrap');
    this.tiltBadge = document.getElementById('tilt-indicator');

    this.wheelPointerId = null;
    this.wheelAngle = 0; // -1.5 .. +1.5 rad visual
    this.wheelPrevAngle = 0;

    // Steering mode & sensitivity
    this.mode = 'wheel'; // 'wheel' | 'buttons' | 'tilt'
    this.sensitivity = 1.0;

    // Tilt / Gyroscope
    this.tiltSteer = 0;
    this.tiltZeroOffset = 0;
    this.lastRawTilt = 0;

    // Camera orbit / free-look drag
    this.camDragPointerId = null;
    this.camLastX = 0;
    this.camLastY = 0;
    this.camYawOffset = 0;
    this.camPitchOffset = 0;

    this._bindKeyboard();
    this._bindTouchControls();
    this._bindCameraDrag();
    this._bindTilt();
  }

  setMode(mode) {
    this.mode = mode;
    if (this.wheelContainer) this.wheelContainer.style.display = mode === 'wheel' ? 'flex' : 'none';
    if (this.buttonsWrap) this.buttonsWrap.style.display = mode === 'buttons' ? 'flex' : 'none';
    if (this.tiltBadge) this.tiltBadge.style.display = mode === 'tilt' ? 'flex' : 'none';
    if (mode === 'tilt' && typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().catch(() => {});
    }
  }

  calibrateTilt() {
    this.tiltZeroOffset = this.lastRawTilt;
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const code = e.code;
      this.keys.add(code);
      this.cb.onUserInteract();

      if (e.repeat) return;
      if (code === 'Space') { e.preventDefault(); this.cb.onToggleHandbrake(); }
      else if (code === 'KeyL') this.cb.onToggleLights();
      else if (code === 'KeyK') this.cb.onToggleHighBeams();
      else if (code === 'KeyQ') this.cb.onToggleIndicator('left');
      else if (code === 'KeyE') this.cb.onToggleIndicator('right');
      else if (code === 'KeyX') this.cb.onToggleIndicator('hazard');
      else if (code === 'KeyP') this.cb.onToggleWipers();
      else if (code === 'KeyT') this.cb.onToggleHitch();
      else if (code === 'KeyC') this.cb.onCycleCamera();
      else if (code === 'KeyU') this.cb.onToggleCruise();
      else if (code === 'KeyI') this.cb.onToggleEngine();
      else if (code === 'KeyH') this.cb.onHorn(true);
      else if (code === 'KeyM') this.cb.onToggleModal('map');
      else if (code === 'KeyJ') this.cb.onToggleModal('jobs');
      else if (code === 'KeyG') this.cb.onToggleModal('company');
      else if (code === 'Enter') this.cb.onStationAction();
      else if (code === 'Escape') this.cb.onToggleModal('settings');
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'KeyH') this.cb.onHorn(false);
    });
  }

  _bindTouchControls() {
    const bindHoldBtn = (id, onDown, onUp) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.cb.onUserInteract();
        el.classList.add('active');
        try { el.setPointerCapture(e.pointerId); } catch {}
        onDown();
      });
      const release = (e) => {
        e.preventDefault();
        el.classList.remove('active');
        onUp();
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
    };

    bindHoldBtn('pedal-gas', () => { this.touchThrottle = true; }, () => { this.touchThrottle = false; });
    bindHoldBtn('pedal-brake', () => { this.touchBrake = true; }, () => { this.touchBrake = false; });
    bindHoldBtn('btn-steer-left', () => { this.touchLeft = true; }, () => { this.touchLeft = false; });
    bindHoldBtn('btn-steer-right', () => { this.touchRight = true; }, () => { this.touchRight = false; });
    bindHoldBtn('btn-horn', () => { this.cb.onHorn(true); }, () => { this.cb.onHorn(false); });

    // On-screen rotatable Steering Wheel
    if (this.wheelEl) {
      const getPointerAngle = (clientX, clientY) => {
        const rect = this.wheelEl.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        return Math.atan2(clientY - cy, clientX - cx);
      };

      this.wheelEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.cb.onUserInteract();
        this.wheelPointerId = e.pointerId;
        try { this.wheelEl.setPointerCapture(e.pointerId); } catch {}
        this.wheelPrevAngle = getPointerAngle(e.clientX, e.clientY);
      });

      this.wheelEl.addEventListener('pointermove', (e) => {
        if (e.pointerId !== this.wheelPointerId) return;
        const cur = getPointerAngle(e.clientX, e.clientY);
        let delta = cur - this.wheelPrevAngle;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        this.wheelAngle = Math.max(-2.6, Math.min(2.6, this.wheelAngle + delta));
        this.wheelPrevAngle = cur;
      });

      const endWheel = (e) => {
        if (e.pointerId === this.wheelPointerId) {
          this.wheelPointerId = null;
        }
      };
      this.wheelEl.addEventListener('pointerup', endWheel);
      this.wheelEl.addEventListener('pointercancel', endWheel);
    }
  }

  _bindCameraDrag() {
    const canvas = document.getElementById('game-canvas');
    if (!canvas) return;
    canvas.addEventListener('pointerdown', (e) => {
      this.cb.onUserInteract();
      if (this.camDragPointerId === null) {
        this.camDragPointerId = e.pointerId;
        this.camLastX = e.clientX;
        this.camLastY = e.clientY;
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.camDragPointerId) return;
      const dx = e.clientX - this.camLastX;
      const dy = e.clientY - this.camLastY;
      this.camLastX = e.clientX;
      this.camLastY = e.clientY;
      this.camYawOffset -= dx * 0.0055;
      this.camPitchOffset = Math.max(-0.55, Math.min(0.85, this.camPitchOffset + dy * 0.0045));
    });
    const endCam = (e) => {
      if (e.pointerId === this.camDragPointerId) {
        this.camDragPointerId = null;
      }
    };
    window.addEventListener('pointerup', endCam);
    window.addEventListener('pointercancel', endCam);
  }

  _bindTilt() {
    window.addEventListener('deviceorientation', (e) => {
      if (e.gamma === null && e.beta === null) return;
      const isLandscape = window.innerWidth > window.innerHeight;
      const raw = isLandscape ? (e.beta || 0) : (e.gamma || 0);
      this.lastRawTilt = raw;
      const deg = raw - this.tiltZeroOffset;
      const norm = Math.max(-1, Math.min(1, (-deg / 28) * this.sensitivity));
      this.tiltSteer = Math.abs(norm) < 0.06 ? 0 : norm;
    });
  }

  update(dt) {
    // Keyboard throttle & brake
    const kbGas = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const kbBrake = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const kbLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const kbRight = this.keys.has('KeyD') || this.keys.has('ArrowRight');

    this.throttle = (kbGas || this.touchThrottle) ? 1 : 0;
    this.brake = (kbBrake || this.touchBrake) ? 1 : 0;

    // Steering aggregation (+1 = steer left in right-handed +Y up when moving +Z)
    let rawSteer = 0;
    if (kbLeft || this.touchLeft) rawSteer += 1;
    if (kbRight || this.touchRight) rawSteer -= 1;

    if (this.mode === 'wheel') {
      if (this.wheelPointerId === null) {
        // Center-return spring on wheel
        this.wheelAngle += (0 - this.wheelAngle) * Math.min(1, dt * 7.5);
      }
      if (rawSteer === 0) {
        rawSteer = Math.max(-1, Math.min(1, (-this.wheelAngle / 2.2) * this.sensitivity));
      } else {
        this.wheelAngle = -rawSteer * 1.6;
      }
      if (this.wheelEl) {
        this.wheelEl.style.transform = `rotate(${(this.wheelAngle * 180) / Math.PI}deg)`;
      }
    } else if (this.mode === 'tilt' && rawSteer === 0) {
      rawSteer = this.tiltSteer;
    }

    this.steer = Math.max(-1, Math.min(1, rawSteer));

    // Gently re-center camera orbit when not dragging (except Free Drone cam)
    if (this.camDragPointerId === null && !this.cb.isFreeCam()) {
      this.camYawOffset += (0 - this.camYawOffset) * Math.min(1, dt * 1.6);
      this.camPitchOffset += (0 - this.camPitchOffset) * Math.min(1, dt * 1.6);
    }
  }
}
