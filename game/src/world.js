// The run itself: keeper movement with hedge collision, lantern charting
// (which cells the map may show), ember collecting, timing and counting.

import {
  CELL, LEVELS, PLAYER_RADIUS, SIGHT_CELLS, SPRINT_SPEED, WALK_SPEED,
} from './config.js';
import { distanceField, findPath, generateMaze, scatterEmbers } from './maze.js';
import { hashSeed, makeRng } from './random.js';

export const cellCenter = (cx, cy) => ({ x: (cx + 0.5) * CELL, y: (cy + 0.5) * CELL });

export class World {
  constructor() {
    this.levelIndex = 0;
    this.seed = 1;
    this.loadLevel(0, 1);
  }

  loadLevel(levelIndex, seed) {
    this.levelIndex = levelIndex;
    this.seed = seed;
    const level = LEVELS[levelIndex];
    this.level = level;
    const rng = makeRng(hashSeed(`${level.name}:${seed}`));
    this.maze = generateMaze(level.cols, level.rows, rng, level.braid);

    // Start at the south-west jetty; the lighthouse stands at the farthest
    // cell from it, so the walk out is always the long way round.
    this.start = { x: 0, y: level.rows - 1 };
    const dist = distanceField(this.maze, this.start.x, this.start.y);
    let farthest = 0;
    for (let i = 0; i < dist.length; i += 1) if (dist[i] > dist[farthest]) farthest = i;
    this.exit = { x: farthest % level.cols, y: Math.floor(farthest / level.cols) };
    this.shortestRoute = dist[farthest];
    this.exitDistances = distanceField(this.maze, this.exit.x, this.exit.y);

    this.embers = scatterEmbers(this.maze, rng, level.embers, this.start, this.exit);
    this.decorRng = makeRng(hashSeed(`decor:${level.name}:${seed}`));
    this.decor = this.maze.cells.map(() => this.decorRng.next());

    const spawn = cellCenter(this.start.x, this.start.y);
    this.player = {
      x: spawn.x, y: spawn.y, vx: 0, vy: 0, facing: 1, walkPhase: 0, moving: false,
    };
    this.cellX = this.start.x;
    this.cellY = this.start.y;
    this.charted = new Set();
    this.seenExit = false;
    this.chartAroundPlayer();

    this.elapsed = 0;
    this.steps = 0;
    this.embersTaken = 0;
    this.finished = false;
    this.finishTime = 0;
    this.path = null; // click-to-walk route, list of world points
    this.particles = [];
    this.trail = [];
    this.message = '';
    this.messageUntil = 0;
    this.now = 0;
  }

  get worldWidth() { return this.maze.cols * CELL; }
  get worldHeight() { return this.maze.rows * CELL; }
  get cellsToExit() { return this.exitDistances[this.cellY * this.maze.cols + this.cellX]; }
  get routeProgress() { return Math.max(0, Math.min(1, 1 - this.cellsToExit / Math.max(1, this.shortestRoute))); }
  get chartedShare() { return this.charted.size / (this.maze.cols * this.maze.rows); }

  /** Mark every cell within lantern sight of the keeper as charted. */
  chartAroundPlayer() {
    for (let dy = -SIGHT_CELLS; dy <= SIGHT_CELLS; dy += 1) {
      for (let dx = -SIGHT_CELLS; dx <= SIGHT_CELLS; dx += 1) {
        const cx = this.cellX + dx;
        const cy = this.cellY + dy;
        if (cx < 0 || cy < 0 || cx >= this.maze.cols || cy >= this.maze.rows) continue;
        const c = cellCenter(cx, cy);
        const d = Math.hypot(c.x - this.player.x, c.y - this.player.y);
        if (d <= CELL * 3.4) this.charted.add(cy * this.maze.cols + cx);
      }
    }
    if (this.charted.has(this.exit.y * this.maze.cols + this.exit.x)) this.seenExit = true;
  }

  isCharted(cx, cy) {
    return this.charted.has(cy * this.maze.cols + cx);
  }

  /** Ask the keeper to walk to a cell (mouse click); returns false if unreachable. */
  walkToCell(cx, cy) {
    const path = findPath(this.maze, this.cellX, this.cellY, cx, cy);
    if (!path || path.length < 2) return false;
    this.path = path.slice(1).map((c) => cellCenter(c.x, c.y));
    return true;
  }

