// Canvas rendering: the hedge maze by lantern light, the journal panel whose
// map fills in as you chart it, and the title / relit-lamp screens.
//
// Fog model: a cell the keeper has charted stays faintly visible (memory);
// uncharted ground is near-black. A darkness layer with a soft hole punched
// at the lantern gives the light its falloff, and the lighthouse throws a
// thin pillar of light you can steer by before you ever see the tower.

import {
  CELL, HUD_HEIGHT, LEVELS, LIGHT_RADIUS, PALETTE, PANEL_WIDTH, SCREEN_TITLE, SCREEN_WIN, VIEW, WALL,
} from './config.js';
import { cellCenter } from './world.js';

export const MAZE_W = VIEW.width - PANEL_WIDTH;
export const ZOOM = 1.42; // v2: closer camera, keeper and hedges read at a glance
export const MAZE_H = VIEW.height - HUD_HEIGHT;

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.darkness = document.createElement('canvas');
    this.darkness.width = VIEW.width;
    this.darkness.height = VIEW.height;
    this.camera = { x: 0, y: 0 };
  }

  cameraFor(world) {
    const viewW = MAZE_W / ZOOM;
    const viewH = MAZE_H / ZOOM;
    let x = world.player.x - viewW / 2;
    let y = world.player.y - viewH / 2;
    x = world.worldWidth <= viewW ? (world.worldWidth - viewW) / 2
      : Math.max(0, Math.min(world.worldWidth - viewW, x));
    y = world.worldHeight <= viewH ? (world.worldHeight - viewH) / 2
      : Math.max(0, Math.min(world.worldHeight - viewH, y));
    this.camera = { x, y };
    return this.camera;
  }

  draw(world, screen, ui) {
    const ctx = this.ctx;
    ctx.fillStyle = PALETTE.nightDeep;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cam = this.cameraFor(world);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HUD_HEIGHT, MAZE_W, MAZE_H);
    ctx.clip();
    ctx.scale(ZOOM, ZOOM);
    ctx.translate(-cam.x, HUD_HEIGHT / ZOOM - cam.y);
    this.drawGround(world);
    this.drawTrail(world);
    this.drawEmbers(world);
    this.drawLighthouse(world);
    this.drawKeeper(world);
    this.drawParticles(world);
    ctx.restore();

    this.drawDarkness(world, cam, screen);
    this.drawBeacon(world, cam);
    if (screen !== SCREEN_TITLE) {
      this.drawHud(world, ui);
      this.drawCompass(world, cam);
      if (ui.showMap !== false) this.drawMapCard(world, ui);
    }
    if (screen === SCREEN_TITLE) this.drawTitle(world, ui);
    if (screen === SCREEN_WIN) this.drawWin(world, ui);
    if (ui.paused) this.drawPaused();
  }

  drawGround(world) {
    const ctx = this.ctx;
    const { maze } = world;
    // Floor: chequered night turf with deterministic speckle and puddles.
    for (const cell of maze.cells) {
      const x = cell.x * CELL;
      const y = cell.y * CELL;
      const charted = world.isCharted(cell.x, cell.y);
      ctx.fillStyle = charted
        ? ((cell.x + cell.y) % 2 === 0 ? PALETTE.floor : PALETTE.floorAlt)
        : PALETTE.floorSeen;
      ctx.fillRect(x, y, CELL, CELL);
      if (!charted) continue;
      const d = world.decor[cell.y * maze.cols + cell.x];
      ctx.fillStyle = 'rgba(255,255,255,0.05)';
      for (let i = 0; i < 3; i += 1) {
        const sx = x + ((d * 97 + i * 31) % 1) * (CELL - 8) + 4;
        const sy = y + ((d * 57 + i * 43) % 1) * (CELL - 8) + 4;
        ctx.fillRect(sx, sy, 2.4, 2.4);
      }
      if (d > 0.86) {
        ctx.fillStyle = 'rgba(140,180,255,0.16)';
        ctx.beginPath();
        ctx.ellipse(x + CELL * 0.5, y + CELL * 0.62, 11, 4.5, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Hedges: layered strokes — shadow base, deep green body, lit crest.
    const segments = [];
    for (const cell of maze.cells) {
      const x = cell.x * CELL;
      const y = cell.y * CELL;
      if (cell.walls.n) segments.push([x, y, x + CELL, y]);
      if (cell.walls.w) segments.push([x, y, x, y + CELL]);
      if (cell.y === maze.rows - 1 && cell.walls.s) segments.push([x, y + CELL, x + CELL, y + CELL]);
      if (cell.x === maze.cols - 1 && cell.walls.e) segments.push([x + CELL, y, x + CELL, y + CELL]);
    }
    const strokeAll = (style, width, dy) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of segments) {
        ctx.moveTo(x0, y0 + dy);
        ctx.lineTo(x1, y1 + dy);
      }
      ctx.stroke();
    };
    strokeAll('rgba(0,0,0,0.45)', WALL + 5, 3);
    strokeAll(PALETTE.hedge, WALL + 2, 0);
    strokeAll(PALETTE.hedgeLit, WALL - 3, -1);
    strokeAll(PALETTE.hedgeEdge, 2.4, -3.4);
    // Leaf clusters along the crest, seeded per cell so they never shimmer.
    // Flowers and berries dotted through the hedges.
    for (const cell of maze.cells) {
      if (!world.isCharted(cell.x, cell.y)) continue;
      const d = world.decor[cell.y * maze.cols + cell.x];
      const fx = cell.x * CELL + 5 + ((d * 131) % 1) * (CELL - 10);
      const fy = cell.y * CELL + (cell.walls.n ? 0 : CELL);
      if (d > 0.62) {
        ctx.fillStyle = d > 0.86 ? '#ff8fb2' : '#ffd166';
        for (let petal = 0; petal < 5; petal += 1) {
          const a = (petal / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(fx + Math.cos(a) * 2.6, fy + Math.sin(a) * 2.6, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#fff3c4';
        ctx.beginPath(); ctx.arc(fx, fy, 1.7, 0, Math.PI * 2); ctx.fill();
      } else if (d > 0.4) {
        ctx.fillStyle = '#e84855';
        ctx.beginPath(); ctx.arc(fx, fy, 2.3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(fx + 5, fy + 2, 1.9, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.fillStyle = 'rgba(150,240,170,0.65)';
    for (const cell of maze.cells) {
      if (!world.isCharted(cell.x, cell.y)) continue;
      const d = world.decor[cell.y * maze.cols + cell.x];
      if (d < 0.45) continue;
      const x = cell.x * CELL + 6 + d * (CELL - 12);
      const y = cell.y * CELL + (cell.walls.n ? -2 : CELL + 2);
      ctx.beginPath();
      ctx.arc(x, y, 2.6, 0, Math.PI * 2);
      ctx.arc(x + 5, y + 1.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawTrail(world) {
    const ctx = this.ctx;
    if (world.trail.length < 2) return;
    ctx.strokeStyle = 'rgba(255,217,138,0.20)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.setLineDash([1, 9]);
    ctx.beginPath();
    ctx.moveTo(world.trail[0].x, world.trail[0].y);
    for (const point of world.trail) ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.setLineDash([]);
    // Click-to-walk route, shown as a dotted promise.
    if (world.path && world.path.length > 0) {
      ctx.strokeStyle = 'rgba(255,179,71,0.55)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([2, 7]);
      ctx.beginPath();
      ctx.moveTo(world.player.x, world.player.y);
      for (const point of world.path) ctx.lineTo(point.x, point.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const end = world.path[world.path.length - 1];
      ctx.strokeStyle = 'rgba(255,179,71,0.9)';
      ctx.beginPath();
      ctx.arc(end.x, end.y, 7 + Math.sin(world.now * 5) * 1.6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  drawEmbers(world) {
    const ctx = this.ctx;
    for (const ember of world.embers) {
      if (ember.taken || !world.isCharted(ember.cellX, ember.cellY)) continue;
      const c = cellCenter(ember.cellX, ember.cellY);
      const bob = Math.sin(world.now * 2.4 + ember.phase) * 4;
      const glow = ctx.createRadialGradient(c.x, c.y + bob, 1, c.x, c.y + bob, 30);
      glow.addColorStop(0, 'rgba(255,190,90,0.75)');
      glow.addColorStop(1, 'rgba(255,150,50,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.ember;
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.emberCore;
      ctx.beginPath();
      ctx.arc(c.x, c.y + bob, 2.4, 0, Math.PI * 2);
      ctx.fill();
      // A tiny flame tongue.
      ctx.fillStyle = 'rgba(255,160,60,0.85)';
      ctx.beginPath();
      ctx.moveTo(c.x - 3.4, c.y + bob - 3);
      ctx.quadraticCurveTo(c.x + Math.sin(world.now * 7 + ember.phase) * 2.4, c.y + bob - 13, c.x + 3.4, c.y + bob - 3);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawLighthouse(world) {
    const ctx = this.ctx;
    const c = cellCenter(world.exit.x, world.exit.y);
    const lit = world.finished;
    // Stone plinth.
    ctx.fillStyle = '#39496b';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y + 17, 21, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    // Tapered tower with red bands.
    const towerH = 62;
    const baseW = 15;
    const topW = 10;
    for (let band = 0; band < 4; band += 1) {
      const y0 = c.y + 16 - (towerH / 4) * (band + 1);
      const y1 = c.y + 16 - (towerH / 4) * band;
      const w0 = baseW + (topW - baseW) * ((band + 1) / 4);
      const w1 = baseW + (topW - baseW) * (band / 4);
      ctx.fillStyle = band % 2 === 0 ? '#e8e2d2' : '#b8433c';
      ctx.beginPath();
      ctx.moveTo(c.x - w1, y1);
      ctx.lineTo(c.x + w1, y1);
      ctx.lineTo(c.x + w0, y0);
      ctx.lineTo(c.x - w0, y0);
      ctx.closePath();
      ctx.fill();
    }
    // Lamp room and cap.
    const lampY = c.y + 16 - towerH - 7;
    ctx.fillStyle = '#22314f';
    ctx.fillRect(c.x - 10, lampY - 4, 20, 13);
    ctx.fillStyle = lit ? '#ffeeb0' : '#5a6c8f';
    ctx.fillRect(c.x - 6.5, lampY - 1.5, 13, 8.5);
    ctx.fillStyle = '#16223c';
    ctx.beginPath();
    ctx.moveTo(c.x - 12, lampY - 4);
    ctx.lineTo(c.x, lampY - 15);
    ctx.lineTo(c.x + 12, lampY - 4);
    ctx.closePath();
    ctx.fill();
    if (lit) {
      // The relit lamp sweeps its beam across the hedges.
      const angle = world.now * 0.55;
      for (const dir of [angle, angle + Math.PI]) {
        const grad = ctx.createLinearGradient(c.x, lampY, c.x + Math.cos(dir) * 420, lampY + Math.sin(dir) * 420);
        grad.addColorStop(0, 'rgba(255,240,180,0.5)');
        grad.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(c.x, lampY);
        ctx.lineTo(c.x + Math.cos(dir - 0.09) * 420, lampY + Math.sin(dir - 0.09) * 420);
        ctx.lineTo(c.x + Math.cos(dir + 0.09) * 420, lampY + Math.sin(dir + 0.09) * 420);
        ctx.closePath();
        ctx.fill();
      }
      const halo = ctx.createRadialGradient(c.x, lampY, 2, c.x, lampY, 90);
      halo.addColorStop(0, 'rgba(255,238,176,0.8)');
      halo.addColorStop(1, 'rgba(255,238,176,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(c.x, lampY, 90, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawKeeper(world) {
    const ctx = this.ctx;
    const p = world.player;
    const bob = p.moving ? Math.abs(Math.sin(p.walkPhase)) * 2.6 : Math.sin(world.now * 2) * 0.8;
    const sway = p.moving ? Math.sin(p.walkPhase) * 0.08 : 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(0, 14, 12, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(sway);
    ctx.scale(p.facing * 1.55, 1.55);
    // Coat.
    ctx.fillStyle = PALETTE.coat;
    ctx.beginPath();
    ctx.moveTo(-8, 13 - bob);
    ctx.quadraticCurveTo(-10, -4 - bob, -5, -9 - bob);
    ctx.lineTo(6, -9 - bob);
    ctx.quadraticCurveTo(10, -2 - bob, 8, 13 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(-1.5, -8 - bob, 3, 20);
    // Boots.
    ctx.fillStyle = '#1c2436';
    const stepA = p.moving ? Math.sin(p.walkPhase) * 5 : 0;
    ctx.fillRect(-7 + stepA, 12 - bob, 6, 4);
    ctx.fillRect(2 - stepA, 12 - bob, 6, 4);
    // Head and sou'wester hat.
    ctx.fillStyle = '#f0c8a0';
    ctx.beginPath();
    ctx.arc(0, -14 - bob, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e3b341';
    ctx.beginPath();
    ctx.ellipse(0, -17.5 - bob, 10.5, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, -18 - bob, 6, Math.PI, 0);
    ctx.fill();
    // Scarf, streaming behind.
    ctx.strokeStyle = PALETTE.scarf;
    ctx.lineWidth = 4.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3, -9 - bob);
    ctx.quadraticCurveTo(-13, -7 - bob + Math.sin(world.now * 6) * 2.2, -19, -3 - bob + Math.sin(world.now * 6 + 1) * 3);
    ctx.stroke();
    // Arm and lantern.
    const lanternX = 13;
    const lanternY = 1 - bob + Math.sin(p.walkPhase * 0.5) * 1.6;
    ctx.strokeStyle = PALETTE.coat;
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(4, -5 - bob);
    ctx.lineTo(lanternX - 2, lanternY - 5);
    ctx.stroke();
    ctx.fillStyle = '#2a2118';
    ctx.fillRect(lanternX - 4.5, lanternY - 5, 9, 12);
    ctx.fillStyle = '#ffd98a';
    ctx.fillRect(lanternX - 3, lanternY - 3.4, 6, 8.6);
    ctx.fillStyle = '#fff6d8';
    ctx.beginPath();
    ctx.arc(lanternX, lanternY + 1, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawParticles(world) {
    const ctx = this.ctx;
    for (const p of world.particles) {
      const alpha = 1 - p.life / p.ttl;
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.fillStyle = p.colour;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // Fireflies drifting in the lantern light, and two moths orbiting it.
    for (let i = 0; i < 26; i += 1) {
      const seed = i * 137.5;
      const fx = world.player.x + Math.sin(world.now * 0.35 + seed) * (70 + (i % 7) * 34);
      const fy = world.player.y + Math.cos(world.now * 0.27 + seed * 1.7) * (46 + (i % 5) * 30);
      const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(world.now * 1.8 + seed));
      ctx.globalAlpha = twinkle * 0.8;
      ctx.fillStyle = '#ffe9a3';
      ctx.beginPath(); ctx.arc(fx, fy, 1.9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let m = 0; m < 2; m += 1) {
      const a = world.now * (2.1 + m * 0.7) + m * 2.6;
      const mx = world.player.x + Math.cos(a) * (30 + m * 13);
      const my = world.player.y - 16 + Math.sin(a * 1.6) * 12;
      const flap = Math.sin(world.now * 26 + m) * 0.7;
      ctx.fillStyle = 'rgba(240,230,255,0.9)';
      ctx.save(); ctx.translate(mx, my); ctx.rotate(flap * 0.4);
      ctx.beginPath(); ctx.ellipse(-4.5, 0, 5.5, 3, -0.6 - flap * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(4.5, 0, 5.5, 3, 0.6 + flap * 0.3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  drawDarkness(world, cam, screen) {
    const dctx = this.darkness.getContext('2d');
    dctx.clearRect(0, 0, VIEW.width, VIEW.height);
    dctx.globalCompositeOperation = 'source-over';
    const titleDim = screen === SCREEN_TITLE ? 0.22 : 0.62;
    dctx.fillStyle = `rgba(10,10,38,${world.finished ? 0.3 : titleDim})`;
    dctx.fillRect(0, HUD_HEIGHT, MAZE_W, MAZE_H);
    // Punch the lantern's hole, plus small glows at charted embers.
    dctx.globalCompositeOperation = 'destination-out';
    const px = (world.player.x - cam.x) * ZOOM;
    const py = HUD_HEIGHT + (world.player.y - cam.y) * ZOOM;
    const flicker = 1 + Math.sin(world.now * 11) * 0.012 + Math.sin(world.now * 23.7) * 0.008;
    const radius = LIGHT_RADIUS * ZOOM * flicker * (world.finished ? 1.35 : 1);
    const hole = dctx.createRadialGradient(px, py, radius * 0.18, px, py, radius);
    hole.addColorStop(0, 'rgba(0,0,0,1)');
    hole.addColorStop(0.55, 'rgba(0,0,0,0.92)');
    hole.addColorStop(1, 'rgba(0,0,0,0)');
    dctx.fillStyle = hole;
    dctx.beginPath();
    dctx.arc(px, py, radius, 0, Math.PI * 2);
    dctx.fill();
    for (const ember of world.embers) {
      if (ember.taken || !world.isCharted(ember.cellX, ember.cellY)) continue;
      const c = cellCenter(ember.cellX, ember.cellY);
      const ex = (c.x - cam.x) * ZOOM;
      const ey = HUD_HEIGHT + (c.y - cam.y) * ZOOM;
      const g = dctx.createRadialGradient(ex, ey, 2, ex, ey, 44);
      g.addColorStop(0, 'rgba(0,0,0,0.75)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      dctx.fillStyle = g;
      dctx.beginPath();
      dctx.arc(ex, ey, 44, 0, Math.PI * 2);
      dctx.fill();
    }
    this.ctx.drawImage(this.darkness, 0, 0);
    // Warm lantern wash over the lit ground.
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HUD_HEIGHT, MAZE_W, MAZE_H);
    ctx.clip();
    const wash = ctx.createRadialGradient(px, py, 10, px, py, radius);
    wash.addColorStop(0, 'rgba(255,196,96,0.20)');
    wash.addColorStop(0.6, 'rgba(255,170,70,0.07)');
    wash.addColorStop(1, 'rgba(255,160,60,0)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, HUD_HEIGHT, MAZE_W, MAZE_H);
    ctx.restore();
  }

  /** The lighthouse pillar: a thread of light to steer by through the fog. */
  drawBeacon(world, cam) {
    if (world.finished) return;
    const ctx = this.ctx;
    const c = cellCenter(world.exit.x, world.exit.y);
    const x = (c.x - cam.x) * ZOOM;
    const y = HUD_HEIGHT + (c.y - cam.y) * ZOOM - 64;
    if (x < -60 || x > MAZE_W + 60 || y < HUD_HEIGHT - 220 || y > VIEW.height + 60) return;
    const pulse = 0.5 + Math.sin(world.now * 2.2) * 0.22;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HUD_HEIGHT, MAZE_W, MAZE_H);
    ctx.clip();
    const pillar = ctx.createLinearGradient(x, y - 190, x, y + 26);
    pillar.addColorStop(0, 'rgba(255,243,196,0)');
    pillar.addColorStop(1, `rgba(255,243,196,${0.2 * pulse + 0.08})`);
    ctx.fillStyle = pillar;
    ctx.beginPath();
    ctx.moveTo(x - 3, y - 190);
    ctx.lineTo(x + 3, y - 190);
    ctx.lineTo(x + 8, y + 26);
    ctx.lineTo(x - 8, y + 26);
    ctx.closePath();
    ctx.fill();
    const halo = ctx.createRadialGradient(x, y, 1, x, y, 34);
    halo.addColorStop(0, `rgba(255,246,205,${0.75 * pulse + 0.2})`);
    halo.addColorStop(1, 'rgba(255,246,205,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  chip(x, y, w, h) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(12,18,42,0.78)';
    roundRect(ctx, x, y, w, h, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  drawHud(world, ui) {
    const ctx = this.ctx;
    ctx.textBaseline = 'middle';
    // Objective chip, top-left: what am I doing, how far is the lamp?
    this.chip(16, 14, 372, 64);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fdf6dd';
    ctx.font = '700 21px Georgia, serif';
    ctx.fillText(`Level ${world.levelIndex + 1} · ${world.level.name}`, 34, 36);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.lantern;
    ctx.fillText(world.finished ? 'The lamp is lit!' : `Relight the lighthouse — ${world.cellsToExit} cells away`, 34, 60);
    // Route progress bar under the objective.
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(ctx, 34, 68, 336, 5, 3);
    ctx.fill();
    ctx.fillStyle = PALETTE.ember;
    roundRect(ctx, 34, 68, 336 * world.routeProgress, 5, 3);
    ctx.fill();

    // Counter chips, top-centre: time / steps / embers / charted.
    const stats = [
      ['TIME', formatTime(world.elapsed)],
      ['STEPS', String(world.steps)],
      ['EMBERS', `${world.embersTaken}/${world.embers.length}`],
      ['CHARTED', `${Math.round(world.chartedShare * 100)}%`],
    ];
    let x = MAZE_W / 2 - 252;
    for (const [label, value] of stats) {
      this.chip(x, 14, 118, 58);
      ctx.textAlign = 'center';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.parchmentDim;
      ctx.fillText(label, x + 59, 30);
      ctx.font = '800 25px system-ui, sans-serif';
      ctx.fillStyle = label === 'EMBERS' ? PALETTE.ember : '#fdf6dd';
      ctx.fillText(value, x + 59, 55);
      x += 130;
    }

    if (world.message && world.now < world.messageUntil) {
      ctx.textAlign = 'center';
      ctx.font = '700 19px Georgia, serif';
      const w = ctx.measureText(world.message).width + 44;
      ctx.fillStyle = 'rgba(12,18,42,0.85)';
      roundRect(ctx, MAZE_W / 2 - w / 2, 88, w, 38, 19);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,179,71,0.7)';
      ctx.stroke();
      ctx.fillStyle = PALETTE.lantern;
      ctx.fillText(world.message, MAZE_W / 2, 108);
    }
    // Controls hint, bottom-left, quiet.
    ctx.textAlign = 'left';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(232,217,176,0.75)';
    ctx.fillText('WASD walk · Shift hurry · Click path to walk there · N map · R new maze · P pause · M mute', 18, VIEW.height - 18);
    if (ui.muted) {
      ctx.textAlign = 'right';
      ctx.fillText('muted', MAZE_W - 18, VIEW.height - 18);
    }
  }

  /** Edge compass: an arrow on a ring pointing at the lighthouse. */
  drawCompass(world, cam) {
    if (world.finished) return;
    const ctx = this.ctx;
    const exit = cellCenter(world.exit.x, world.exit.y);
    const dx = exit.x - world.player.x;
    const dy = exit.y - world.player.y;
    const onScreen = (exit.x - cam.x) * ZOOM > 0 && (exit.x - cam.x) * ZOOM < MAZE_W
      && (exit.y - cam.y) * ZOOM > 0 && (exit.y - cam.y) * ZOOM < MAZE_H;
    if (onScreen) return;
    const cx = MAZE_W - 62;
    const cy = VIEW.height - 72;
    const angle = Math.atan2(dy, dx);
    ctx.fillStyle = 'rgba(12,18,42,0.78)';
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,243,196,0.6)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = PALETTE.beacon;
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(8, -9);
    ctx.lineTo(12, 0);
    ctx.lineTo(8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText('LAMP', cx, cy + 30);
  }

  /** The journal map as a parchment card, top-right; fills as you explore. */
  drawMapCard(world, ui) {
    const ctx = this.ctx;
    const w = 292;
    const h = 232;
    const x = MAZE_W - w - 16;
    const y = 14;
    ctx.fillStyle = 'rgba(16,24,52,0.86)';
    roundRect(ctx, x, y, w, h, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,138,0.55)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fdf6dd';
    ctx.font = '700 16px Georgia, serif';
    ctx.fillText("Keeper's journal map", x + 16, y + 20);
    ctx.font = '11.5px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.parchmentDim;
    ctx.fillText('fills in where your light has been', x + 16, y + 38);
    this.drawMinimap(world, x + 14, y + 48, w - 28, h - 62);
  }
  drawMinimap(world, x, y, w, h) {
    const ctx = this.ctx;
    const { maze } = world;
    ctx.fillStyle = '#0a1327';
    roundRect(ctx, x - 6, y - 6, w + 12, h + 12, 10);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    const scale = Math.min(w / maze.cols, h / maze.rows);
    const mapW = maze.cols * scale;
    const mapH = maze.rows * scale;
    const ox = x + (w - mapW) / 2;
    const oy = y + (h - mapH) / 2;
    for (const cell of maze.cells) {
      if (!world.isCharted(cell.x, cell.y)) continue;
      ctx.fillStyle = (cell.x + cell.y) % 2 === 0 ? '#24365c' : '#1d2c4c';
      ctx.fillRect(ox + cell.x * scale, oy + cell.y * scale, scale, scale);
    }
    ctx.strokeStyle = '#3f9e63';
    ctx.lineWidth = Math.max(1.4, scale * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const cell of maze.cells) {
      if (!world.isCharted(cell.x, cell.y)) continue;
      const cx = ox + cell.x * scale;
      const cy = oy + cell.y * scale;
      if (cell.walls.n) { ctx.moveTo(cx, cy); ctx.lineTo(cx + scale, cy); }
      if (cell.walls.w) { ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + scale); }
      if (cell.y === maze.rows - 1 && cell.walls.s) { ctx.moveTo(cx, cy + scale); ctx.lineTo(cx + scale, cy + scale); }
      if (cell.x === maze.cols - 1 && cell.walls.e) { ctx.moveTo(cx + scale, cy); ctx.lineTo(cx + scale, cy + scale); }
    }
    ctx.stroke();
    // Embers the keeper has charted but not yet gathered.
    ctx.fillStyle = PALETTE.ember;
    for (const ember of world.embers) {
      if (ember.taken || !world.isCharted(ember.cellX, ember.cellY)) continue;
      ctx.beginPath();
      ctx.arc(ox + (ember.cellX + 0.5) * scale, oy + (ember.cellY + 0.5) * scale, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Lighthouse: a star once seen, a faint question before that.
    const ex = ox + (world.exit.x + 0.5) * scale;
    const ey = oy + (world.exit.y + 0.5) * scale;
    if (world.seenExit || world.finished) {
      ctx.fillStyle = PALETTE.beacon;
      ctx.beginPath();
      for (let i = 0; i < 10; i += 1) {
        const r = i % 2 === 0 ? 6.4 : 2.7;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = ex + Math.cos(a) * r;
        const py = ey + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    // Keeper.
    const kx = ox + (world.player.x / CELL) * scale;
    const ky = oy + (world.player.y / CELL) * scale;
    const pulse = 4.6 + Math.sin(world.now * 4) * 0.9;
    ctx.fillStyle = 'rgba(255,217,138,0.35)';
    ctx.beginPath();
    ctx.arc(kx, ky, pulse + 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.scarf;
    ctx.beginPath();
    ctx.arc(kx, ky, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }

  drawTitle(world, ui) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(6,8,32,0.42)';
    ctx.fillRect(0, 0, MAZE_W, VIEW.height);
    // Moon, stars, and the dark lighthouse waiting on the right.
    for (let i = 0; i < 90; i += 1) {
      const sx = (i * 173) % MAZE_W;
      const sy = (i * 97) % 300;
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(world.now * 1.4 + i));
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx, sy, 2, 2);
    }
    ctx.globalAlpha = 1;
    const moon = ctx.createRadialGradient(1120, 96, 8, 1120, 96, 120);
    moon.addColorStop(0, 'rgba(255,248,214,0.95)');
    moon.addColorStop(0.32, 'rgba(255,240,190,0.55)');
    moon.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = moon;
    ctx.beginPath(); ctx.arc(1120, 96, 120, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fdf3cf';
    ctx.beginPath(); ctx.arc(1120, 96, 37, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(210,190,140,0.5)';
    ctx.beginPath(); ctx.arc(1106, 84, 7, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1132, 108, 5, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.lantern;
    ctx.font = '600 17px Georgia, serif';
    ctx.fillText('·  A  N I G H T - I S L A N D  M A Z E  ·', MAZE_W / 2, 118);
    ctx.fillStyle = '#fdf6dd';
    ctx.font = '700 88px Georgia, "Times New Roman", serif';
    ctx.fillText('The Lantern Keeper', MAZE_W / 2, 178);
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillStyle = PALETTE.parchment;
    ctx.fillText('The lighthouse has gone dark. Cross the hedge maze by lantern light,', MAZE_W / 2, 232);
    ctx.fillText('gather the scattered embers, and relight the lamp.', MAZE_W / 2, 260);

    // Level cards.
    const cardW = 272;
    const cardH = 148;
    const gap = 22;
    const startX = MAZE_W / 2 - (cardW * 3 + gap * 2) / 2;
    LEVELS.forEach((level, i) => {
      const x = startX + i * (cardW + gap);
      const y = 306;
      const selected = i === world.levelIndex;
      ctx.fillStyle = selected ? 'rgba(38,56,96,0.95)' : 'rgba(16,26,48,0.9)';
      roundRect(ctx, x, y, cardW, cardH, 14);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.lantern : PALETTE.panelEdge;
      ctx.lineWidth = selected ? 2.4 : 1.4;
      ctx.stroke();
      ctx.fillStyle = PALETTE.parchmentDim;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText(`LEVEL ${i + 1}`, x + cardW / 2, y + 28);
      ctx.fillStyle = '#fdf6dd';
      ctx.font = '700 27px Georgia, serif';
      ctx.fillText(level.name, x + cardW / 2, y + 60);
      ctx.font = 'italic 14.5px Georgia, serif';
      ctx.fillStyle = PALETTE.parchment;
      ctx.fillText(level.subtitle, x + cardW / 2, y + 88);
      ctx.font = '13.5px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.parchmentDim;
      ctx.fillText(`${level.cols} × ${level.rows} maze · ${level.embers} embers · par ${formatTime(level.parSeconds)}`, x + cardW / 2, y + 118);
      if (ui.best[i]) {
        ctx.fillStyle = PALETTE.lantern;
        ctx.fillText(`best ${formatTime(ui.best[i])}`, x + cardW / 2, y + 138);
      }
    });

    const blink = 0.65 + Math.sin(world.now * 3.2) * 0.35;
    ctx.globalAlpha = blink;
    ctx.fillStyle = '#fdf6dd';
    ctx.font = '700 24px Georgia, serif';
    ctx.fillText('Press Enter or click to begin', MAZE_W / 2, 516);
    ctx.globalAlpha = 1;
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.parchmentDim;
    ctx.fillText('WASD / arrow keys to walk · Shift to hurry · click a path to walk there · 1–3 choose level', MAZE_W / 2, 556);
    ctx.fillText('Your journal map only shows where your lantern has been. Steer by the lighthouse glow.', MAZE_W / 2, 582);
  }

  drawWin(world, ui) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(4,8,20,0.45)';
    ctx.fillRect(0, HUD_HEIGHT, MAZE_W, MAZE_H);
    const cardW = 520;
    const cardH = 408;
    const x = MAZE_W / 2 - cardW / 2;
    const y = HUD_HEIGHT + MAZE_H / 2 - cardH / 2;
    ctx.fillStyle = 'rgba(16,26,48,0.96)';
    roundRect(ctx, x, y, cardW, cardH, 18);
    ctx.fill();
    ctx.strokeStyle = PALETTE.lantern;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.lantern;
    ctx.font = '600 15px Georgia, serif';
    ctx.fillText('·  T H E  L A M P  I S  L I T  ·', MAZE_W / 2, y + 42);
    ctx.fillStyle = '#fdf6dd';
    ctx.font = '700 44px Georgia, serif';
    ctx.fillText(`${world.level.name} complete`, MAZE_W / 2, y + 86);
    // Stars.
    const stars = world.rating();
    for (let i = 0; i < 5; i += 1) {
      const sx = MAZE_W / 2 + (i - 2) * 52;
      const sy = y + 140;
      ctx.fillStyle = i < stars ? '#ffcf5e' : 'rgba(184,166,126,0.3)';
      ctx.beginPath();
      for (let k = 0; k < 10; k += 1) {
        const r = k % 2 === 0 ? 20 : 8.6;
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        const px = sx + Math.cos(a) * r;
        const py = sy + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    const rows = [
      ['Time', `${formatTime(world.finishTime)}  (par ${formatTime(world.level.parSeconds)})`],
      ['Steps counted', String(world.steps)],
      ['Embers gathered', `${world.embersTaken} of ${world.embers.length}`],
      ['Maze charted', `${Math.round(world.chartedShare * 100)}%`],
    ];
    let ry = y + 196;
    for (const [label, value] of rows) {
      ctx.font = '15px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.parchmentDim;
      ctx.textAlign = 'left';
      ctx.fillText(label, x + 64, ry);
      ctx.font = '700 17px system-ui, sans-serif';
      ctx.fillStyle = PALETTE.parchment;
      ctx.textAlign = 'right';
      ctx.fillText(value, x + cardW - 64, ry);
      ry += 34;
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fdf6dd';
    ctx.font = '700 20px Georgia, serif';
    const next = world.levelIndex < LEVELS.length - 1
      ? `Press Enter for Level ${world.levelIndex + 2} · ${LEVELS[world.levelIndex + 1].name}`
      : 'Press Enter to walk the Long Night again';
    ctx.fillText(next, MAZE_W / 2, y + cardH - 52);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.parchmentDim;
    ctx.fillText('R — a fresh maze at this level', MAZE_W / 2, y + cardH - 24);
  }

  drawPaused() {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(4,8,20,0.6)';
    ctx.fillRect(0, HUD_HEIGHT, MAZE_W, MAZE_H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fdf6dd';
    ctx.font = '700 44px Georgia, serif';
    ctx.fillText('Paused', MAZE_W / 2, VIEW.height / 2 - 16);
    ctx.font = '16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.parchmentDim;
    ctx.fillText('Press P to keep walking', MAZE_W / 2, VIEW.height / 2 + 28);
  }
}
