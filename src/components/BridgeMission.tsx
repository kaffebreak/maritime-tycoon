import React, { useEffect, useRef, useState } from 'react';
import { Anchor, CloudLightning, Shield, Skull, Waves } from 'lucide-react';
import { autoResolveEncounter, useGameStore } from '../store/gameStore';
import { Encounter, EncounterResult, StormKind } from '../types/game';
import { STORM_KINDS } from '../constants/weather';

// The bridge mission: when a ship hits a storm or pirates come alongside,
// the player can take the helm in a short real-time action scene.

const W = 760;
const H = 480;
const SHIP_Y = H - 120;
const SHIP_LEN = 92;
const SHIP_BEAM = 26;

// Mission hull (0-100) lost converts to real hull condition at this rate.
const HULL_TO_CONDITION = 0.3;

const STORM_GOAL = 30; // seconds of sailing at normal speed
const PIRATE_TIME = 35; // seconds to hold them off
const PIRATE_COUNT = 8;
const HOSE_RADIUS = 115;

type Phase = 'briefing' | 'playing' | 'result';

interface Keys {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  fire: boolean;
}

interface Crest {
  y: number;
  gapX: number;
  gapW: number;
  hit: boolean;
}

interface Debris {
  x: number;
  y: number;
  r: number;
  hit: boolean;
  color: string;
}

interface Skiff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  hoseTimer: number;
  fleeing: boolean;
}

interface Splash {
  x: number;
  y: number;
  life: number;
  text?: string;
}

interface Sim {
  t: number;
  shipX: number;
  shipVx: number;
  hull: number;
  scroll: number;
  shake: number;
  // storm
  distance: number;
  throttle: number;
  crests: Crest[];
  debris: Debris[];
  nextCrest: number;
  nextDebris: number;
  wind: number;
  flash: number;
  rain: { x: number; y: number }[];
  // pirates
  skiffs: Skiff[];
  spawned: number;
  repelled: number;
  nextSkiff: number;
  water: number;
  boarding: number;
  splashes: Splash[];
  done?: { success: boolean };
}

interface Difficulty {
  gap: number;
  wind: number;
  crestEvery: number;
}

const STORM_DIFFICULTY: Record<StormKind, Difficulty> = {
  typhoon: { gap: 150, wind: 120, crestEvery: 1.25 },
  hurricane: { gap: 150, wind: 130, crestEvery: 1.2 },
  cyclone: { gap: 170, wind: 100, crestEvery: 1.35 },
  winter_storm: { gap: 190, wind: 80, crestEvery: 1.5 },
  fog: { gap: 240, wind: 20, crestEvery: 2 },
};

const newSim = (): Sim => ({
  t: 0,
  shipX: W / 2,
  shipVx: 0,
  hull: 100,
  scroll: 0,
  shake: 0,
  distance: 0,
  throttle: 1,
  crests: [],
  debris: [],
  nextCrest: 1.2,
  nextDebris: 3,
  wind: 0,
  flash: 0,
  rain: Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: Math.random() * H })),
  skiffs: [],
  spawned: 0,
  repelled: 0,
  nextSkiff: 1.5,
  water: 100,
  boarding: 0,
  splashes: [],
});

// --- tiny synthesized sounds -------------------------------------------------

let audio: AudioContext | null = null;
const ctx = () => {
  try {
    audio = audio ?? new AudioContext();
    return audio;
  } catch {
    return null;
  }
};

const horn = () => {
  const a = ctx();
  if (!a) return;
  [110, 138.6].forEach(freq => {
    const o = a.createOscillator();
    const g = a.createGain();
    o.type = 'sawtooth';
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, a.currentTime);
    g.gain.linearRampToValueAtTime(0.08, a.currentTime + 0.1);
    g.gain.linearRampToValueAtTime(0.08, a.currentTime + 1.1);
    g.gain.linearRampToValueAtTime(0, a.currentTime + 1.4);
    o.connect(g).connect(a.destination);
    o.start();
    o.stop(a.currentTime + 1.5);
  });
};

