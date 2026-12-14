// Bus driving physics.
//
// Low-speed "bicycle model": the rear axle follows the direction the bus points,
// and the front wheels' angle decides how fast it turns. That is how a long bus
// really behaves in town (rear wheels cut inside on turns, front overhang swings
// out). On top of that: an engine with limited power, an automatic gearbox with
// D / N / R and idle creep, air brakes, a parking brake, a door interlock,
// curbs you can bump over and solid parked cars and buildings.
import { BUS } from './bus.js';

const G = 9.81;
const P = {
  mass: 13600, // kg, a 40 ft bus with a few passengers
  power: 209000, // W (about 280 hp)
  maxDriveForce: 21000, // N, limits launch to ~1.5 m/s^2
  creepForce: 3200, // N, idle creep in D/R when brakes are released
  creepSpeed: 1.6, // m/s
  reverseMaxSpeed: 3.5, // m/s
  brakeDecel: 6.5, // m/s^2 at full service brake
  parkBrakeDecel: 7.5,
  retarderDecel: 0.25, // when you lift off the throttle in D
  rolling: 0.009,
  dragArea: 0.65 * 8.2, // Cd * frontal area
  maxRoadWheelAngle: (40 * Math.PI) / 180,
  wheelMaxTurns: 1.75, // steering wheel turns from centre to full lock
  wheelRateKeys: 1.6, // turns per second when steering with the keyboard
  maxLateralAccel: 0.45 * G,
};
export const PHYS = P;

const WHEEL_MAX = P.wheelMaxTurns * Math.PI * 2;

export class BusPhysics {
  constructor(city, spawn) {
    this.city = city;
    this.reset(spawn);
  }

  reset(spawn) {
    Object.assign(this, {
      x: spawn.x, z: spawn.z, yaw: spawn.yaw,
      v: 0, accel: 0,
      wheelAngle: 0, // steering wheel angle in radians, + = right
      roadWheelAngle: 0,
      gear: 'D', parkingBrake: false, doorOpen: false, interlock: false,
      signal: 'off',
      throttle: 0, brake: 0,
      bodyY: 0, pitch: 0, roll: 0, latAccel: 0,
      wheelH: [0, 0, 0, 0],
      collisions: 0, curbHits: 0,
      events: [], // messages for the HUD
      lastHitTime: -10,
    });
    this.time = 0;
  }

  setGear(g) {
    if (g === this.gear) return;
    if (g !== 'N' && this.gear !== 'N' && Math.abs(this.v) > 0.5) {
      this.events.push('Stop the bus before changing between D and R');
      return;
    }
    if (g !== 'N' && Math.abs(this.v) > 0.5 && Math.sign(this.v) !== (g === 'D' ? 1 : -1)) {
      this.events.push('Stop the bus first');
      return;
    }
    this.gear = g;
  }

