// Keyboard and mouse input.
//
// Mouse scheme (similar to classic bus simulators):
//  * Hold the RIGHT mouse button and drag to look around.
//  * LEFT-click to switch on "mouse driving". The pointer is hidden and:
//      move the mouse left/right  -> turn the steering wheel
//      move the mouse up/down     -> gas pedal (up) / brake pedal (down)
//    The pedals stay where you leave them, like a lever. Press Esc to stop.
//  * Mouse wheel zooms the view, middle click (or V) re-centres it.

export class Controls {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseDrive = false;
    this.mouseSteer = 0; // -1 .. 1 (fraction of full lock)
    this.mousePedal = 0; // -1 (full brake) .. 1 (full gas)
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.zoom = 1;
    this.rmb = false;
    this.enabled = false;
    this.handlers = {}; // key code -> function, for one-shot actions

    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code) && this.handlers[e.code] && this.enabled) this.handlers[e.code](e);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.rmb = false; });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (e.button === 2) this.rmb = true;
      if (e.button === 1) { e.preventDefault(); this.recenter(); }
      if (e.button === 0 && !this.mouseDrive) canvas.requestPointerLock?.();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.rmb = false; });
    document.addEventListener('pointerlockchange', () => {
      this.mouseDrive = document.pointerLockElement === canvas;
      if (!this.mouseDrive) this.mousePedal = 0; // let go of the gas when leaving mouse mode
      else this.mouseSteer = this.currentWheelFraction ?? 0;
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.rmb) {
        this.lookYaw -= e.movementX * 0.0045;
        this.lookPitch -= e.movementY * 0.0045;
        this.lookYaw = Math.max(-2.7, Math.min(2.7, this.lookYaw));
        this.lookPitch = Math.max(-1.1, Math.min(0.9, this.lookPitch));
      } else if (this.mouseDrive) {
        this.mouseSteer = Math.max(-1, Math.min(1, this.mouseSteer + e.movementX * 0.0013));
        this.mousePedal = Math.max(-1, Math.min(1, this.mousePedal - e.movementY * 0.0035));
      }
    });
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom = Math.max(0.55, Math.min(1.25, this.zoom * (e.deltaY > 0 ? 1.06 : 1 / 1.06)));
    }, { passive: false });
  }

  on(code, fn) { this.handlers[code] = fn; }
  down(...codes) { return codes.some((c) => this.keys.has(c)); }
  recenter() { this.lookYaw = 0; this.lookPitch = 0; this.zoom = 1; }

  // Turn raw input into driver commands.
  read(wheelMax) {
    const k = (...c) => (this.enabled && this.down(...c) ? 1 : 0);
    let throttle = k('KeyW', 'ArrowUp');
    let brake = k('KeyS', 'ArrowDown');
    let steer = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft');
    let steerTarget = null;
    if (this.mouseDrive) {
      const dead = 0.06;
      const p = this.mousePedal;
      if (p > dead) throttle = Math.max(throttle, (p - dead) / (1 - dead));
      if (p < -dead) brake = Math.max(brake, (-p - dead) / (1 - dead));
      if (!steer) steerTarget = this.mouseSteer * wheelMax;
    }
    return { throttle, brake, steer, steerTarget };
  }
}