const crash = (volume = 0.3) => {
  const a = ctx();
  if (!a) return;
  const len = a.sampleRate * 0.5;
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
  const src = a.createBufferSource();
  const filter = a.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  const g = a.createGain();
  g.gain.value = volume;
  src.buffer = buf;
  src.connect(filter).connect(g).connect(a.destination);
  src.start();
};

// --- drawing -------------------------------------------------------------------

const drawSea = (c: CanvasRenderingContext2D, s: Sim, storm: boolean) => {
  const grad = c.createLinearGradient(0, 0, 0, H);
  if (storm) {
    grad.addColorStop(0, '#0b1a2b');
    grad.addColorStop(1, '#16324a');
  } else {
    grad.addColorStop(0, '#0c4a6e');
    grad.addColorStop(1, '#0e7490');
  }
  c.fillStyle = grad;
  c.fillRect(-20, -20, W + 40, H + 40);

  // Rolling swell lines
  c.strokeStyle = storm ? 'rgba(148,180,210,0.18)' : 'rgba(186,230,253,0.18)';
  c.lineWidth = 2;
  const spacing = 34;
  const offset = s.scroll % spacing;
  for (let y = -spacing; y < H + spacing; y += spacing) {
    c.beginPath();
    for (let x = 0; x <= W; x += 20) {
      const yy = y + offset + Math.sin(x / 60 + y / 40 + s.t * 1.5) * (storm ? 7 : 4);
      if (x === 0) c.moveTo(x, yy);
      else c.lineTo(x, yy);
    }
    c.stroke();
  }
};

const drawShip = (c: CanvasRenderingContext2D, x: number, tilt: number, hull: number) => {
  c.save();
  c.translate(x, SHIP_Y);
  c.rotate(tilt);
  // wake
  c.fillStyle = 'rgba(255,255,255,0.25)';
  c.beginPath();
  c.moveTo(-SHIP_BEAM / 2, SHIP_LEN / 2);
  c.lineTo(-SHIP_BEAM * 1.6, SHIP_LEN * 1.4);
  c.lineTo(SHIP_BEAM * 1.6, SHIP_LEN * 1.4);
  c.lineTo(SHIP_BEAM / 2, SHIP_LEN / 2);
  c.fill();
  // hull
  c.fillStyle = hull > 50 ? '#b91c1c' : hull > 25 ? '#9a3412' : '#57534e';
  c.beginPath();
  c.moveTo(0, -SHIP_LEN / 2 - 14);
  c.quadraticCurveTo(SHIP_BEAM / 2 + 2, -SHIP_LEN / 2 + 10, SHIP_BEAM / 2, -SHIP_LEN / 2 + 26);
  c.lineTo(SHIP_BEAM / 2, SHIP_LEN / 2);
  c.lineTo(-SHIP_BEAM / 2, SHIP_LEN / 2);
  c.lineTo(-SHIP_BEAM / 2, -SHIP_LEN / 2 + 26);
  c.quadraticCurveTo(-SHIP_BEAM / 2 - 2, -SHIP_LEN / 2 + 10, 0, -SHIP_LEN / 2 - 14);
  c.fill();
  // deck
  c.fillStyle = '#334155';
  c.fillRect(-SHIP_BEAM / 2 + 3, -SHIP_LEN / 2 + 18, SHIP_BEAM - 6, SHIP_LEN - 22);
  // hatches
  const colors = ['#2563eb', '#16a34a', '#eab308', '#f97316'];
  for (let i = 0; i < 4; i++) {
    c.fillStyle = colors[i];
    c.fillRect(-SHIP_BEAM / 2 + 5, -SHIP_LEN / 2 + 22 + i * 13, SHIP_BEAM - 10, 10);
  }
  // bridge
  c.fillStyle = '#f8fafc';
  c.fillRect(-SHIP_BEAM / 2 + 2, SHIP_LEN / 2 - 20, SHIP_BEAM - 4, 14);
  c.fillStyle = '#0f172a';
  c.fillRect(-SHIP_BEAM / 2 + 4, SHIP_LEN / 2 - 18, SHIP_BEAM - 8, 3);
  c.restore();
};

