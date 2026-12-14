// A 40 ft low-floor transit bus (in the style of a Gillig Low Floor), with a
// driver's cockpit, a steering wheel that turns, gauges and working mirrors.
//
// Bus local frame: origin = centre of the rear axle on the ground.
// Forward is -Z, right is +X, up is +Y. Units are metres.
import * as THREE from 'three';
import * as TX from './textures.js';

// Layers decide which camera sees what:
//  0 = everyone, 1 = outside of the bus only (chase camera and mirror cameras),
//  2 = inside of the bus only (driver camera).
export const LAYER_EXT = 1;
export const LAYER_INT = 2;

export const BUS = {
  length: 12.2, // 40 ft
  width: 2.59, // 102 in
  height: 3.1,
  wheelbase: 7.09,
  front: 9.29, // rear axle to front bumper
  rear: 2.91, // rear axle to rear bumper
  wheelRadius: 0.5,
  eye: new THREE.Vector3(-0.72, 2.0, -7.85), // driver's eyes
};

function mesh(geo, mat, layer, parent, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  if (layer) m.layers.set(layer);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

// Box from min/max corners.
function box(parent, mat, layer, x0, x1, y0, y1, z0, z1, opts) {
  const m = mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, layer, parent, opts);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return m;
}

export function buildBus() {
  const root = new THREE.Group();
  root.name = 'bus';
  const body = new THREE.Group(); // tilts with pitch / roll
  root.add(body);

  const W = BUS.width / 2; // half width
  const ZF = -BUS.front, ZR = BUS.rear;
  const WIN_Y0 = 1.15, WIN_Y1 = 2.3, ROOF = 3.05;

  const mat = {
    white: new THREE.MeshStandardMaterial({ color: 0xf1f1ee, roughness: 0.4, metalness: 0.1 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x1e4b8f, roughness: 0.4, metalness: 0.1 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xf2b51d, roughness: 0.4 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1b2530, roughness: 0.1, metalness: 0.6 }),
    black: new THREE.MeshStandardMaterial({ color: 0x151617, roughness: 0.8 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.8 }),
    head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 0.4 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0xff1010, emissiveIntensity: 0.15 }),
    amberL: new THREE.MeshStandardMaterial({ color: 0x6a4300, emissive: 0xffa000, emissiveIntensity: 0 }),
    amberR: new THREE.MeshStandardMaterial({ color: 0x6a4300, emissive: 0xffa000, emissiveIntensity: 0 }),
    // interior
    wall: new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: 0.7 }),
    floor: new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.95 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xe4e4df, roughness: 0.8 }),
    dash: new THREE.MeshStandardMaterial({ color: 0x484c52, roughness: 0.75 }),
    dashLight: new THREE.MeshStandardMaterial({ color: 0x303336, roughness: 0.6 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x2f4256, roughness: 0.9 }),
    driverSeat: new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.9 }),
    pole: new THREE.MeshStandardMaterial({ color: 0xe8c21c, roughness: 0.35, metalness: 0.3 }),
    lightStrip: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6 }),
    windshield: new THREE.MeshStandardMaterial({ color: 0xa8c0cc, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.2, depthWrite: false }),
    shade: new THREE.MeshStandardMaterial({ color: 0x111111, transparent: true, opacity: 0.55, depthWrite: false }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x141516, roughness: 0.5 }),
    wheelMark: new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.5 }),
    button: [0xd23b2b, 0x2fa84f, 0xe0b81f, 0x2f6fd2, 0xdddddd].map((c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.25 })),
    farebox: new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: 0.5, metalness: 0.5 }),
  };

  // =====================================================================
  // EXTERIOR (seen from the chase camera and in the mirrors)
  // =====================================================================
  const ext = new THREE.Group();
  body.add(ext);
  const E = LAYER_EXT;
  const FW = -BUS.wheelbase; // front axle z
  const arch = 0.68; // half length of wheel openings

  // Lower body in pieces, leaving openings for the wheels.
  const lowerSegs = [[ZF, FW - arch], [FW + arch, -arch], [arch, ZR]];
  for (const [z0, z1] of lowerSegs) box(ext, mat.white, E, -W, W, 0.32, WIN_Y0, z0, z1);
  for (const zc of [FW, 0]) {
    box(ext, mat.white, E, -W, W, 1.05, WIN_Y0, zc - arch, zc + arch); // above the arch
    box(ext, mat.black, E, -W + 0.32, W - 0.32, 0.32, 1.05, zc - arch, zc + arch); // wheelhouse
  }
  // Window band, upper body, roof.
  box(ext, mat.glass, E, -W + 0.01, W - 0.01, WIN_Y0, WIN_Y1, ZF + 0.08, ZR - 0.05);
  box(ext, mat.white, E, -W, W, WIN_Y1, ROOF, ZF + 0.05, ZR);
  box(ext, mat.white, E, -1.0, 1.0, ROOF, ROOF + 0.28, 0.4, 2.6); // A/C pod
  box(ext, mat.white, E, -0.8, 0.8, ROOF, ROOF + 0.18, -5.5, -3.5); // roof hatch fairing
  // Window pillars (white) so the window band reads as separate windows.
  for (let z = ZF + 2.4; z < ZR - 0.5; z += 1.55) {
    box(ext, mat.white, E, -W - 0.005, -W + 0.05, WIN_Y0, WIN_Y1, z, z + 0.1);
    if (z > -7.6 && !(z > -3.8 && z < -2.3)) box(ext, mat.white, E, W - 0.05, W + 0.005, WIN_Y0, WIN_Y1, z, z + 0.1);
  }
  // Livery: blue band with a gold pinstripe, on both sides and the front.
  for (const s of [-1, 1]) {
    for (const [z0, z1] of lowerSegs) box(ext, mat.blue, E, s * W - 0.012, s * W + 0.012, 0.5, 0.82, z0, z1);
    box(ext, mat.gold, E, s * W - 0.013, s * W + 0.013, 0.85, 0.9, ZF + 0.2, ZR);
  }
  box(ext, mat.blue, E, -W, W, 0.5, 0.82, ZF - 0.012, ZF + 0.1);
  // Front: bumper, headlights, destination sign, bike rack.
  box(ext, mat.black, E, -W + 0.05, W - 0.05, 0.28, 0.5, ZF - 0.15, ZF + 0.2);
  for (const s of [-1, 1]) {
    box(ext, mat.head, E, s * (W - 0.42) - 0.18, s * (W - 0.42) + 0.18, 0.62, 0.78, ZF - 0.02, ZF + 0.02, { cast: false });
    box(ext, s < 0 ? mat.amberL : mat.amberR, E, s * (W - 0.12) - 0.08, s * (W - 0.12) + 0.08, 0.62, 0.78, ZF - 0.02, ZF + 0.02, { cast: false });
    box(ext, s < 0 ? mat.amberL : mat.amberR, E, s * W - 0.02, s * W + 0.02, 0.95, 1.05, FW + arch + 0.3, FW + arch + 0.5, { cast: false }); // side marker
  }
  const destTex = TX.destinationTexture('DRIVER TRAINING');
  const dest = mesh(new THREE.PlaneGeometry(1.9, 0.26), new THREE.MeshBasicMaterial({ map: destTex }), E, ext, { cast: false });
  dest.position.set(0, 2.62, ZF + 0.07);
  dest.rotation.y = Math.PI;
  box(ext, mat.black, E, -W + 0.15, W - 0.15, 2.46, 2.78, ZF + 0.06, ZF + 0.075);
  // Bike rack (folded up)
  for (const x of [-0.55, 0.55]) box(ext, mat.black, 0, x - 0.03, x + 0.03, 0.4, 1.02, ZF - 0.45, ZF - 0.39);
  box(ext, mat.black, 0, -0.62, 0.62, 0.98, 1.02, ZF - 0.45, ZF - 0.39);
  box(ext, mat.black, 0, -0.62, 0.62, 0.4, 0.44, ZF - 0.45, ZF - 0.15);
  // Rear: engine door, tail lights.
  box(ext, mat.black, E, -0.9, 0.9, 0.45, 1.1, ZR - 0.01, ZR + 0.01, { cast: false });
  for (const s of [-1, 1]) {
    box(ext, mat.tail, E, s * (W - 0.18) - 0.12, s * (W - 0.18) + 0.12, 0.7, 1.15, ZR - 0.01, ZR + 0.02, { cast: false });
    box(ext, s < 0 ? mat.amberL : mat.amberR, E, s * (W - 0.18) - 0.12, s * (W - 0.18) + 0.12, 1.18, 1.35, ZR - 0.01, ZR + 0.02, { cast: false });
  }
  box(ext, mat.tail, E, -0.35, 0.35, 2.9, 2.98, ZR - 0.01, ZR + 0.02, { cast: false }); // high brake light

  // Wheels. Front wheels steer; rear axle has dual tyres.
  const tireGeo = new THREE.CylinderGeometry(BUS.wheelRadius, BUS.wheelRadius, 0.3, 24).rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.31, 16).rotateZ(Math.PI / 2);
  const wheels = [];
  const makeWheel = (x, z, steer, dual) => {
    const steerG = new THREE.Group();
    steerG.position.set(x, BUS.wheelRadius, z);
    root.add(steerG);
    const spin = new THREE.Group();
    steerG.add(spin);
    const tw = dual ? 0.62 : 0.3;
    const t = mesh(tireGeo, mat.tire, E, spin);
    t.scale.x = tw / 0.3;
    const r = mesh(rimGeo, mat.rim, E, spin);
    r.scale.x = (tw + 0.01) / 0.3;
    // a lug-nut bar so you can see the wheel spin
    const lug = mesh(new THREE.BoxGeometry(tw + 0.03, 0.06, 0.4), mat.black, E, spin);
    lug.castShadow = false;
    wheels.push({ steerG, spin, steer });
  };
  makeWheel(-W + 0.2, FW, true, false);
  makeWheel(W - 0.2, FW, true, false);
  makeWheel(-W + 0.36, 0, false, true);
  makeWheel(W - 0.36, 0, false, true);

  // Doors (layer 0: you see them from inside too). Front door: right side, ahead of the front axle.
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x2a3540, roughness: 0.1, metalness: 0.5, transparent: true, opacity: 0.55 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 });
  const doorLeaves = [];
  const FD0 = ZF + 0.25, FD1 = FW - arch - 0.05; // front door opening
  {
    const mid = (FD0 + FD1) / 2, half = (FD1 - FD0) / 2;
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      g.position.set(W + 0.015, 0, mid + (s * half) / 2);
      body.add(g);
      box(g, doorMat, 0, -0.015, 0.015, 0.4, 2.25, -half / 2 + 0.03, half / 2 - 0.03, { cast: false });
      box(g, frameMat, 0, -0.02, 0.02, 0.4, 2.25, s > 0 ? half / 2 - 0.05 : -half / 2, s > 0 ? half / 2 : -half / 2 + 0.05);
      box(g, frameMat, 0, -0.02, 0.02, 1.2, 1.25, -half / 2, half / 2);
      doorLeaves.push({ g, s, base: g.position.clone(), half });
    }
  }
  // Rear door (closed, decorative)
  box(ext, doorMat, E, W - 0.01, W + 0.02, 0.4, 2.25, -3.6, -2.45, { cast: false });
  box(ext, frameMat, E, W, W + 0.025, 0.4, 2.25, -3.05, -3.0, { cast: false });

  // =====================================================================
  // MIRRORS (layer 0 so the driver sees them through the glass)
  // =====================================================================
  const mirrors = [];
  const makeMirror = (side, pos, armFrom, target) => {
    const g = new THREE.Group();
    g.position.copy(pos);
    body.add(g);
    // arm
    const armVec = new THREE.Vector3().subVectors(armFrom, pos);
    const arm = mesh(new THREE.CylinderGeometry(0.018, 0.018, armVec.length(), 6), mat.black, 0, g);
    arm.position.copy(armVec).multiplyScalar(0.5);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armVec.clone().normalize());
    // housing
    const hw = 0.3, hh = 0.46;
    box(g, mat.black, 0, -hw / 2 - 0.02, hw / 2 + 0.02, -hh / 2 - 0.02, hh / 2 + 0.02, -0.07, 0.0);
    // render target + glass
    const rt = new THREE.WebGLRenderTarget(200, 300, { samples: 2 });
    const geo = new THREE.PlaneGeometry(hw, hh);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)); // a mirror is flipped left-right
    const glass = mesh(geo, new THREE.MeshBasicMaterial({ map: rt.texture }), 0, g, { cast: false, receive: false });
    glass.position.z = 0.005;
    // camera looking backwards from the glass
    const cam = new THREE.PerspectiveCamera(30, hw / hh, 0.1, 400);
    cam.position.set(0, 0, 0.05);
    g.add(cam);
    cam.layers.enable(LAYER_EXT);
    g.updateMatrixWorld(true);
    const t = target.clone().sub(pos); // target in mirror-local coordinates (group has no rotation)
    cam.lookAt(g.localToWorld(t.clone()));
    cam.userData.localTarget = t;
    mirrors.push({ side, group: g, rt, cam, glass });
  };
  // Driver side (left): on an arm off the front corner.
  makeMirror('left', new THREE.Vector3(-W - 0.38, 1.95, ZF - 0.12), new THREE.Vector3(-W + 0.05, 2.35, ZF + 0.1), new THREE.Vector3(-W - 0.38 - 1.0, 1.0, ZF + 14));
  // Curb side (right): mounted high and forward, as on most US transit buses.
  makeMirror('right', new THREE.Vector3(W + 0.42, 2.25, ZF - 0.22), new THREE.Vector3(W - 0.05, 2.7, ZF + 0.08), new THREE.Vector3(W + 0.42 + 1.2, 0.9, ZF + 14));

  // =====================================================================
  // INTERIOR / COCKPIT (driver camera only)
  // =====================================================================
  const int = new THREE.Group();
  body.add(int);
  const I = LAYER_INT;
  const IW = W - 0.04; // inner wall line
  const FLOOR = 0.38, CEIL = 2.62, IZF = ZF + 0.08;

  box(int, mat.floor, I, -IW, IW, 0.3, FLOOR, IZF, ZR - 0.05);
  box(int, mat.ceiling, I, -IW, IW, CEIL, CEIL + 0.06, IZF, ZR - 0.05);
  for (const x of [-0.95, 0.95]) box(int, mat.lightStrip, I, x - 0.12, x + 0.12, CEIL - 0.02, CEIL, -7.6, ZR - 0.4, { cast: false });
  box(int, mat.wall, I, -IW, IW, FLOOR, ROOF, ZR - 0.08, ZR - 0.03); // rear wall
  // Front wall below the windshield and the header above it (destination sign box).
  box(int, mat.dash, I, -IW, IW, FLOOR, 1.0, IZF - 0.03, IZF);
  box(int, mat.wall, I, -IW, IW, 2.42, CEIL, IZF - 0.03, IZF + 0.2);
  box(int, mat.dash, I, -IW, IW, 2.4, 2.44, IZF, IZF + 0.22);
  // Windshield glass, centre post and corner pillars.
  const ws = mesh(new THREE.PlaneGeometry(2 * IW, 1.42), mat.windshield, I, int, { cast: false, receive: false });
  ws.position.set(0, 1.71, IZF - 0.035);
  box(int, mat.dash, I, -0.025, 0.025, 1.0, 2.42, IZF - 0.05, IZF);
  for (const s of [-1, 1]) box(int, mat.dash, I, s * IW - 0.07, s * IW + 0.07, 1.0, 2.42, IZF - 0.05, IZF + 0.12);
  // Roller sun shade on the driver's side, half down.
  const shade = mesh(new THREE.PlaneGeometry(1.05, 0.3), mat.shade, I, int, { cast: false, receive: false });
  shade.position.set(-0.68, 2.27, IZF + 0.02);
  // Wipers resting at the bottom of the windshield.
  for (const x of [-0.75, 0.45]) {
    const w = box(int, mat.black, 0, -0.45, 0.45, -0.012, 0.012, -0.012, 0.012, { cast: false });
    w.position.set(x, 1.08, IZF - 0.06);
    w.rotation.z = 0.12;
  }

  // Side walls with window openings.
  const sideWall = (s) => {
    const x0 = s < 0 ? -IW - 0.04 : IW, x1 = s < 0 ? -IW : IW + 0.04;
    const doorRanges = s > 0 ? [[FD0, FD1], [-3.6, -2.45]] : [];
    // lower and upper bands
    let zs = [[IZF, ZR - 0.05]];
    for (const [a, b] of doorRanges) zs = zs.flatMap(([lo, hi]) => (b <= lo || a >= hi ? [[lo, hi]] : [[lo, a], [b, hi]].filter(([p, q]) => q > p)));
    for (const [a, b] of zs) {
      box(int, mat.wall, I, x0, x1, FLOOR, WIN_Y0, a, b);
      box(int, mat.wall, I, x0, x1, WIN_Y1, CEIL, a, b);
    }
    for (const [a, b] of doorRanges) box(int, mat.wall, I, x0, x1, 2.25, CEIL, a, b);
    // window pillars
    const first = s < 0 ? -7.25 : FD1 + 0.05;
    for (let z = first; z < ZR - 0.4; z += 1.55) {
      if (doorRanges.some(([a, b]) => z > a - 0.1 && z < b)) continue;
      box(int, mat.wall, I, x0, x1, WIN_Y0, WIN_Y1, z, z + 0.1);
    }
  };
  sideWall(-1);
  sideWall(1);

  // Front wheelhouses and rear wheelhouses inside.
  for (const s of [-1, 1]) {
    box(int, mat.floor, I, s > 0 ? IW - 0.6 : -IW, s > 0 ? IW : -IW + 0.6, FLOOR, 0.95, FW - arch, FW + arch);
    box(int, mat.floor, I, s > 0 ? IW - 0.62 : -IW, s > 0 ? IW : -IW + 0.62, FLOOR, 0.85, -arch, arch);
  }

  // Driver's area: raised platform, seat, dash, side console, farebox.
  box(int, mat.floor, I, -IW, -0.25, FLOOR, 0.72, -8.75, -6.9);
  box(int, mat.driverSeat, I, -0.98, -0.46, 0.72, 1.15, -7.95, -7.4); // seat base + cushion
  const seatBack = box(int, mat.driverSeat, I, -0.98, -0.46, 0, 0.82, -0.06, 0.06);
  seatBack.position.set(-0.72, 1.55, -7.35);
  seatBack.rotation.x = -0.18;
  box(int, mat.dash, I, -IW, -0.18, 1.0, 1.2, IZF, -8.75); // dash top on driver side
  box(int, mat.dash, I, -0.18, IW, 1.0, 1.08, IZF, -8.95); // lower dash on the door side
  const binnacle = box(int, mat.dash, I, -0.5, 0.5, -0.17, 0.17, -0.15, 0.15);
  binnacle.position.set(-0.72, 1.36, -8.8);
  binnacle.scale.set(0.62, 0.9, 0.7);
  // Left switch console with coloured buttons.
  const consoleTop = box(int, mat.dash, I, -0.14, 0.14, -0.06, 0.06, -0.55, 0.55);
  consoleTop.position.set(-IW + 0.16, 1.0, -8.05);
  consoleTop.rotation.z = -0.35;
  box(int, mat.dash, I, -IW, -IW + 0.3, FLOOR, 0.98, -8.6, -7.5);
  for (let i = 0; i < 10; i++) {
    const b = box(consoleTop, mat.button[i % 5], 0, -0.025, 0.025, 0.06, 0.08, -0.025, 0.025, { cast: false });
    b.layers.set(I);
    b.position.set(i % 2 ? 0.05 : -0.05, 0.07, -0.42 + Math.floor(i / 2) * 0.2);
  }
  // Farebox to the driver's right
  box(int, mat.farebox, I, -0.12, 0.22, FLOOR, 1.22, -8.25, -7.95);
  const fareScreen = mesh(new THREE.PlaneGeometry(0.2, 0.08), new THREE.MeshBasicMaterial({ color: 0x3fa9f5 }), I, int, { cast: false });
  fareScreen.position.set(0.05, 1.12, -7.949);

  // Passenger seats, stanchions and grab rails.
  for (let z = -5.9; z < ZR - 0.6; z += 0.82) {
    for (const s of [-1, 1]) {
      if (s > 0 && z > -4.1 && z < -2.2) continue; // rear door area
      const onWheel = z > -0.8 && z < 0.8;
      const y0 = onWheel ? 0.85 : FLOOR;
      const xo = s * (IW - 0.47);
      box(int, mat.seat, I, xo - 0.44, xo + 0.44, y0 + 0.4, y0 + 0.5, z - 0.22, z + 0.2);
      box(int, mat.seat, I, xo - 0.44, xo + 0.44, y0 + 0.5, y0 + 1.15, z + 0.16, z + 0.26);
      box(int, mat.floor, I, xo - 0.05, xo + 0.05, y0, y0 + 0.4, z - 0.05, z + 0.05);
    }
  }
  const poleGeo = new THREE.CylinderGeometry(0.02, 0.02, 1, 8);
  for (const [x, z] of [[0.35, -6.9], [-0.3, -5.5], [0.3, -4.2], [-0.3, -2.4], [0.3, -1.8], [-0.3, 0.9]]) {
    const p = mesh(poleGeo, mat.pole, I, int, { cast: false });
    p.scale.y = CEIL - FLOOR;
    p.position.set(x, (CEIL + FLOOR) / 2, z);
  }
  for (const x of [-0.75, 0.75]) {
    const r = mesh(poleGeo, mat.pole, I, int, { cast: false });
    r.scale.y = 7.6;
    r.rotation.x = Math.PI / 2;
    r.position.set(x, 2.15, -3.0);
  }

  // ----- Steering wheel -----
  // Almost flat, like a real bus wheel: the wheel plane is tipped 60 degrees back.
  const wheelMount = new THREE.Group();
  wheelMount.position.set(-0.72, 1.5, -8.3);
  wheelMount.rotation.x = -Math.PI / 3;
  int.add(wheelMount);
  const column = mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.6, 12).rotateX(Math.PI / 2), mat.dash, I, wheelMount);
  column.position.z = -0.3;
  const steeringWheel = new THREE.Group();
  wheelMount.add(steeringWheel);
  mesh(new THREE.TorusGeometry(0.25, 0.024, 12, 48), mat.wheel, I, steeringWheel);
  const hub = mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.06, 20).rotateX(Math.PI / 2), mat.wheel, I, steeringWheel);
  hub.position.z = 0.01;
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const sp = mesh(new THREE.BoxGeometry(0.18, 0.035, 0.02), mat.wheel, I, steeringWheel);
    sp.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0);
    sp.rotation.z = a;
  }
  // light grip marker at 12 o'clock so you can see how far the wheel has turned
  const marker = mesh(new THREE.TorusGeometry(0.25, 0.027, 8, 8, 0.18), mat.wheelMark, I, steeringWheel);
  marker.rotation.z = Math.PI / 2 - 0.09;
  // Horn button logo
  const logo = mesh(new THREE.CircleGeometry(0.035, 16), mat.wheelMark, I, steeringWheel, { cast: false });
  logo.position.z = 0.045;

  // ----- Gauges and status panel -----
  const gaugeGroup = new THREE.Group();
  gaugeGroup.position.set(-0.72, 1.45, -8.63);
  int.add(gaugeGroup);
  gaugeGroup.lookAt(body.localToWorld(BUS.eye.clone())); // body is at origin at build time
  const speedo = mesh(new THREE.CircleGeometry(0.09, 40), new THREE.MeshBasicMaterial({ map: TX.speedoTexture() }), I, gaugeGroup, { cast: false });
  const needlePivot = new THREE.Group();
  needlePivot.position.z = 0.004;
  gaugeGroup.add(needlePivot);
  const needle = mesh(new THREE.BoxGeometry(0.08, 0.005, 0.002), new THREE.MeshBasicMaterial({ color: 0xff5522 }), I, needlePivot, { cast: false });
  needle.position.x = 0.032;
  needle.scale.x = 0.9;
  const hubCap = mesh(new THREE.CircleGeometry(0.01, 12), new THREE.MeshBasicMaterial({ color: 0x222222 }), I, gaugeGroup, { cast: false });
  hubCap.position.z = 0.006;
  speedo.material.map.colorSpace = THREE.SRGBColorSpace;

  // Status panel: gear, turn signals, parking brake, doors. Redrawn only when it changes.
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = 256;
  panelCanvas.height = 96;
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  const panel = mesh(new THREE.PlaneGeometry(0.2, 0.075), new THREE.MeshBasicMaterial({ map: panelTex }), I, int, { cast: false });
  panel.position.set(-0.2, 1.3, -8.7);
  panel.lookAt(BUS.eye);
  const panelBack = box(int, mat.dash, I, -0.12, 0.12, -0.05, 0.05, -0.03, 0);
  panelBack.position.copy(panel.position);
  panelBack.quaternion.copy(panel.quaternion);
  panelBack.translateZ(-0.02);
  let panelKey = '';
  function drawPanel(s, blinkOn) {
    const key = [s.gear, s.signal, blinkOn, s.parkingBrake, s.doorOpen, s.interlock].join('|');
    if (key === panelKey) return;
    panelKey = key;
    const g = panelCanvas.getContext('2d');
    g.fillStyle = '#0a0b0c';
    g.fillRect(0, 0, 256, 96);
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ['D', 'N', 'R'].forEach((k, i) => {
      const on = s.gear === k;
      g.fillStyle = on ? '#1f7a3a' : '#222';
      g.fillRect(14 + i * 46, 8, 40, 40);
      g.fillStyle = on ? '#eaffea' : '#555';
      g.fillText(k, 34 + i * 46, 30);
    });
    const arrow = (x, dir, on) => {
      g.fillStyle = on ? '#2cff6a' : '#1d2a20';
      g.beginPath();
      g.moveTo(x + dir * 20, 28); g.lineTo(x, 12); g.lineTo(x, 44);
      g.closePath();
      g.fill();
    };
    arrow(170, -1, blinkOn && (s.signal === 'left' || s.signal === 'hazard'));
    arrow(222, 1, blinkOn && (s.signal === 'right' || s.signal === 'hazard'));
    g.font = 'bold 20px sans-serif';
    g.fillStyle = s.parkingBrake ? '#ff3b30' : '#2a1a1a';
    g.fillText('(P)', 40, 74);
    g.fillStyle = s.doorOpen ? '#ffb000' : '#2a2416';
    g.fillText('DOOR', 110, 74);
    g.fillStyle = s.interlock ? '#ff3b30' : '#2a1a1a';
    g.fillText('ILK', 190, 74);
    panelTex.needsUpdate = true;
  }

  // Driver's eye point. The driver camera hangs off this.
  const eye = new THREE.Object3D();
  eye.position.copy(BUS.eye);
  body.add(eye);

  // =====================================================================
  // Per-frame update
  // =====================================================================
  let doorAnim = 0;
  let spinAngle = 0;
  let blinkT = 0;
  function update(s, dt) {
    root.position.set(s.x, 0, s.z);
    root.rotation.y = s.yaw;
    body.position.y = s.bodyY;
    body.rotation.set(s.pitch, 0, s.roll, 'YXZ');
    // wheels
    spinAngle += (s.v / BUS.wheelRadius) * dt;
    for (const w of wheels) {
      w.spin.rotation.x = -spinAngle;
      if (w.steer) w.steerG.rotation.y = -s.roadWheelAngle;
    }
    // steering wheel: positive = turned right = clockwise as the driver sees it
    steeringWheel.rotation.z = -s.wheelAngle;
    needlePivot.rotation.z = TX.speedoAngle(Math.abs(s.v) * 2.23694);
    // doors
    doorAnim += Math.sign((s.doorOpen ? 1 : 0) - doorAnim) * Math.min(Math.abs((s.doorOpen ? 1 : 0) - doorAnim), dt * 1.6);
    for (const d of doorLeaves) {
      d.g.position.set(d.base.x + 0.12 * doorAnim, d.base.y, d.base.z + d.s * d.half * 0.42 * doorAnim);
    }
    // lights
    blinkT += dt;
    const blinkOn = s.signal !== 'off' && blinkT % 0.8 < 0.45;
    mat.amberL.emissiveIntensity = blinkOn && (s.signal === 'left' || s.signal === 'hazard') ? 2.2 : 0;
    mat.amberR.emissiveIntensity = blinkOn && (s.signal === 'right' || s.signal === 'hazard') ? 2.2 : 0;
    mat.tail.emissiveIntensity = s.brake > 0.05 || s.parkingBrake ? 2.0 : 0.25;
    drawPanel(s, blinkOn);
    return blinkOn;
  }

  root.updateMatrixWorld(true);

  return { root, body, eye, mirrors, update, steeringWheel };
}
