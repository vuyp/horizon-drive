// PittsburghDrive: city bus mode. Sets up the scene, runs the game loop.
import * as THREE from 'three';
import { buildCity } from './city.js';
import { buildBus, BUS, LAYER_EXT, LAYER_INT } from './bus.js';
import { BusPhysics, PHYS } from './physics.js';
import { Controls } from './controls.js';
import { Sound } from './sound.js';

const params = new URLSearchParams(location.search);
const LOW = params.get('q') === 'low';
const WHEEL_MAX = PHYS.wheelMaxTurns * Math.PI * 2;

// ---------------- renderer, scene, lights ----------------
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1 : 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xa8c3dc);
scene.fog = new THREE.Fog(0xb7c8d6, 80, 520);

const hemi = new THREE.HemisphereLight(0xdce8f5, 0x5d5548, 1.25);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0dc, 2.7);
const SUN_OFFSET = new THREE.Vector3(-55, 95, 35);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 300 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// ---------------- world ----------------
const city = buildCity(scene);
const bus = buildBus();
scene.add(bus.root);
const phys = new BusPhysics(city, city.spawn);
phys.parkingBrake = true; // like a real bus at the start of a shift

// ---------------- cameras ----------------
const cockpitCam = new THREE.PerspectiveCamera(74, innerWidth / innerHeight, 0.05, 900);
cockpitCam.layers.enable(LAYER_INT);
bus.eye.add(cockpitCam);
const chaseCam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.1, 1200);
chaseCam.layers.enable(LAYER_EXT);
scene.add(chaseCam);
let camMode = 'cockpit';

// ---------------- input, sound, HUD ----------------
const controls = new Controls(canvas);
const sound = new Sound();
const $ = (id) => document.getElementById(id);
const hud = {
  speed: $('speed'), gear: $('gear'), status: $('status'), street: $('street'),
  stats: $('stats'), msg: $('msg'), mouse: $('mousebox'), steerDot: $('steer-dot'), pedal: $('pedal'), pedalFill: $('pedal-fill'),
};
let msgTimer = 0;
function message(text, seconds = 2.2) {
  hud.msg.textContent = text;
  hud.msg.style.opacity = 1;
  msgTimer = seconds;
}

controls.on('Digit1', () => phys.setGear('D'));
controls.on('KeyF', () => phys.setGear('D'));
controls.on('Digit2', () => phys.setGear('N'));
controls.on('KeyN', () => phys.setGear('N'));
controls.on('Digit3', () => phys.setGear('R'));
controls.on('KeyR', () => phys.setGear('R'));
controls.on('Space', () => { phys.parkingBrake = !phys.parkingBrake; });
controls.on('KeyO', () => {
  if (!phys.doorOpen && Math.abs(phys.v) > 1.5) return message('Slow down before opening the door');
  phys.doorOpen = !phys.doorOpen;
});
controls.on('KeyZ', () => { phys.signal = phys.signal === 'left' ? 'off' : 'left'; });
controls.on('KeyX', () => { phys.signal = phys.signal === 'right' ? 'off' : 'right'; });
controls.on('KeyB', () => { phys.signal = phys.signal === 'hazard' ? 'off' : 'hazard'; });
controls.on('KeyC', () => { camMode = camMode === 'cockpit' ? 'chase' : 'cockpit'; controls.recenter(); });
controls.on('KeyV', () => controls.recenter());
controls.on('KeyM', () => message(sound.toggleMute() ? 'Sound off' : 'Sound on'));
controls.on('Tab', () => $('help').classList.toggle('hidden'));
controls.on('Backspace', () => { phys.reset(city.spawn); phys.parkingBrake = true; controls.mouseSteer = 0; message('Back at the bus stop'); });

$('start').addEventListener('click', () => {
  $('intro').classList.add('hidden');
  controls.enabled = true;
  sound.start();
  if (phys.parkingBrake) message('Parking brake is on: press Space to release it', 4);
});