const drawSkiff = (c: CanvasRenderingContext2D, k: Skiff) => {
  const angle = Math.atan2(k.vy, k.vx) + Math.PI / 2;
  c.save();
  c.translate(k.x, k.y);
  c.rotate(angle);
  c.fillStyle = 'rgba(255,255,255,0.3)';
  c.beginPath();
  c.moveTo(-5, 10);
  c.lineTo(-14, 34);
  c.lineTo(14, 34);
  c.lineTo(5, 10);
  c.fill();
  c.fillStyle = k.fleeing ? '#78716c' : '#1e293b';
  c.beginPath();
  c.moveTo(0, -16);
  c.lineTo(8, 0);
  c.lineTo(7, 12);
  c.lineTo(-7, 12);
  c.lineTo(-8, 0);
  c.closePath();
  c.fill();
  c.fillStyle = '#fbbf24';
  c.beginPath();
  c.arc(0, -2, 3, 0, Math.PI * 2);
  c.arc(0, 5, 3, 0, Math.PI * 2);
  c.fill();
  c.restore();
  if (!k.fleeing) {
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i < k.hp ? '#ef4444' : 'rgba(255,255,255,0.25)';
      c.fillRect(k.x - 10 + i * 7, k.y - 26, 5, 4);
    }
  }
};

const bar = (c: CanvasRenderingContext2D, x: number, y: number, w: number, value: number, color: string, label: string) => {
  c.fillStyle = 'rgba(15,23,42,0.7)';
  c.fillRect(x - 4, y - 16, w + 8, 30);
  c.fillStyle = 'rgba(255,255,255,0.15)';
  c.fillRect(x, y, w, 8);
  c.fillStyle = color;
  c.fillRect(x, y, (w * Math.max(0, Math.min(100, value))) / 100, 8);
  c.fillStyle = '#e2e8f0';
  c.font = 'bold 11px sans-serif';
  c.fillText(label, x, y - 4);
};

// --- simulation ------------------------------------------------------------

const steer = (s: Sim, keys: Keys, dt: number, extraForce: number) => {
  const accel = 900;
  if (keys.left) s.shipVx -= accel * dt;
  if (keys.right) s.shipVx += accel * dt;
  s.shipVx += extraForce * dt;
  s.shipVx *= Math.pow(0.12, dt); // water drag
  s.shipVx = Math.max(-330, Math.min(330, s.shipVx));
  s.shipX += s.shipVx * dt;
  if (s.shipX < 40) {
    s.shipX = 40;
    s.shipVx = Math.abs(s.shipVx) * 0.3;
  }
  if (s.shipX > W - 40) {
    s.shipX = W - 40;
    s.shipVx = -Math.abs(s.shipVx) * 0.3;
  }
};