  /** Wall segments near a point, as axis-aligned boxes the keeper collides with. */
  collide(px, py) {
    const r = PLAYER_RADIUS;
    const cx = Math.floor(px / CELL);
    const cy = Math.floor(py / CELL);
    for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        const cell = this.maze.at(gx, gy);
        if (!cell) continue;
        const x0 = gx * CELL;
        const y0 = gy * CELL;
        const half = 5; // half the drawn hedge thickness
        const boxes = [];
        if (cell.walls.n) boxes.push([x0 - half, y0 - half, x0 + CELL + half, y0 + half]);
        if (cell.walls.s) boxes.push([x0 - half, y0 + CELL - half, x0 + CELL + half, y0 + CELL + half]);
        if (cell.walls.w) boxes.push([x0 - half, y0 - half, x0 + half, y0 + CELL + half]);
        if (cell.walls.e) boxes.push([x0 + CELL - half, y0 - half, x0 + CELL + half, y0 + CELL + half]);
        for (const [bx0, by0, bx1, by1] of boxes) {
          const nearestX = Math.max(bx0, Math.min(px, bx1));
          const nearestY = Math.max(by0, Math.min(py, by1));
          const dx = px - nearestX;
          const dy = py - nearestY;
          const d2 = dx * dx + dy * dy;
          if (d2 >= r * r) continue;
          if (d2 > 0.0001) {
            const d = Math.sqrt(d2);
            px = nearestX + (dx / d) * r;
            py = nearestY + (dy / d) * r;
          } else {
            py = by0 - r; // centre inside the hedge: push out the short way
          }
        }
      }
    }
    px = Math.max(r, Math.min(this.worldWidth - r, px));
    py = Math.max(r, Math.min(this.worldHeight - r, py));
    return { x: px, y: py };
  }

  burst(x, y, colour, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v - 26,
        life: 0, ttl: 0.55 + Math.random() * 0.7, colour, size: 1.6 + Math.random() * 2.6,
      });
    }
  }

  say(text, seconds = 2.6) {
    this.message = text;
    this.messageUntil = this.now + seconds;
  }

  /**
   * Advance the run. `input` is {x, y} in -1..1 plus sprint; a click-to-walk
   * path drives the keeper when no key is held. Returns event names fired
   * this step ('ember', 'win', 'step') for sound and effects.
   */
  step(dt, input) {
    const events = [];
    this.now += dt;
    if (this.finished) {
      this.updateParticles(dt);
      return events;
    }
    this.elapsed += dt;

    let mx = input.x;
    let my = input.y;
    if (mx !== 0 || my !== 0) {
      this.path = null;
    } else if (this.path && this.path.length > 0) {
      const target = this.path[0];
      const dx = target.x - this.player.x;
      const dy = target.y - this.player.y;
      const d = Math.hypot(dx, dy);
      if (d < 4) {
        this.path.shift();
        if (this.path.length === 0) this.path = null;
      } else {
        mx = dx / d;
        my = dy / d;
      }
    }

    const len = Math.hypot(mx, my);
    const speed = input.sprint ? SPRINT_SPEED : WALK_SPEED;
    this.player.moving = len > 0.01;
    if (this.player.moving) {
      const nx = this.player.x + (mx / len) * speed * dt;
      const ny = this.player.y + (my / len) * speed * dt;
      const settled = this.collide(nx, ny);
      this.player.vx = (settled.x - this.player.x) / dt;
      this.player.vy = (settled.y - this.player.y) / dt;
      this.player.x = settled.x;
      this.player.y = settled.y;
      if (Math.abs(mx) > 0.1) this.player.facing = mx > 0 ? 1 : -1;
      this.player.walkPhase += dt * (input.sprint ? 13 : 9.5);
      if (Math.random() < dt * 22) {
        this.particles.push({
          x: this.player.x + (Math.random() - 0.5) * 8,
          y: this.player.y + 12,
          vx: (Math.random() - 0.5) * 12, vy: -8 - Math.random() * 14,
          life: 0, ttl: 0.5 + Math.random() * 0.4, colour: '#ffd98a', size: 1.4,
        });
      }
    } else {
      this.player.vx = 0;
      this.player.vy = 0;
    }

    const newCellX = Math.floor(this.player.x / CELL);
    const newCellY = Math.floor(this.player.y / CELL);
    if (newCellX !== this.cellX || newCellY !== this.cellY) {
      this.cellX = newCellX;
      this.cellY = newCellY;
      this.steps += 1;
      events.push('step');
      this.chartAroundPlayer();
      this.trail.push({ x: this.player.x, y: this.player.y });
      if (this.trail.length > 900) this.trail.shift();
    }

    for (const ember of this.embers) {
      if (ember.taken) continue;
      const c = cellCenter(ember.cellX, ember.cellY);
      if (Math.hypot(c.x - this.player.x, c.y - this.player.y) < 26) {
        ember.taken = true;
        this.embersTaken += 1;
        events.push('ember');
        this.burst(c.x, c.y, '#ffb347', 22, 95);
        this.say(`Ember gathered — ${this.embersTaken} of ${this.embers.length}`);
      }
    }

    const exitCentre = cellCenter(this.exit.x, this.exit.y);
    if (Math.hypot(exitCentre.x - this.player.x, exitCentre.y - this.player.y) < 30) {
      this.finished = true;
      this.finishTime = this.elapsed;
      this.path = null;
      events.push('win');
      this.burst(exitCentre.x, exitCentre.y - 30, '#fff3c4', 70, 170);
      this.burst(this.player.x, this.player.y, '#ffb347', 40, 130);
    }

    this.updateParticles(dt);
    return events;
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 46 * dt;
      p.vx *= 1 - dt * 1.6;
    }
    this.particles = this.particles.filter((p) => p.life < p.ttl);
  }

  /** Star rating for a finished run: time against par, embers, charting. */
  rating() {
    const timeScore = this.finishTime <= this.level.parSeconds ? 2
      : this.finishTime <= this.level.parSeconds * 1.7 ? 1 : 0;
    const emberScore = this.embersTaken === this.embers.length ? 2
      : this.embersTaken >= this.embers.length / 2 ? 1 : 0;
    const chartScore = this.chartedShare >= 0.55 ? 1 : 0;
    return Math.max(1, Math.min(5, timeScore + emberScore + chartScore));
  }
}