window.addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  for (const c of [cockpitCam, chaseCam]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
});

// Which street are we on? (for the HUD)
function streetName(x, z) {
  for (const S of city.streets.EW) if (Math.abs(z - S.c) <= S.h && x >= S.from && x <= S.to) {
    for (const X of city.streets.NS) if (Math.abs(x - X.c) <= X.h) return `${S.name} & ${X.name}`;
    return S.name;
  }
  for (const S of city.streets.NS) if (Math.abs(x - S.c) <= S.h && z >= S.from && z <= S.to) return S.name;
  return '';
}

function insideBuilding(x, z) {
  for (const o of city.obstacles.query(x, z, 1)) {
    if (o.kind === 'building' && Math.abs(x - o.cx) < o.hx + 0.5 && Math.abs(z - o.cz) < o.hz + 0.5) return true;
  }
  return false;
}

// Rough engine rpm for sound and HUD: a 6-speed automatic.
const SHIFTS = [0, 3.5, 7, 11.5, 16.5, 22, 40];
function engineRpm(v, throttle) {
  const s = Math.abs(v);
  let g = 0;
  while (g < SHIFTS.length - 2 && s > SHIFTS[g + 1]) g++;
  const frac = (s - SHIFTS[g]) / (SHIFTS[g + 1] - SHIFTS[g]);
  return phys.gear === 'N' ? 0.08 + throttle * 0.6 : Math.min(1, 0.1 + frac * 0.75 + throttle * 0.15);
}

// ---------------- main loop ----------------
const STEP = 1 / 120;
let acc = 0, last = performance.now(), time = 0, frame = 0;
let headZ = 0, jolt = 0, lastBlink = false;
const camPos = new THREE.Vector3(), camTarget = new THREE.Vector3(), tmp = new THREE.Vector3();
let chaseInit = false;

function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  time += dt;
  frame++;

  // physics
  controls.currentWheelFraction = phys.wheelAngle / WHEEL_MAX;
  const input = controls.read(WHEEL_MAX);
  acc += dt;
  while (acc >= STEP) { phys.step(STEP, input); acc -= STEP; }
  while (phys.events.length) message(phys.events.shift());
  if (phys.jolt) { jolt = Math.max(jolt, phys.jolt); phys.jolt = 0; }
  jolt = Math.max(0, jolt - dt * 3);

  city.updateSignals(time);
  const blinkOn = bus.update(phys, dt);
  if (blinkOn !== lastBlink && phys.signal !== 'off') sound.click(blinkOn);
  lastBlink = blinkOn;
  sound.update(engineRpm(phys.v, phys.throttle), phys.throttle);
  sound.horn(controls.enabled && controls.down('KeyH'));

  // cameras
  let cam;
  if (camMode === 'cockpit') {
    cam = cockpitCam;
    let glance = 0;
    if (controls.enabled && controls.down('KeyQ')) glance = 1.0;
    if (controls.enabled && controls.down('KeyE')) glance = -1.05;
    const yaw = controls.lookYaw + glance;
    const k = 1 - Math.exp(-dt * 10);
    cockpitCam.userData.yaw = (cockpitCam.userData.yaw ?? 0) + (yaw - (cockpitCam.userData.yaw ?? 0)) * k;
    cockpitCam.rotation.set(controls.lookPitch - 0.2, cockpitCam.userData.yaw, 0, 'YXZ');
    // head moves a little with braking/acceleration and bumps
    headZ += (Math.max(-0.06, Math.min(0.06, -phys.accel * 0.012)) - headZ) * (1 - Math.exp(-dt * 4));
    cockpitCam.position.set((Math.random() - 0.5) * 0.02 * jolt, (Math.random() - 0.5) * 0.03 * jolt, headZ);
    const fov = 74 * controls.zoom;
    if (Math.abs(cockpitCam.fov - fov) > 0.01) { cockpitCam.fov = fov; cockpitCam.updateProjectionMatrix(); }
  } else if (camMode === 'free') {
    cam = chaseCam; // debug: camera stays wherever you put it (window.game.chaseCam)
  } else {
    cam = chaseCam;
    const r = bus.root;
    const orbit = controls.lookYaw;
    const dist = 19 * controls.zoom;
    tmp.set(Math.sin(orbit) * dist, 5.2 + controls.lookPitch * -6, -3 + Math.cos(orbit) * dist);
    const want = r.localToWorld(tmp.clone());
    // Don't let the camera go inside buildings in narrow streets: pull it closer.
    const pivot = r.localToWorld(new THREE.Vector3(0, want.y, -4));
    for (let i = 0; i < 12 && insideBuilding(want.x, want.z); i++) want.lerp(pivot, 0.15);
    if (!chaseInit) { camPos.copy(want); chaseInit = true; }
    camPos.lerp(want, 1 - Math.exp(-dt * 4));
    camPos.y = Math.max(camPos.y, 1.2);
    chaseCam.position.copy(camPos);
    camTarget.copy(r.localToWorld(tmp.set(0, 1.6, -4)));
    chaseCam.lookAt(camTarget);
  }

  // shadows follow the bus (snapped to texels so they don't shimmer)
  const bx = bus.root.position.x, bz = bus.root.position.z;
  const snap = 140 / 2048;
  const sx = Math.round(bx / snap) * snap, sz = Math.round(bz / snap) * snap;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + SUN_OFFSET.x, SUN_OFFSET.y, sz + SUN_OFFSET.z);
  renderer.shadowMap.needsUpdate = true;

  // mirrors (every frame in the cockpit, every other frame outside)
  if (camMode === 'cockpit' || frame % 2 === 0) {
    for (const m of bus.mirrors) {
      m.glass.visible = false;
      renderer.setRenderTarget(m.rt);
      renderer.render(scene, m.cam);
      m.glass.visible = true;
    }
    renderer.setRenderTarget(null);
  }
  renderer.render(scene, cam);

  updateHud(dt);
}