const stepStorm = (s: Sim, keys: Keys, dt: number, diff: Difficulty) => {
  if (keys.up) s.throttle = Math.min(1.6, s.throttle + dt * 0.8);
  if (keys.down) s.throttle = Math.max(0.6, s.throttle - dt * 0.8);
  const speed = 170 * s.throttle;
  s.distance += dt * s.throttle;
  s.scroll += speed * dt;

  // Gusting crosswind
  s.wind = Math.sin(s.t * 0.7) * diff.wind + Math.sin(s.t * 2.3 + 1) * diff.wind * 0.4;
  steer(s, keys, dt, s.wind * 2.2);

  s.nextCrest -= dt * s.throttle;
  if (s.nextCrest <= 0 && s.distance < STORM_GOAL - 1.5) {
    const gapW = diff.gap * (0.85 + Math.random() * 0.3);
    s.crests.push({ y: -30, gapX: 40 + Math.random() * (W - 80 - gapW), gapW, hit: false });
    s.nextCrest = diff.crestEvery * (0.8 + Math.random() * 0.4);
  }
  s.nextDebris -= dt * s.throttle;
  if (s.nextDebris <= 0 && s.distance < STORM_GOAL - 1.5) {
    s.debris.push({
      x: 40 + Math.random() * (W - 80),
      y: -20,
      r: 10 + Math.random() * 8,
      hit: false,
      color: ['#2563eb', '#dc2626', '#16a34a', '#ca8a04'][Math.floor(Math.random() * 4)],
    });
    s.nextDebris = 1.6 + Math.random() * 1.6;
  }

  const shipTop = SHIP_Y - SHIP_LEN / 2;
  const shipBottom = SHIP_Y + SHIP_LEN / 2;
  s.crests.forEach(cr => {
    cr.y += speed * dt * 1.15;
    if (!cr.hit && cr.y > shipTop && cr.y < shipBottom) {
      const inGap = s.shipX - SHIP_BEAM / 2 > cr.gapX && s.shipX + SHIP_BEAM / 2 < cr.gapX + cr.gapW;
      if (!inGap) {
        cr.hit = true;
        const dmg = 8 * s.throttle * s.throttle;
        s.hull -= dmg;
        s.shake = 14;
        s.splashes.push({ x: s.shipX, y: shipTop, life: 1, text: `-${Math.round(dmg)}` });
        crash(0.35);
      }
    }
  });
  s.crests = s.crests.filter(cr => cr.y < H + 40);

  s.debris.forEach(d => {
    d.y += speed * dt;
    if (!d.hit && Math.abs(d.x - s.shipX) < d.r + SHIP_BEAM / 2 && d.y > shipTop && d.y < shipBottom) {
      d.hit = true;
      s.hull -= 6;
      s.shake = 8;
      s.splashes.push({ x: d.x, y: d.y, life: 1, text: '-6' });
      crash(0.2);
    }
  });
  s.debris = s.debris.filter(d => d.y < H + 30 && !d.hit);

  if (Math.random() < dt * 0.25) s.flash = 1;
  s.flash = Math.max(0, s.flash - dt * 3);

  if (s.hull <= 0) s.done = { success: false };
  else if (s.distance >= STORM_GOAL) s.done = { success: true };
};

const stepPirates = (s: Sim, keys: Keys, dt: number) => {
  s.scroll += 150 * dt;
  steer(s, keys, dt, 0);

  const spraying = keys.fire && s.water > 0;
  s.water = spraying ? Math.max(0, s.water - dt * 30) : Math.min(100, s.water + dt * 22);

  s.nextSkiff -= dt;
  if (s.nextSkiff <= 0 && s.spawned < PIRATE_COUNT) {
    const side = Math.random();
    const fromTop = side < 0.5;
    s.skiffs.push({
      x: fromTop ? 40 + Math.random() * (W - 80) : side < 0.75 ? -20 : W + 20,
      y: fromTop ? -20 : 60 + Math.random() * 200,
      vx: 0,
      vy: fromTop ? 120 : 0,
      hp: 3,
      hoseTimer: 0,
      fleeing: false,
    });
    s.spawned++;
    s.nextSkiff = 2.6 + Math.random() * 1.8 - s.spawned * 0.12;
  }

  let touching = 0;
  s.skiffs.forEach(k => {
    const dx = s.shipX - k.x;
    const dy = SHIP_Y - k.y;
    const dist = Math.hypot(dx, dy);
    if (k.fleeing) {
      k.vx += (k.x < s.shipX ? -1 : 1) * 300 * dt;
      k.vy += 200 * dt;
    } else {
      // Chase with limited turning: aim for the ship's side.
      const tx = s.shipX + (k.x < s.shipX ? -SHIP_BEAM : SHIP_BEAM);
      const ty = SHIP_Y - 10;
      const ax = tx - k.x;
      const ay = ty - k.y;
      const len = Math.hypot(ax, ay) || 1;
      const accel = 260;
      k.vx += (ax / len) * accel * dt;
      k.vy += (ay / len) * accel * dt;
      const sp = Math.hypot(k.vx, k.vy);
      const max = 230;
      if (sp > max) {
        k.vx = (k.vx / sp) * max;
        k.vy = (k.vy / sp) * max;
      }
      if (spraying && dist < HOSE_RADIUS) {
        // Hoses push the skiff away and swamp it.
        k.vx -= (dx / (dist || 1)) * 900 * dt;
        k.vy -= (dy / (dist || 1)) * 900 * dt;
        k.hoseTimer += dt;
        if (k.hoseTimer > 0.35) {
          k.hoseTimer = 0;
          k.hp--;
          s.splashes.push({ x: k.x, y: k.y, life: 0.6 });
          if (k.hp <= 0) {
            k.fleeing = true;
            s.repelled++;
            s.splashes.push({ x: k.x, y: k.y - 10, life: 1.2, text: '撃退！' });
          }
        }
      }
      if (Math.abs(dx) < SHIP_BEAM / 2 + 16 && Math.abs(dy) < SHIP_LEN / 2) touching++;
    }
    k.x += k.vx * dt;
    k.y += k.vy * dt;
  });
  s.skiffs = s.skiffs.filter(k => !(k.fleeing && (k.x < -60 || k.x > W + 60 || k.y > H + 60)));

  if (touching > 0) {
    s.boarding += touching * 22 * dt;
    s.hull -= touching * 4 * dt;
    s.shake = Math.max(s.shake, 3);
  } else {
    s.boarding = Math.max(0, s.boarding - 6 * dt);
  }

  const allGone = s.spawned >= PIRATE_COUNT && s.skiffs.every(k => k.fleeing);
  if (s.boarding >= 100) s.done = { success: false };
  else if (s.t >= PIRATE_TIME || allGone) s.done = { success: true };
};

