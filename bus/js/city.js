// A small, procedurally built US-style city grid.
//
// Coordinates: metres. Y is up. Streets that run east-west ("EW") run along X,
// streets that run north-south ("NS") run along Z. North is -Z.
// Traffic drives on the right.
import * as THREE from 'three';
import { mergeGeometries } from '../vendor/addons/BufferGeometryUtils.js';
import * as TX from './textures.js';

// ---------------------------------------------------------------------------
// Layout. Change these to reshape the city.
// ---------------------------------------------------------------------------

// Cross-sections, curb to curb (metres).
export const STREET_TYPES = {
  // Narrow two-way street: parking lane + one travel lane each way. 10.4 m.
  two: { parking: 2.1, lanes: 1, laneW: 3.1, sidewalk: 3.0, twoWay: true },
  // Main avenue: parking + two travel lanes each way. 18 m.
  avenue: { parking: 2.4, lanes: 2, laneW: 3.3, sidewalk: 3.6, twoWay: true },
  // One-way street: parking both sides + one wide lane. 8.2 m.
  oneway: { parking: 2.1, lanes: 1, laneW: 4.0, sidewalk: 3.0, twoWay: false },
};

const NS_STREETS = [
  { c: -200, type: 'two', name: 'Liberty St' },
  { c: -120, type: 'two', name: 'Penn St' },
  { c: -40, type: 'two', name: 'Smithfield St' },
  { c: 40, type: 'two', name: 'Grant St' },
  { c: 120, type: 'oneway', dir: -1, name: 'Ross St' }, // traffic goes north (-Z)
  { c: 200, type: 'two', name: 'Wood St' },
];
const EW_STREETS = [
  { c: -150, type: 'two', name: '1st Ave' },
  { c: -75, type: 'two', name: '2nd Ave' },
  { c: 0, type: 'avenue', name: 'Forbes Ave' },
  { c: 75, type: 'two', name: '4th Ave' },
  { c: 150, type: 'two', name: '5th Ave' },
];
const CITY_EDGE = 285; // outer edge of the built-up area
const CORNER_RADIUS = 5; // curb return radius at intersections
const NO_PARK_NEAR_CROSS = 9; // metres of no parking from the cross street curb line

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function prepStreet(s, axis) {
  const t = STREET_TYPES[s.type];
  const width = 2 * t.parking + (t.twoWay ? 2 : 1) * t.lanes * t.laneW;
  return {
    ...s,
    ...t,
    axis, // 'x' = runs along X (EW street), 'z' = runs along Z (NS street)
    h: width / 2,
    // rs: which lateral side (+1/-1) is on the RIGHT of traffic heading +s.
    rs: axis === 'x' ? 1 : -1,
    dir: s.dir || 0,
  };
}

// Street-local (s along the street, t across it) to world x/z.
function toWorld(S, s, t) {
  return S.axis === 'x' ? { x: s, z: S.c + t } : { x: S.c + t, z: s };
}

// Yaw (rotation about Y) of something facing along the street, +1 or -1.
function headingYaw(S, sign) {
  if (S.axis === 'x') return sign > 0 ? -Math.PI / 2 : Math.PI / 2;
  return sign > 0 ? Math.PI : 0;
}

// Collects many copies of one mesh and turns them into a single InstancedMesh.
class Batch {
  constructor(geo, mat, { cast = true, receive = false, colors = false } = {}) {
    Object.assign(this, { geo, mat, cast, receive, colors, mats: [], cols: [] });
  }
  add(x, y, z, yaw = 0, sx = 1, sy = 1, sz = 1, color) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
      new THREE.Vector3(sx, sy, sz),
    );
    this.mats.push(m);
    if (this.colors) this.cols.push(new THREE.Color(color ?? 0xffffff));
  }
  build() {
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, Math.max(1, this.mats.length));
    mesh.count = this.mats.length;
    this.mats.forEach((m, i) => mesh.setMatrixAt(i, m));
    if (this.colors) this.cols.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.castShadow = this.cast;
    mesh.receiveShadow = this.receive;
    mesh.computeBoundingSphere();
    return mesh;
  }
}

