// Procedural textures drawn on <canvas>. No image files are needed.
import * as THREE from 'three';

// Small seeded random number generator, so the city looks the same every time.
export function makeRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(w, h, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function speckle(g, w, h, count, colors, rng, maxSize = 2) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = colors[(rng() * colors.length) | 0];
    const s = 1 + rng() * maxSize;
    g.fillRect(rng() * w, rng() * h, s, s);
  }
}

// Worn asphalt with a few cracks and patches. One tile covers 8 m.
export function asphaltTexture() {
  const rng = makeRng(11);
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#3b3c3e';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 9000, ['#333436', '#434446', '#2e2f31', '#4a4a4b'], rng);
    // patches
    for (let i = 0; i < 3; i++) {
      g.fillStyle = 'rgba(25,25,27,0.35)';
      g.fillRect(rng() * w, rng() * h, 40 + rng() * 120, 30 + rng() * 90);
    }
    // cracks
    g.strokeStyle = 'rgba(20,20,20,0.55)';
    g.lineWidth = 1.2;
    for (let i = 0; i < 6; i++) {
      let x = rng() * w, y = rng() * h;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 8; k++) {
        x += (rng() - 0.5) * 40;
        y += (rng() - 0.5) * 40;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  });
}

// Concrete sidewalk slabs. One tile = one 1.5 m slab.
export function concreteTexture() {
  const rng = makeRng(23);
  return canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#b8b4ab';
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 3000, ['#aca89f', '#c2beb5', '#a39f97'], rng);
    g.fillStyle = 'rgba(60,58,55,0.55)';
    g.fillRect(0, 0, w, 3);
    g.fillRect(0, 0, 3, h);
  });
}

// One "bay" of a building facade: one window on one floor.
// The wall is near-white so each building's vertex color tints it (brick, paint...).
export function facadeTexture() {
  const rng = makeRng(5);
  return canvasTexture(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, w, h);
    // faint brick courses
    g.fillStyle = 'rgba(0,0,0,0.07)';
    for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1);
    speckle(g, w, h, 500, ['rgba(0,0,0,0.06)', 'rgba(255,255,255,0.1)'], rng);
    // window (canvas y grows down; texture v=0 is the bottom)
    const x0 = 34, x1 = 94, top = 26, bottom = 92;
    g.fillStyle = '#d8d4cc'; // stone lintel and sill
    g.fillRect(x0 - 5, top - 7, x1 - x0 + 10, 7);
    g.fillRect(x0 - 4, bottom, x1 - x0 + 8, 6);
    g.fillStyle = '#26303a';
    g.fillRect(x0, top, x1 - x0, bottom - top);
    const grd = g.createLinearGradient(x0, top, x1, bottom);
    grd.addColorStop(0, 'rgba(160,190,215,0.55)');
    grd.addColorStop(1, 'rgba(40,50,60,0.1)');
    g.fillStyle = grd;
    g.fillRect(x0, top, x1 - x0, bottom - top);
    g.fillStyle = '#e8e4dc'; // window frame mullions
    g.fillRect(x0 + (x1 - x0) / 2 - 1.5, top, 3, bottom - top);
    g.fillRect(x0, top + (bottom - top) * 0.45, x1 - x0, 3);
  });
}

// Speedometer face, 0-70 mph like a US transit bus.
export function speedoTexture() {
  return canvasTexture(256, 256, (g, w, h) => {
    const cx = w / 2, cy = h / 2;
    g.fillStyle = '#0b0c0e';
    g.fillRect(0, 0, w, h);
    g.beginPath();
    g.arc(cx, cy, 120, 0, Math.PI * 2);
    g.fillStyle = '#15171a';
    g.fill();
    g.strokeStyle = '#555';
    g.lineWidth = 4;
    g.stroke();
    g.fillStyle = '#f2f2f2';
    g.strokeStyle = '#f2f2f2';
    g.font = 'bold 20px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let mph = 0; mph <= 70; mph += 5) {
      const a = speedoAngle(mph);
      const major = mph % 10 === 0;
      const r0 = major ? 92 : 100, r1 = 112;
      g.lineWidth = major ? 4 : 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy - Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * r1, cy - Math.sin(a) * r1);
      g.stroke();
      if (major) g.fillText(String(mph), cx + Math.cos(a) * 72, cy - Math.sin(a) * 72);
    }
    g.font = '14px sans-serif';
    g.fillStyle = '#9aa';
    g.fillText('MPH', cx, cy + 40);
  }, { repeat: false });
}

// Angle (radians, counter-clockwise from +x) of the needle for a speed in mph.
export function speedoAngle(mph) {
  const start = Math.PI * 1.25, sweep = Math.PI * 1.5;
  return start - (Math.min(Math.max(mph, 0), 70) / 70) * sweep;
}

// Amber LED destination sign.
export function destinationTexture(text) {
  return canvasTexture(512, 64, (g, w, h) => {
    g.fillStyle = '#050505';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffb21c';
    g.font = 'bold 40px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 2);
    // LED dot grid
    g.fillStyle = 'rgba(0,0,0,0.45)';
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  }, { repeat: false });
}

export function stopSignTexture() {
  return canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); // transparent outside the octagon
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      g.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60);
    }
    g.closePath();
    g.fillStyle = '#b3121b';
    g.fill();
    g.fillStyle = '#fff';
    g.font = 'bold 34px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('STOP', 64, 66);
  }, { repeat: false });
}

export function signTexture(lines, bg, fg, w = 128, h = 128) {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = fg;
    g.lineWidth = 4;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = Math.floor(h / (lines.length + 1.3));
    g.font = `bold ${size}px sans-serif`;
    lines.forEach((t, i) => g.fillText(t, w / 2, (h * (i + 1)) / (lines.length + 1)));
  }, { repeat: false });
}

// Grey back of a stop sign (same octagon outline, used as an alpha mask).
export function octagonMaskTexture() {
  return canvasTexture(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128);
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      g.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60);
    }
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
  }, { repeat: false, srgb: false });
}

// Black and white ONE WAY sign. pointRight=false draws the arrow to the left.
export function oneWayTexture(pointRight = true) {
  return canvasTexture(256, 64, (g, w, h) => {
    g.fillStyle = '#111';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.fillRect(6, 10, w - 12, h - 20);
    g.fillStyle = '#111';
    g.save();
    if (!pointRight) { g.translate(w, 0); g.scale(-1, 1); }
    g.beginPath();
    g.moveTo(20, 26); g.lineTo(190, 26); g.lineTo(190, 16); g.lineTo(240, 32);
    g.lineTo(190, 48); g.lineTo(190, 38); g.lineTo(20, 38);
    g.closePath();
    g.fill();
    g.restore();
    g.fillStyle = '#fff';
    g.font = 'bold 13px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ONE WAY', w / 2, 32.5);
  }, { repeat: false });
}