const render = (c: CanvasRenderingContext2D, s: Sim, encounter: Encounter, keys: Keys) => {
  const storm = encounter.kind === 'storm';
  c.save();
  if (s.shake > 0) c.translate((Math.random() - 0.5) * s.shake, (Math.random() - 0.5) * s.shake);
  drawSea(c, s, storm);

  if (storm) {
    s.crests.forEach(cr => {
      c.fillStyle = 'rgba(226,232,240,0.85)';
      const wobble = (x: number) => Math.sin(x / 25 + s.t * 4) * 4;
      [[0, cr.gapX], [cr.gapX + cr.gapW, W]].forEach(([a, b]) => {
        c.beginPath();
        c.moveTo(a, cr.y + 10);
        for (let x = a; x <= b; x += 10) c.lineTo(x, cr.y + wobble(x));
        c.lineTo(b, cr.y + 14);
        c.closePath();
        c.fill();
        c.fillStyle = 'rgba(56,189,248,0.35)';
        c.fillRect(a, cr.y + 10, b - a, 16);
        c.fillStyle = 'rgba(226,232,240,0.85)';
      });
    });
    s.debris.forEach(d => {
      c.fillStyle = d.color;
      c.save();
      c.translate(d.x, d.y);
      c.rotate(s.t + d.x);
      c.fillRect(-d.r, -d.r / 2, d.r * 2, d.r);
      c.restore();
    });
  } else if (keys.fire && s.water > 0) {
    c.strokeStyle = 'rgba(186,230,253,0.6)';
    c.lineWidth = 3;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + s.t * 3;
      const r1 = 30 + ((s.t * 300 + i * 20) % (HOSE_RADIUS - 30));
      c.beginPath();
      c.moveTo(s.shipX + Math.cos(a) * 20, SHIP_Y + Math.sin(a) * 30);
      c.lineTo(s.shipX + Math.cos(a) * r1, SHIP_Y + Math.sin(a) * r1);
      c.stroke();
    }
    c.fillStyle = 'rgba(186,230,253,0.12)';
    c.beginPath();
    c.arc(s.shipX, SHIP_Y, HOSE_RADIUS, 0, Math.PI * 2);
    c.fill();
  }

  drawShip(c, s.shipX, s.shipVx * 0.0012, s.hull);
  if (!storm) s.skiffs.forEach(k => drawSkiff(c, k));

  s.splashes.forEach(sp => {
    c.globalAlpha = Math.max(0, sp.life);
    if (sp.text) {
      c.fillStyle = sp.text === '撃退！' ? '#4ade80' : '#f87171';
      c.font = 'bold 18px sans-serif';
      c.fillText(sp.text, sp.x - 16, sp.y - (1 - sp.life) * 40);
    } else {
      c.strokeStyle = '#e0f2fe';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(sp.x, sp.y, (1 - sp.life) * 30 + 5, 0, Math.PI * 2);
      c.stroke();
    }
    c.globalAlpha = 1;
  });

  if (storm) {
    c.strokeStyle = 'rgba(203,213,225,0.45)';
    c.lineWidth = 1;
    const slant = s.wind * 0.08;
    s.rain.forEach(r => {
      c.beginPath();
      c.moveTo(r.x, r.y);
      c.lineTo(r.x + slant, r.y + 16);
      c.stroke();
    });
    if (s.flash > 0) {
      c.fillStyle = `rgba(255,255,255,${s.flash * 0.5})`;
      c.fillRect(-20, -20, W + 40, H + 40);
    }
  }
  c.restore();

  // HUD
  bar(c, 16, 26, 160, s.hull, s.hull > 50 ? '#22c55e' : s.hull > 25 ? '#eab308' : '#ef4444', `船体 ${Math.max(0, Math.round(s.hull))}%`);
  if (storm) {
    bar(c, 200, 26, 220, (s.distance / STORM_GOAL) * 100, '#38bdf8', '嵐の出口まで');
    bar(c, 444, 26, 120, ((s.throttle - 0.6) / 1.0) * 100, '#f97316', `速力 ${Math.round(s.throttle * 14)}ノット`);
    // wind arrow
    c.fillStyle = 'rgba(15,23,42,0.7)';
    c.fillRect(W - 140, 10, 124, 30);
    c.fillStyle = '#e2e8f0';
    c.font = 'bold 11px sans-serif';
    c.fillText('横風', W - 132, 30);
    c.strokeStyle = '#fbbf24';
    c.lineWidth = 3;
    const wx = W - 60;
    const len = (s.wind / 130) * 40;
    c.beginPath();
    c.moveTo(wx - len, 25);
    c.lineTo(wx + len, 25);
    c.lineTo(wx + len - Math.sign(len) * 6, 20);
    c.moveTo(wx + len, 25);
    c.lineTo(wx + len - Math.sign(len) * 6, 30);
    c.stroke();
  } else {
    bar(c, 200, 26, 160, s.water, '#38bdf8', '放水ポンプ圧');
    bar(c, 384, 26, 160, s.boarding, '#ef4444', '乗り込まれ度');
    c.fillStyle = 'rgba(15,23,42,0.7)';
    c.fillRect(W - 190, 10, 174, 30);
    c.fillStyle = '#e2e8f0';
    c.font = 'bold 12px sans-serif';
    c.fillText(`撃退 ${s.repelled}/${PIRATE_COUNT}  残り ${Math.max(0, Math.ceil(PIRATE_TIME - s.t))}秒`, W - 182, 30);
  }
};