// Spatial hash so collision checks only look at nearby obstacles.
export class ObstacleGrid {
  constructor(cell = 16) {
    this.cell = cell;
    this.map = new Map();
    this.list = [];
  }
  // Oriented box on the ground: centre, half sizes, yaw.
  add(cx, cz, hx, hz, yaw = 0, kind = 'object') {
    const o = { cx, cz, hx, hz, yaw, kind, ux: Math.cos(yaw), uz: -Math.sin(yaw), vx: Math.sin(yaw), vz: Math.cos(yaw) };
    this.list.push(o);
    const r = Math.hypot(hx, hz);
    const c = this.cell;
    for (let i = Math.floor((cx - r) / c); i <= Math.floor((cx + r) / c); i++)
      for (let j = Math.floor((cz - r) / c); j <= Math.floor((cz + r) / c); j++) {
        const k = i + ',' + j;
        if (!this.map.has(k)) this.map.set(k, []);
        this.map.get(k).push(o);
      }
    return o;
  }
  query(x, z, r) {
    const out = new Set();
    const c = this.cell;
    for (let i = Math.floor((x - r) / c); i <= Math.floor((x + r) / c); i++)
      for (let j = Math.floor((z - r) / c); j <= Math.floor((z + r) / c); j++) {
        const a = this.map.get(i + ',' + j);
        if (a) a.forEach((o) => out.add(o));
      }
    return out;
  }
}