  // input: { throttle 0..1, brake 0..1, steer -1..1 (keyboard rate), steerTarget (radians or null) }
  step(dt, input) {
    this.time += dt;
    const v = this.v;

    // ---- steering wheel ----
    if (input.steerTarget != null) {
      const maxRate = 3.2 * Math.PI * 2; // a strong driver turns ~3 turns per second
      const d = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, input.steerTarget)) - this.wheelAngle;
      this.wheelAngle += Math.sign(d) * Math.min(Math.abs(d), maxRate * dt);
    } else if (input.steer) {
      this.wheelAngle += input.steer * P.wheelRateKeys * Math.PI * 2 * dt;
    } else {
      // Caster makes the wheel return to centre when the bus is rolling.
      const ret = Math.min(Math.abs(v) * 0.55, 7) * dt;
      this.wheelAngle -= Math.sign(this.wheelAngle) * Math.min(Math.abs(this.wheelAngle), ret);
    }
    this.wheelAngle = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, this.wheelAngle));
    let delta = (this.wheelAngle / WHEEL_MAX) * P.maxRoadWheelAngle;
    // Tyres can only give so much grip: limit lateral acceleration (bus would slide / tip).
    const L = BUS.wheelbase;
    const latWanted = (v * v * Math.tan(Math.abs(delta))) / L;
    if (latWanted > P.maxLateralAccel) delta = Math.sign(delta) * Math.atan((P.maxLateralAccel * L) / (v * v));
    this.roadWheelAngle = delta;

    // ---- pedals, gearbox, brakes ----
    this.interlock = this.doorOpen;
    let throttle = input.throttle;
    let brake = input.brake;
    if (this.interlock) { throttle = 0; brake = Math.max(brake, 0.35); }
    this.throttle = throttle;
    this.brake = brake;

    let drive = 0;
    if (this.gear === 'D') {
      if (throttle > 0) drive = throttle * Math.min(P.maxDriveForce, P.power / Math.max(Math.abs(v), 1));
      else if (v < P.creepSpeed) drive = P.creepForce * (1 - Math.max(v, 0) / P.creepSpeed);
      else drive = -P.mass * P.retarderDecel;
    } else if (this.gear === 'R') {
      const lim = 1 - Math.min(Math.max(-v, 0) / P.reverseMaxSpeed, 1);
      drive = -(throttle > 0 ? throttle * 9000 * lim : P.creepForce * lim);
    }
    // resistances always oppose motion
    const resist = P.rolling * P.mass * G + 0.5 * 1.2 * P.dragArea * v * v;
    // curb bumps cost a little speed
    let force = drive - Math.sign(v) * resist * (Math.abs(v) > 0.01 ? 1 : 0);
    let vNew = v + (force / P.mass) * dt;

    // Brakes: decelerate toward zero but never push backwards.
    const brakeDecel = Math.max(brake * P.brakeDecel, this.parkingBrake ? P.parkBrakeDecel : 0);
    if (brakeDecel > 0) {
      const dv = brakeDecel * dt;
      if (Math.abs(vNew) <= dv) {
        // Stopped: brakes hold unless the engine is strong enough to overcome them.
        vNew = Math.abs(drive / P.mass) > brakeDecel ? vNew - Math.sign(vNew) * dv : 0;
      } else vNew -= Math.sign(vNew) * dv;
    }
    // At standstill with no drive, rolling resistance holds the bus.
    if (Math.abs(vNew) < 0.02 && Math.abs(drive) < resist) vNew = 0;

    this.accel = (vNew - v) / dt;
    this.v = vNew;

    // ---- move ----
    const yawRate = -(this.v * Math.tan(delta)) / L;
    this.latAccel = this.v * yawRate;
    this.yaw += yawRate * dt;
    this.x += -Math.sin(this.yaw) * this.v * dt;
    this.z += -Math.cos(this.yaw) * this.v * dt;

    this.collide();
    this.curbs(dt);
  }

  // Wheel contact points in world space: FL, FR, RL, RR.
  wheelPoints() {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const pts = [[-1.05, -BUS.wheelbase], [1.05, -BUS.wheelbase], [-0.95, 0], [0.95, 0]];
    return pts.map(([lx, lz]) => ({ x: this.x + lx * c + lz * s, z: this.z - lx * s + lz * c }));
  }

  curbs(dt) {
    const pts = this.wheelPoints();
    let newHit = false;
    pts.forEach((p, i) => {
      const on = this.city.isOnCurb(p.x, p.z) ? 0.15 : 0;
      if (on > this.wheelH[i] && Math.abs(this.v) > 0.3) newHit = true;
      this.wheelH[i] = on;
    });
    if (newHit) {
      this.curbHits++;
      this.v *= 0.8;
      this.events.push('Curb strike!');
      this.jolt = 1;
    }
    const h = this.wheelH;
    const front = (h[0] + h[1]) / 2, rear = (h[2] + h[3]) / 2;
    const left = (h[0] + h[2]) / 2, right = (h[1] + h[3]) / 2;
    const k = 1 - Math.exp(-dt * 12);
    const targetY = (front + rear) / 2;
    // body pitch: nose dips when braking; roll leans out in turns
    const targetPitch = (front - rear) / BUS.wheelbase + Math.max(-0.02, Math.min(0.02, -this.accel * 0.004));
    const targetRoll = (right - left) / 2.0 + Math.max(-0.04, Math.min(0.04, this.latAccel * 0.006));
    this.bodyY += (targetY - this.bodyY) * k;
    this.pitch += (targetPitch - this.pitch) * k;
    this.roll += (targetRoll - this.roll) * k;
  }

  collide() {
    // Bus footprint as an oriented box.
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
    const midLocalZ = (BUS.rear - BUS.front) / 2;
    const bus = {
      cx: this.x + midLocalZ * s, cz: this.z + midLocalZ * c,
      hx: BUS.width / 2, hz: BUS.length / 2,
      ux: c, uz: -s, vx: s, vz: c,
    };
    const near = this.city.obstacles.query(bus.cx, bus.cz, BUS.length / 2 + 2);
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      let any = false;
      for (const o of near) {
        const mtv = obbOverlap(bus, o);
        if (!mtv) continue;
        any = true;
        hit = true;
        this.x += mtv.x; this.z += mtv.z;
        bus.cx += mtv.x; bus.cz += mtv.z;
      }
      if (!any) break;
    }
    if (hit) {
      if (Math.abs(this.v) > 0.8 && this.time - this.lastHitTime > 1) {
        this.collisions++;
        this.events.push(Math.abs(this.v) > 4 ? 'Crash!' : 'Scrape!');
        this.jolt = Math.min(2, Math.abs(this.v) / 3);
      }
      this.lastHitTime = this.time;
      this.v *= -0.1;
    }
  }
}

// Separating-axis test for two oriented boxes on the ground plane.
// Returns the shortest push (x, z) that moves box A out of box B, or null.
function obbOverlap(A, B) {
  const axes = [[A.ux, A.uz], [A.vx, A.vz], [B.ux, B.uz], [B.vx, B.vz]];
  let best = Infinity, bx = 0, bz = 0;
  const dx = A.cx - B.cx, dz = A.cz - B.cz;
  for (const [ax, az] of axes) {
    const ra = A.hx * Math.abs(A.ux * ax + A.uz * az) + A.hz * Math.abs(A.vx * ax + A.vz * az);
    const rb = B.hx * Math.abs(B.ux * ax + B.uz * az) + B.hz * Math.abs(B.vx * ax + B.vz * az);
    const d = dx * ax + dz * az;
    const overlap = ra + rb - Math.abs(d);
    if (overlap <= 0) return null;
    if (overlap < best) {
      best = overlap;
      const sgn = d < 0 ? -1 : 1;
      bx = ax * sgn; bz = az * sgn;
    }
  }
  return { x: bx * (best + 0.001), z: bz * (best + 0.001) };
}