const update = (s: Sim, encounter: Encounter, keys: Keys, dt: number) => {
  s.t += dt;
  s.shake = Math.max(0, s.shake - dt * 30);
  s.splashes.forEach(sp => (sp.life -= dt));
  s.splashes = s.splashes.filter(sp => sp.life > 0);
  s.rain.forEach(r => {
    r.y += 700 * dt;
    r.x += s.wind * 0.5 * dt;
    if (r.y > H) {
      r.y = -10;
      r.x = Math.random() * W;
    }
    if (r.x < 0) r.x += W;
    if (r.x > W) r.x -= W;
  });
  if (encounter.kind === 'storm') stepStorm(s, keys, dt, STORM_DIFFICULTY[encounter.stormKind ?? 'typhoon']);
  else stepPirates(s, keys, dt);
};

// --- component ---------------------------------------------------------------

const HoldButton: React.FC<{ label: string; onChange: (down: boolean) => void; className?: string }> = ({ label, onChange, className }) => (
  <button
    className={`select-none touch-none rounded-lg bg-slate-700 active:bg-slate-500 text-white font-bold py-3 px-4 ${className ?? ''}`}
    onPointerDown={e => {
      e.preventDefault();
      onChange(true);
    }}
    onPointerUp={() => onChange(false)}
    onPointerLeave={() => onChange(false)}
    onPointerCancel={() => onChange(false)}
  >
    {label}
  </button>
);