function updateHud(dt) {
  const mph = Math.abs(phys.v) * 2.23694;
  hud.speed.textContent = mph.toFixed(0);
  hud.gear.textContent = phys.gear;
  const st = [];
  if (phys.parkingBrake) st.push('<span class="red">PARK BRAKE</span>');
  if (phys.doorOpen) st.push('<span class="amber">DOOR OPEN</span>');
  if (phys.interlock) st.push('<span class="red">INTERLOCK</span>');
  if (phys.signal !== 'off') st.push(`<span class="green">${phys.signal === 'hazard' ? 'HAZARDS' : phys.signal === 'left' ? '◀ SIGNAL' : 'SIGNAL ▶'}</span>`);
  hud.status.innerHTML = st.join(' ');
  hud.street.textContent = streetName(phys.x, phys.z);
  hud.stats.textContent = `Curb hits: ${phys.curbHits}   Collisions: ${phys.collisions}`;
  hud.mouse.classList.toggle('hidden', !controls.mouseDrive);
  hud.pedal.classList.toggle('hidden', !controls.mouseDrive);
  if (controls.mouseDrive) {
    hud.steerDot.style.left = `${50 + (phys.wheelAngle / WHEEL_MAX) * 50}%`;
    const p = controls.mousePedal;
    hud.pedalFill.style.height = `${Math.abs(p) * 50}%`;
    hud.pedalFill.style.bottom = p >= 0 ? '50%' : `${50 - Math.abs(p) * 50}%`;
    hud.pedalFill.style.background = p >= 0 ? '#3ad16b' : '#e5483b';
  }
  if (msgTimer > 0) {
    msgTimer -= dt;
    if (msgTimer <= 0) hud.msg.style.opacity = 0;
  }
}

requestAnimationFrame(loop);
// Handy for debugging in the browser console: window.game.phys.v etc.
window.game = { THREE, scene, city, bus, phys, controls, cockpitCam, chaseCam, renderer, setCam: (m) => (camMode = m), BUS };