function roundedRectShape(x0, z0, x1, z1, r) {
  // Shape lives in X/Y; we use y = -z so after rotating it lies flat on the ground.
  const s = new THREE.Shape();
  const a = x0, b = x1, c = -z1, d = -z0; // c < d
  s.moveTo(a + r, c);
  s.lineTo(b - r, c);
  if (r) s.absarc(b - r, c + r, r, -Math.PI / 2, 0, false);
  s.lineTo(b, d - r);
  if (r) s.absarc(b - r, d - r, r, 0, Math.PI / 2, false);
  s.lineTo(a + r, d);
  if (r) s.absarc(a + r, d - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(a, c + r);
  if (r) s.absarc(a + r, c + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

export function buildCity(scene) {
  const rng = TX.makeRng(1987);
  const R = (a, b) => a + (b - a) * rng();
  const pick = (arr) => arr[(rng() * arr.length) | 0];

  const NS = NS_STREETS.map((s) => prepStreet(s, 'z'));
  const EW = EW_STREETS.map((s) => prepStreet(s, 'x'));
  // Each street spans between the outer edges of the first and last cross street.
  for (const S of NS) { S.cross = EW; S.from = EW[0].c - EW[0].h; S.to = EW.at(-1).c + EW.at(-1).h; }
  for (const S of EW) { S.cross = NS; S.from = NS[0].c - NS[0].h; S.to = NS.at(-1).c + NS.at(-1).h; }

  const city = new THREE.Group();
  city.name = 'city';
  scene.add(city);
  const obstacles = new ObstacleGrid();
  const blocks = [];

  // ----- materials -----
  const asphaltTex = TX.asphaltTexture();
  asphaltTex.repeat.set((CITY_EDGE * 2) / 8, (CITY_EDGE * 2) / 8);
  const concreteTex = TX.concreteTexture();
  concreteTex.repeat.set(1 / 1.5, 1 / 1.5);
  const facadeTex = TX.facadeTexture();

  const M = {
    asphalt: new THREE.MeshStandardMaterial({ map: asphaltTex, roughness: 0.95 }),
    ground: new THREE.MeshStandardMaterial({ color: 0x5d6150, roughness: 1 }),
    sidewalk: new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.9 }),
    building: new THREE.MeshStandardMaterial({ map: facadeTex, vertexColors: true, roughness: 0.85 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe9e7df, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xe6b422, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    pole: new THREE.MeshStandardMaterial({ color: 0x5b5f63, roughness: 0.6, metalness: 0.4 }),
    signalBody: new THREE.MeshStandardMaterial({ color: 0x2a2a20, roughness: 0.7 }),
    carBody: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.3 }),
    carGlass: new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.15, metalness: 0.5 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }),
    trunk: new THREE.MeshStandardMaterial({ color: 0x4a3828, roughness: 1 }),
    leaves: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }),
    hydrant: new THREE.MeshStandardMaterial({ color: 0xd9b310, roughness: 0.6 }),
    lampHead: new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.5, metalness: 0.5 }),
    stop: new THREE.MeshStandardMaterial({ map: TX.stopSignTexture(), alphaTest: 0.5, roughness: 0.6 }),
    signBack: new THREE.MeshStandardMaterial({ color: 0x8a8d90, alphaMap: TX.octagonMaskTexture(), alphaTest: 0.5, roughness: 0.6 }),
    busStop: new THREE.MeshStandardMaterial({ map: TX.signTexture(['BUS', 'STOP'], '#1d4f91', '#ffffff', 64, 96), roughness: 0.6 }),
    oneWayR: new THREE.MeshStandardMaterial({ map: TX.oneWayTexture(true), roughness: 0.6 }),
    oneWayL: new THREE.MeshStandardMaterial({ map: TX.oneWayTexture(false), roughness: 0.6 }),
    plainBack: new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.6 }),
  };

  // ----- ground and road surface -----
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), M.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.25; // well below the road so the two never flicker
  ground.receiveShadow = true;
  city.add(ground);

  const road = new THREE.Mesh(new THREE.PlaneGeometry(CITY_EDGE * 2, CITY_EDGE * 2), M.asphalt);
  road.rotation.x = -Math.PI / 2;
  road.receiveShadow = true;
  city.add(road);

  // ----- blocks (raised sidewalks + buildings) -----
  const intervals = (streets) => {
    const out = [];
    let prev = -CITY_EDGE, prevS = null;
    for (const S of streets) {
      out.push({ a: prev, b: S.c - S.h, lo: prevS, hi: S });
      prev = S.c + S.h;
      prevS = S;
    }
    out.push({ a: prev, b: CITY_EDGE, lo: prevS, hi: null });
    return out;
  };
  const xi = intervals(NS);
  const zi = intervals(EW);

  // Regular blocks between streets.
  for (let i = 1; i < xi.length - 1; i++)
    for (let j = 1; j < zi.length - 1; j++)
      blocks.push({ x0: xi[i].a, x1: xi[i].b, z0: zi[j].a, z1: zi[j].b, r: CORNER_RADIUS, w: xi[i].lo, e: xi[i].hi, n: zi[j].lo, s: zi[j].hi });
  // Four big "filler" blocks around the edge so the city doesn't just end.
  const X0 = xi[0].b, X1 = xi.at(-1).a, Z0 = zi[0].b, Z1 = zi.at(-1).a;
  blocks.push({ x0: -CITY_EDGE, x1: X0, z0: -CITY_EDGE, z1: CITY_EDGE, r: 0, e: NS[0], filler: true });
  blocks.push({ x0: X1, x1: CITY_EDGE, z0: -CITY_EDGE, z1: CITY_EDGE, r: 0, w: NS.at(-1), filler: true });
  blocks.push({ x0: X0, x1: X1, z0: -CITY_EDGE, z1: Z0, r: 0, s: EW[0], filler: true });
  blocks.push({ x0: X0, x1: X1, z0: Z1, z1: CITY_EDGE, r: 0, n: EW.at(-1), filler: true });

  const sidewalkGeos = [];
  const buildingGeos = [];
  const CURB_H = 0.15;
  const brick = [0x8b4a3a, 0x7a3b2c, 0x9c5b44, 0x6e4a3a, 0xa0644c, 0x844232, 0x9b6a52];
  const painted = [0xc9bfa8, 0x8f9aa0, 0xd8d0c0, 0x6f7f6a, 0xc8a874, 0xb8b0a0, 0x7d8890];

  function addBuilding(cx, cz, w, d, h, yaw, color) {
    // w = facade width (along local X), d = depth (local Z), facade faces local -Z.
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const BAY = 3.2, FLOOR = 3.4;
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        if (f === 2 || f === 3) { uv.setXY(i, 0.02, 0.02); continue; } // roof/bottom: plain wall texel
        const along = f < 2 ? d : w;
        uv.setXY(i, uv.getX(i) * (along / BAY), uv.getY(i) * (h / FLOOR));
      }
    }
    const col = new THREE.Color(color);
    const roof = new THREE.Color(0x4b4b4b);
    const colors = [];
    for (let i = 0; i < 24; i++) {
      const c = i >= 8 && i < 16 ? roof : col;
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.translate(0, h / 2 + CURB_H, 0);
    g.rotateY(yaw);
    g.translate(cx, 0, cz);
    buildingGeos.push(g);
  }

  for (const B of blocks) {
    const swN = B.n ? B.n.sidewalk : 3, swS = B.s ? B.s.sidewalk : 3;
    const swW = B.w ? B.w.sidewalk : 3, swE = B.e ? B.e.sidewalk : 3;
    // Raised concrete block (sidewalk surface + curb face).
    const geo = new THREE.ExtrudeGeometry(roundedRectShape(B.x0, B.z0, B.x1, B.z1, B.r), { depth: CURB_H, bevelEnabled: false, curveSegments: 8 });
    geo.rotateX(-Math.PI / 2);
    sidewalkGeos.push(geo);
    // Inner area behind the sidewalk is solid (buildings).
    B.inner = { x0: B.x0 + swW, x1: B.x1 - swE, z0: B.z0 + swN, z1: B.z1 - swS };
    const I = B.inner;
    obstacles.add((I.x0 + I.x1) / 2, (I.z0 + I.z1) / 2, (I.x1 - I.x0) / 2, (I.z1 - I.z0) / 2, 0, 'building');

    // Buildings around the perimeter, facades on the sidewalk line.
    const D = 14;
    const onAvenue = (S) => S && S.type === 'avenue';
    const runSide = (len0, len1, place, S) => {
      let p = len0;
      while (p < len1 - 3) {
        let w = R(5.5, 12);
        if (len1 - p - w < 4) w = len1 - p;
        const floors = onAvenue(S) ? 3 + ((rng() * 3) | 0) : 2 + ((rng() * 3) | 0);
        const h = floors * 3.4 + 0.7;
        const color = rng() < 0.7 ? pick(brick) : pick(painted);
        const setback = rng() < 0.25 ? R(0.05, 0.4) : 0;
        place(p + w / 2, w, h, color, setback);
        p += w;
      }
    };
    // North side (facade faces -Z, which is yaw 0 with facade on local -Z).
    runSide(I.x0, I.x1, (m, w, h, c, sb) => addBuilding(m, I.z0 + sb + D / 2, w, D, h, 0, c), B.n);
    runSide(I.x0, I.x1, (m, w, h, c, sb) => addBuilding(m, I.z1 - sb - D / 2, w, D, h, Math.PI, c), B.s);
    runSide(I.z0 + D, I.z1 - D, (m, w, h, c, sb) => addBuilding(I.x0 + sb + D / 2, m, w, D, h, Math.PI / 2, c), B.w);
    runSide(I.z0 + D, I.z1 - D, (m, w, h, c, sb) => addBuilding(I.x1 - sb - D / 2, m, w, D, h, -Math.PI / 2, c), B.e);
  }
  const sidewalkMesh = new THREE.Mesh(mergeGeometries(sidewalkGeos), M.sidewalk);
  sidewalkMesh.receiveShadow = true;
  city.add(sidewalkMesh);
  const buildingMesh = new THREE.Mesh(mergeGeometries(buildingGeos), M.building);
  buildingMesh.castShadow = true;
  buildingMesh.receiveShadow = true;
  city.add(buildingMesh);

  // ----- road markings -----
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const whiteLines = new Batch(flat, M.white, { cast: false, receive: true });
  const yellowLines = new Batch(flat, M.yellow, { cast: false, receive: true });
  const line = (batch, S, s0, s1, t, width) => {
    if (s1 <= s0) return;
    const p = toWorld(S, (s0 + s1) / 2, t);
    const yaw = S.axis === 'x' ? 0 : Math.PI / 2;
    batch.add(p.x, 0.012, p.z, yaw, s1 - s0, 1, width);
  };
  const across = (batch, S, s, t0, t1, thick) => {
    const p = toWorld(S, s, (t0 + t1) / 2);
    const yaw = S.axis === 'x' ? Math.PI / 2 : 0;
    batch.add(p.x, 0.012, p.z, yaw, Math.abs(t1 - t0), 1, thick);
  };

  // ----- street furniture batches -----
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0);
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const poles = new Batch(cyl, M.pole);
  const lampArms = new Batch(box, M.pole);
  const lampHeads = new Batch(box, M.lampHead);
  const trunks = new Batch(cyl, M.trunk);
  const crowns = new Batch(new THREE.IcosahedronGeometry(1, 1), M.leaves, { colors: true });
  const hydrants = new Batch(cyl, M.hydrant);
  const signPlane = new THREE.PlaneGeometry(1, 1);
  const stopFront = new Batch(signPlane, M.stop);
  const stopBack = new Batch(signPlane, M.signBack);
  const busStopSigns = new Batch(signPlane, M.busStop);
  const oneWayR = new Batch(signPlane, M.oneWayR);
  const oneWayL = new Batch(signPlane, M.oneWayL);
  const plainBacks = new Batch(signPlane, M.plainBack);
  const signalHousings = new Batch(new THREE.BoxGeometry(0.36, 1.0, 0.25), M.signalBody);
  const lampGeo = new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12).rotateX(Math.PI / 2);

  // Six lamp materials: red/yellow/green for the avenue and for the cross streets.
  const lampMats = {};
  const LAMP_COLORS = { r: 0xff2a1a, y: 0xffb000, g: 0x22ff88 };
  for (const grp of ['ew', 'ns'])
    for (const k of ['r', 'y', 'g']) lampMats[grp + k] = new THREE.MeshBasicMaterial({ color: 0x222222 });
  const lampBatches = {};
  for (const key in lampMats) lampBatches[key] = new Batch(lampGeo, lampMats[key], { cast: false });

  const pole = (x, z, height, radius = 0.06, collide = true) => {
    poles.add(x, 0, z, 0, radius, height, radius);
    if (collide) obstacles.add(x, z, Math.max(radius, 0.12), Math.max(radius, 0.12), 0, 'pole');
  };

  // A sign plate facing traffic that drives with heading yaw `yaw`.
  const signFacing = (frontBatch, backBatch, x, y, z, yaw, w, h) => {
    const fx = Math.sin(yaw) * 0.03, fz = Math.cos(yaw) * 0.03; // nudge toward traffic
    frontBatch.add(x + fx, y, z + fz, yaw, w, h, 1);
    backBatch.add(x - fx * 0.3, y, z - fz * 0.3, yaw + Math.PI, w, h, 1);
  };

  const signalized = (A, B) => A.type === 'avenue' || B.type === 'avenue';

  // Markings, crosswalks, stop bars, signs and signals for every street.
  for (const S of [...EW, ...NS]) {
    const C = S.cross;
    const travel = S.h - S.parking; // half width of the travel lanes
    for (let k = 0; k < C.length - 1; k++) {
      const a = C[k].c + C[k].h; // start of segment (curb line of cross street)
      const b = C[k + 1].c - C[k + 1].h;
      // Crosswalks (continental / "ladder" style) at both ends.
      for (const [c0, c1] of [[a + 0.6, a + 3.6], [b - 3.6, b - 0.6]])
        for (let t = -S.h + 0.6; t <= S.h - 0.6; t += 1.2) line(whiteLines, S, c0, c1, t, 0.55);
      const m0 = a + 4.6, m1 = b - 4.6;
      // Parking lane edge lines.
      line(whiteLines, S, m0, m1, travel, 0.1);
      line(whiteLines, S, m0, m1, -travel, 0.1);
      if (S.twoWay) {
        // Double yellow center line.
        line(yellowLines, S, m0, m1, 0.1, 0.1);
        line(yellowLines, S, m0, m1, -0.1, 0.1);
        // Dashed white between lanes going the same way (10 ft line, 30 ft gap).
        for (let L = 1; L < S.lanes; L++)
          for (let s = m0 + 2; s + 3.05 < m1; s += 12.2) {
            line(whiteLines, S, s, s + 3.05, L * S.laneW, 0.1);
            line(whiteLines, S, s, s + 3.05, -L * S.laneW, 0.1);
          }
      }
      // Approaches: traffic heading -s arrives at `a`, heading +s arrives at `b`.
      for (const sign of [-1, 1]) {
        if (!S.twoWay && sign !== S.dir) continue;
        const end = sign > 0 ? b : a;
        const crossIdx = sign > 0 ? k + 1 : k;
        const X = C[crossIdx];
        const tSide = S.twoWay ? sign * S.rs : 0; // which half of the road these lanes use
        // Stop bar just before the crosswalk.
        const sBar = end - sign * 4.2;
        if (S.twoWay) across(whiteLines, S, sBar, 0, tSide * travel, 0.45);
        else across(whiteLines, S, sBar, -travel, travel, 0.45);
        const yaw = headingYaw(S, sign);
        const rightT = sign * S.rs; // lateral side on the driver's right
        if (signalized(S, X)) {
          // Far-side signal pole on the right, with a mast arm over the lanes.
          const sPole = end + sign * (2 * X.h + CORNER_RADIUS + 0.8);
          const tPole = rightT * (S.h + 0.7);
          const p = toWorld(S, sPole, tPole);
          pole(p.x, p.z, 6.2, 0.13);
          // Mast arm toward the road centre.
          const armLen = S.h + 0.7 - 0.6;
          const pm = toWorld(S, sPole, rightT * (S.h + 0.7 - armLen / 2));
          lampArms.add(pm.x, 5.9, pm.z, 0, S.axis === 'x' ? 0.12 : armLen, 0.12, S.axis === 'x' ? armLen : 0.12);
          const grp = S.axis === 'x' ? 'ew' : 'ns';
          const lanes = S.twoWay ? S.lanes : 1;
          for (let L = 0; L < lanes; L++) {
            const tl = S.twoWay ? rightT * S.laneW * (L + 0.5) : 0;
            const ph = toWorld(S, sPole, tl);
            signalHousings.add(ph.x, 5.3, ph.z, yaw);
            ['r', 'y', 'g'].forEach((col, n) => {
              const fx = Math.sin(yaw) * 0.14, fz = Math.cos(yaw) * 0.14;
              lampBatches[grp + col].add(ph.x + fx, 5.62 - n * 0.32, ph.z + fz, yaw);
            });
          }
          // Second head on the pole itself, at eye level for the near lane.
          const pp = toWorld(S, sPole, tPole - rightT * 0.3);
          signalHousings.add(pp.x, 3.2, pp.z, yaw);
          ['r', 'y', 'g'].forEach((col, n) => {
            const fx = Math.sin(yaw) * 0.14, fz = Math.cos(yaw) * 0.14;
            lampBatches[grp + col].add(pp.x + fx, 3.52 - n * 0.32, pp.z + fz, yaw);
          });
        } else {
          // Stop sign on the near-right corner.
          const sSign = end - sign * (CORNER_RADIUS + 0.8);
          const p = toWorld(S, sSign, rightT * (S.h + 0.6));
          pole(p.x, p.z, 2.4, 0.04);
          signFacing(stopFront, stopBack, p.x, 2.45, p.z, yaw, 0.76, 0.76);
        }
      }
      // ONE WAY signs on the cross street corners, seen by traffic on the cross street.
      if (!S.twoWay) {
        for (const crossIdx of [k, k + 1]) {
          const X = C[crossIdx];
          for (const xsign of [-1, 1]) {
            // Traffic on X heading xsign approaches S at s=S.c. Put the sign on the far corner.
            const sOnX = S.c + xsign * (S.h + CORNER_RADIUS + 0.8);
            const t = -xsign * X.rs * (X.h + 0.6); // far-left corner (where you look when turning)
            const p = toWorld(X, sOnX, t);
            pole(p.x, p.z, 2.6, 0.04);
            const yaw = headingYaw(X, xsign);
            // Plate's local +X axis in world:
            const ux = Math.cos(yaw), uz = -Math.sin(yaw);
            const arrow = S.axis === 'z' ? { x: 0, z: S.dir } : { x: S.dir, z: 0 };
            const right = ux * arrow.x + uz * arrow.z > 0;
            signFacing(right ? oneWayR : oneWayL, plainBacks, p.x, 2.9, p.z, yaw, 0.9, 0.23);
          }
        }
      }
    }
  }

  // ----- along each block side: parking, lights, trees, hydrants, bus stops -----
  const CAR_TYPES = [
    { L: 4.7, W: 1.84, H: 0.78, cabH: 0.6, cabL: 0.5, weight: 4 }, // sedan
    { L: 4.8, W: 1.95, H: 1.0, cabH: 0.72, cabL: 0.62, weight: 3 }, // SUV
    { L: 4.2, W: 1.78, H: 0.82, cabH: 0.66, cabL: 0.55, weight: 2 }, // hatchback
    { L: 5.3, W: 2.0, H: 1.2, cabH: 0.85, cabL: 0.78, weight: 1 }, // van
  ];
  const CAR_COLORS = [0xf2f2f0, 0xb9bcc0, 0x1c1d20, 0x6b6e73, 0x1f3555, 0x8e1c1c, 0x283a2a, 0xc9bb9c, 0x4c6a8e, 0x5a1e2a, 0xdcdcd8];
  const carBodies = CAR_TYPES.map((t) => {
    const body = new THREE.BoxGeometry(t.W, t.H, t.L).translate(0, 0.22 + t.H / 2, 0);
    const roof = new THREE.BoxGeometry(t.W * 0.86, 0.06, t.L * t.cabL).translate(0, 0.22 + t.H + t.cabH, t.L * 0.06);
    return new Batch(mergeGeometries([body, roof]), M.carBody, { colors: true });
  });
  const carGlass = CAR_TYPES.map((t) => new Batch(new THREE.BoxGeometry(t.W * 0.84, t.cabH, t.L * t.cabL * 0.96).translate(0, 0.22 + t.H + t.cabH / 2, t.L * 0.06), M.carGlass));
  const wheels = new Batch(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 14).rotateZ(Math.PI / 2), M.tire);
  const weighted = CAR_TYPES.flatMap((t, i) => Array(t.weight).fill(i));

  const busStops = [];
  let carCount = 0;

  function sideOf(B, which) {
    // Returns info about a block side that faces street S.
    const S = B[which];
    if (!S) return null;
    const I = B;
    switch (which) {
      case 'n': return { S, s0: I.x0, s1: I.x1, t: I.z0 - S.c }; // curb line t (lateral offset on S)
      case 's': return { S, s0: I.x0, s1: I.x1, t: I.z1 - S.c };
      case 'w': return { S, s0: I.z0, s1: I.z1, t: I.x0 - S.c };
      case 'e': return { S, s0: I.z0, s1: I.z1, t: I.x1 - S.c };
    }
  }

  // Remove [a,b] ranges from a list of [lo,hi] ranges.
  const subtract = (ranges, a, b) => ranges.flatMap(([lo, hi]) => {
    if (b <= lo || a >= hi) return [[lo, hi]];
    const out = [];
    if (a > lo) out.push([lo, a]);
    if (b < hi) out.push([b, hi]);
    return out;
  });

  const stopCounter = { '1': 0, '-1': 0 };
  for (const B of blocks) {
    for (const which of ['n', 's', 'w', 'e']) {
      const info = sideOf(B, which);
      if (!info) continue;
      const { S } = info;
      const sigma = Math.sign(info.t); // which side of the street this curb is on
      const lo = Math.max(info.s0, S.from), hi = Math.min(info.s1, S.to);
      let parkRanges = [[lo, hi]];
      let furnRanges = [[lo, hi]];
      for (const X of S.cross) {
        parkRanges = subtract(parkRanges, X.c - X.h - NO_PARK_NEAR_CROSS, X.c + X.h + NO_PARK_NEAR_CROSS);
        furnRanges = subtract(furnRanges, X.c - X.h - CORNER_RADIUS - 1.5, X.c + X.h + CORNER_RADIUS + 1.5);
      }
      // Which way do cars on this curb face? (the direction of traffic next to them)
      const faceSign = S.twoWay ? (sigma * S.rs > 0 ? 1 : -1) : S.dir;

      // Bus stop on the avenue: far side of every other intersection, 30 m long.
      if (S.type === 'avenue' && parkRanges.length && (stopCounter[faceSign]++ % 2 === 0)) {
        const [r0, r1] = faceSign > 0 ? parkRanges[0] : parkRanges.at(-1);
        const zoneA = faceSign > 0 ? r0 - 3 : r1 - 30;
        const zoneB = zoneA + 33;
        parkRanges = subtract(parkRanges, zoneA, zoneB);
        const signS = faceSign > 0 ? zoneB - 7 : zoneA + 7; // sign by the front door
        const p = toWorld(S, signS, sigma * (S.h + 0.5));
        pole(p.x, p.z, 2.9, 0.04);
        const yaw = headingYaw(S, faceSign);
        signFacing(busStopSigns, plainBacks, p.x, 2.55, p.z, yaw, 0.45, 0.68);
        const curb = toWorld(S, (zoneA + zoneB) / 2, sigma * S.h);
        busStops.push({ x: p.x, z: p.z, curbX: curb.x, curbZ: curb.z, yaw, street: S.name, S, sigma, faceSign, zoneA, zoneB });
      }

      // Fire hydrant: no parking 15 ft either side.
      if (furnRanges.length && rng() < 0.8) {
        const [f0, f1] = pick(furnRanges);
        if (f1 - f0 > 12) {
          const sH = R(f0 + 4, f1 - 4);
          const p = toWorld(S, sH, sigma * (S.h + 0.45));
          hydrants.add(p.x, CURB_H, p.z, 0, 0.14, 0.75, 0.14);
          obstacles.add(p.x, p.z, 0.18, 0.18, 0, 'hydrant');
          parkRanges = subtract(parkRanges, sH - 4.6, sH + 4.6);
        }
      }

      // Parked cars.
      const tCar = sigma * (S.h - S.parking / 2 - 0.05);
      for (const [p0, p1] of parkRanges) {
        let s = p0 + R(0, 1.5);
        while (true) {
          const ti = pick(weighted);
          const T = CAR_TYPES[ti];
          if (s + T.L > p1) break;
          if (rng() < 0.12) { s += R(5, 7); continue; } // empty space
          const sc = s + T.L / 2;
          const t = tCar + R(-0.12, 0.12) * -sigma; // some park a bit away from the curb
          const p = toWorld(S, sc, t);
          const yaw = headingYaw(S, faceSign) + R(-0.025, 0.025);
          carBodies[ti].add(p.x, 0, p.z, yaw, 1, 1, 1, pick(CAR_COLORS));
          carGlass[ti].add(p.x, 0, p.z, yaw);
          const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
          for (const [lx, lz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
            const ox = lx * (T.W / 2 - 0.08), oz = lz * (T.L / 2 - 0.85);
            wheels.add(p.x + rx * ox - fx * oz, 0.33, p.z + rz * ox - fz * oz, yaw);
          }
          obstacles.add(p.x, p.z, T.W / 2, T.L / 2, yaw, 'car');
          carCount++;
          s += T.L + R(0.7, 2.2);
        }
      }

      // Street lights every ~30 m and street trees between them.
      const tLight = sigma * (S.h + 0.55);
      for (const [f0, f1] of furnRanges) {
        for (let s = f0 + 4; s < f1 - 2; s += 30) {
          const p = toWorld(S, s, tLight);
          pole(p.x, p.z, 7.6, 0.09);
          const armOut = toWorld(S, s, tLight - sigma * 0.9);
          const armYaw = 0; // arms are sized along X or Z directly
          lampArms.add(armOut.x, 7.45, armOut.z, armYaw, S.axis === 'x' ? 0.08 : 1.8, 0.08, S.axis === 'x' ? 1.8 : 0.08);
          const head = toWorld(S, s, tLight - sigma * 1.8);
          lampHeads.add(head.x, 7.3, head.z, armYaw, S.axis === 'x' ? 0.35 : 0.7, 0.18, S.axis === 'x' ? 0.7 : 0.35);
          // tree halfway to the next light
          if (S.type !== 'avenue' && rng() < 0.55 && s + 15 < f1 - 3) {
            const pt = toWorld(S, s + 15, sigma * (S.h + 0.9));
            const sc = R(0.8, 1.2);
            trunks.add(pt.x, 0, pt.z, 0, 0.14, 3.2 * sc, 0.14);
            crowns.add(pt.x, 4.3 * sc, pt.z, rng() * 6, 2.0 * sc, 1.7 * sc, 2.0 * sc, new THREE.Color().setHSL(R(0.22, 0.3), R(0.35, 0.5), R(0.22, 0.32)));
            obstacles.add(pt.x, pt.z, 0.2, 0.2, 0, 'tree');
          }
        }
      }
    }
  }

  for (const b of [whiteLines, yellowLines, poles, lampArms, lampHeads, trunks, crowns, hydrants, stopFront, stopBack, busStopSigns, oneWayR, oneWayL, plainBacks, signalHousings, wheels, ...carBodies, ...carGlass, ...Object.values(lampBatches)]) {
    if (b.mats.length) city.add(b.build());
  }

  // ----- traffic signal timing (all signals share one cycle) -----
  const CYCLE = [
    { ew: 'g', ns: 'r', t: 24 },
    { ew: 'y', ns: 'r', t: 4 },
    { ew: 'r', ns: 'r', t: 2 },
    { ew: 'r', ns: 'g', t: 16 },
    { ew: 'r', ns: 'y', t: 4 },
    { ew: 'r', ns: 'r', t: 2 },
  ];
  const cycleLen = CYCLE.reduce((a, p) => a + p.t, 0);
  let lastKey = '';
  function updateSignals(time) {
    let t = time % cycleLen;
    let phase = CYCLE[0];
    for (const p of CYCLE) { if (t < p.t) { phase = p; break; } t -= p.t; }
    const key = phase.ew + phase.ns;
    if (key === lastKey) return phase;
    lastKey = key;
    for (const grp of ['ew', 'ns'])
      for (const k of ['r', 'y', 'g'])
        lampMats[grp + k].color.setHex(phase[grp] === k ? LAMP_COLORS[k] : 0x1d1d1d);
    return phase;
  }
  updateSignals(0);

  // Is a ground point on a raised sidewalk/block? (used for curb strikes)
  function isOnCurb(x, z) {
    for (const B of blocks) {
      if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) continue;
      const r = B.r;
      if (!r) return true;
      const cx = Math.min(Math.max(x, B.x0 + r), B.x1 - r);
      const cz = Math.min(Math.max(z, B.z0 + r), B.z1 - r);
      return (x - cx) ** 2 + (z - cz) ** 2 <= r * r;
    }
    return false;
  }

  // Start position: at the first eastbound bus stop on the avenue, pulled up to the curb.
  const startStop = busStops.find((b) => b.faceSign > 0) || busStops[0];
  const S = startStop.S;
  const frontS = startStop.zoneB - 8; // front bumper just past the sign
  const rearAxleS = frontS - startStop.faceSign * 9.29;
  const tBus = startStop.sigma * (S.h - 0.35 - 1.3);
  const spawnP = toWorld(S, rearAxleS, tBus);
  const spawn = { x: spawnP.x, z: spawnP.z, yaw: headingYaw(S, startStop.faceSign) };

  console.info(`[city] ${blocks.length} blocks, ${carCount} parked cars, ${busStops.length} bus stops, ${obstacles.list.length} obstacles`);
  return { group: city, obstacles, blocks, busStops, spawn, updateSignals, isOnCurb, streets: { NS, EW } };
}