const MissionPlay: React.FC<{ encounter: Encounter; onDone: (r: { success: boolean; hull: number }) => void }> = ({ encounter, onDone }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keys = useRef<Keys>({ left: false, right: false, up: false, down: false, fire: false });
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const map: Record<string, keyof Keys> = {
      ArrowLeft: 'left', a: 'left', A: 'left',
      ArrowRight: 'right', d: 'right', D: 'right',
      ArrowUp: 'up', w: 'up', W: 'up',
      ArrowDown: 'down', s: 'down', S: 'down',
      ' ': 'fire',
    };
    const down = (e: KeyboardEvent) => {
      const k = map[e.key];
      if (!k) return;
      e.preventDefault();
      e.stopPropagation();
      keys.current[k] = true;
    };
    const up = (e: KeyboardEvent) => {
      const k = map[e.key];
      if (!k) return;
      e.stopPropagation();
      keys.current[k] = false;
    };
    // Capture so the game's tab shortcuts (s, d, a...) don't fire mid-mission.
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);

    const canvas = canvasRef.current!;
    const c = canvas.getContext('2d')!;
    const sim = newSim();
    let last = performance.now();
    let raf = 0;
    let finished = false;
    horn();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!sim.done) update(sim, encounter, keys.current, dt);
      render(c, sim, encounter, keys.current);
      if (sim.done && !finished) {
        finished = true;
        setTimeout(() => doneRef.current({ success: sim.done!.success, hull: Math.max(0, sim.hull) }), 600);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
    };
  }, [encounter]);

  const set = (k: keyof Keys) => (v: boolean) => {
    keys.current[k] = v;
  };

  return (
    <div>
      <canvas ref={canvasRef} width={W} height={H} className="w-full rounded-lg bg-slate-900" />
      <div className="mt-3 flex items-center justify-between gap-2">
        <div className="flex gap-2">
          <HoldButton label="◀ 取舵" onChange={set('left')} />
          <HoldButton label="面舵 ▶" onChange={set('right')} />
        </div>
        <p className="hidden md:block text-xs text-slate-400 text-center">
          {encounter.kind === 'storm'
            ? '←→ 舵 / ↑↓ 速力。波頭の切れ目を抜けろ。速いほど早く抜けるが、波を食らうと痛い'
            : '←→ 舵 / スペース長押し 放水。小舟を船に寄せつけるな'}
        </p>
        {encounter.kind === 'storm' ? (
          <div className="flex gap-2">
            <HoldButton label="▲ 増速" onChange={set('up')} />
            <HoldButton label="▼ 減速" onChange={set('down')} />
          </div>
        ) : (
          <HoldButton label="💦 放水" onChange={set('fire')} className="bg-sky-700 active:bg-sky-500 px-8" />
        )}
      </div>
    </div>
  );
};

export const BridgeMission: React.FC = () => {
  const encounter = useGameStore(s => s.encounters[0]);
  const resolveEncounter = useGameStore(s => s.resolveEncounter);
  const setBridgeMissions = useGameStore(s => s.setBridgeMissions);
  const formatCurrency = useGameStore(s => s.formatCurrency);
  const revenue = useGameStore(s => s.activeVoyages.find(v => v.id === s.encounters[0]?.voyageId)?.revenue ?? 0);
  const [phase, setPhase] = useState<Phase>('briefing');
  const [outcome, setOutcome] = useState<{ success: boolean; hull: number } | null>(null);

  useEffect(() => {
    setPhase('briefing');
    setOutcome(null);
  }, [encounter?.id]);

  if (!encounter) return null;
  const storm = encounter.kind === 'storm';
  const stormInfo = encounter.stormKind ? STORM_KINDS[encounter.stormKind] : undefined;
  const hullLost = outcome ? Math.round((100 - outcome.hull) * HULL_TO_CONDITION) : 0;

  const finish = (result: EncounterResult) => {
    resolveEncounter(result);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-700 p-5">
        {phase === 'briefing' && (
          <div className="text-center py-4">
            <div className="flex justify-center mb-3">
              {storm ? <CloudLightning size={56} className="text-yellow-300 animate-pulse" /> : <Skull size={56} className="text-red-400 animate-pulse" />}
            </div>
            <div className="text-xs tracking-widest text-red-300 font-bold mb-1">― ブリッジより緊急連絡 ―</div>
            <h2 className="text-2xl font-bold mb-2">
              {storm ? `${encounter.shipName}、${stormInfo?.label ?? '嵐'}に突入！` : `${encounter.shipName}に海賊の小舟が接近中！`}
            </h2>
            <p className="text-slate-300 mb-1">{encounter.placeName}</p>
            <p className="text-slate-300 mb-6 max-w-xl mx-auto text-sm leading-relaxed">
              {storm
                ? '社長、舵をお願いします。荒波の切れ目を縫って嵐を抜ければ、この嵐による減速も損傷もなくなります。船長に任せれば、いつも通り減速してやり過ごします。'
                : `社長、放水銃の準備はできています。${PIRATE_TIME}秒しのぐか、全ての小舟を追い払えば撃退です。乗り込まれると身代金（運賃の2割、約${formatCurrency(Math.round(revenue * 0.2))}）を払うことになります。`}
            </p>
            <div className="flex justify-center gap-3">
              <button
                onClick={() => setPhase('playing')}
                className="flex items-center gap-2 bg-red-600 hover:bg-red-500 px-6 py-3 rounded-lg font-bold text-lg"
              >
                <Anchor size={20} />
                舵を取る
              </button>
              <button
                onClick={() => finish(autoResolveEncounter(encounter))}
                className="bg-slate-700 hover:bg-slate-600 px-6 py-3 rounded-lg font-medium"
              >
                船長に任せる{storm ? '' : '（成功率50%）'}
              </button>
            </div>
            <button
              onClick={() => {
                setBridgeMissions(false);
                finish(autoResolveEncounter(encounter));
              }}
              className="mt-4 text-xs text-slate-500 hover:text-slate-300 underline"
            >
              今後はずっと船長に任せる（画面上部のボタンで戻せます）
            </button>
          </div>
        )}

        {phase === 'playing' && (
          <MissionPlay
            encounter={encounter}
            onDone={r => {
              setOutcome(r);
              setPhase('result');
            }}
          />
        )}

        {phase === 'result' && outcome && (
          <div className="text-center py-6">
            <div className="flex justify-center mb-3">
              {outcome.success ? (
                storm ? <Waves size={56} className="text-sky-300" /> : <Shield size={56} className="text-green-400" />
              ) : (
                <Skull size={56} className="text-red-400" />
              )}
            </div>
            <h2 className={`text-3xl font-bold mb-3 ${outcome.success ? 'text-green-400' : 'text-red-400'}`}>
              {storm ? (outcome.success ? '嵐を突破！' : '漂流…') : outcome.success ? '海賊を撃退！' : '乗り込まれた…'}
            </h2>
            <ul className="text-slate-300 text-sm space-y-1 mb-6">
              {storm && outcome.success && <li>この嵐による減速と損傷はもうありません</li>}
              {storm && !outcome.success && <li>機関停止で3日遅れます</li>}
              {!storm && outcome.success && <li>評判 +3</li>}
              {!storm && !outcome.success && (
                <>
                  <li>身代金 {formatCurrency(Math.round(revenue * 0.2))} を支払います</li>
                  <li>4日遅れ・評判 -5</li>
                </>
              )}
              <li>船体の損傷 -{hullLost}%</li>
            </ul>
            <button
              onClick={() => finish({ success: outcome.success, hullLost })}
              className="bg-blue-600 hover:bg-blue-500 px-6 py-3 rounded-lg font-bold"
            >
              航海に戻る
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
