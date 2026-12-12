// The Lantern Keeper — entry point.
// Screens: title (choose a level) -> play (walk the maze) -> win (lamp lit).
// Best times persist in localStorage; everything else is per-run.

import { CELL, HUD_HEIGHT, LEVELS, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN, VIEW } from './config.js';
import { SoundBoard } from './audio.js';
import { Input } from './input.js';
import { MAZE_H, MAZE_W, Renderer, ZOOM } from './render.js';
import { stageShot } from './shots.js';
import { World } from './world.js';

const canvas = document.getElementById('game');
const status = document.getElementById('status');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const world = new World();
const renderer = new Renderer(canvas);
const sound = new SoundBoard();
const ui = { paused: false, muted: false, best: loadBest(), showMap: true };
let screen = SCREEN_TITLE;
let seed = Math.floor(Math.random() * 1_000_000) + 1;

function loadBest() {
  try {
    return JSON.parse(localStorage.getItem('lantern-keeper-best') || '{}');
  } catch {
    return {};
  }
}

function saveBest() {
  try {
    localStorage.setItem('lantern-keeper-best', JSON.stringify(ui.best));
  } catch {
    // Private mode: best times simply do not persist.
  }
}

function announce(text) {
  status.textContent = text;
}

function startLevel(levelIndex, nextSeed = seed) {
  seed = nextSeed;
  world.loadLevel(levelIndex, seed);
  sound.emberCount = 0;
  ui.paused = false;
  screen = SCREEN_PLAY;
  world.say(`Find the lighthouse — gather ${world.embers.length} embers on the way`, 3.4);
  announce(`Level ${levelIndex + 1}, ${world.level.name}. Find the lighthouse.`);
}

function onKey(code) {
  sound.ensure();
  if (code === 'KeyM') {
    ui.muted = sound.toggleMute();
    return;
  }
  if (screen === SCREEN_TITLE) {
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
      world.loadLevel(Number(code.slice(-1)) - 1, seed);
      sound.click();
    } else if (code === 'Enter' || code === 'Space') {
      sound.click();
      startLevel(world.levelIndex);
    }
    return;
  }
  if (screen === SCREEN_WIN) {
    if (code === 'Enter' || code === 'Space') {
      const next = world.levelIndex < LEVELS.length - 1 ? world.levelIndex + 1 : world.levelIndex;
      startLevel(next, seed + 1);
    } else if (code === 'KeyR') {
      startLevel(world.levelIndex, seed + 1);
    }
    return;
  }
  // Playing.
  if (code === 'KeyN') ui.showMap = !ui.showMap;
  else if (code === 'KeyP' || code === 'Escape') ui.paused = !ui.paused;
  else if (code === 'KeyR') startLevel(world.levelIndex, seed + 1);
  else if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
    startLevel(Number(code.slice(-1)) - 1);
  }
}

function onClick(x, y) {
  sound.ensure();
  if (screen === SCREEN_TITLE) {
    // Level cards, then anywhere else begins.
    const cardW = 272;
    const gap = 22;
    const startX = MAZE_W / 2 - (cardW * 3 + gap * 2) / 2;
    if (y >= 306 && y <= 454) {
      for (let i = 0; i < 3; i += 1) {
        const cx = startX + i * (cardW + gap);
        if (x >= cx && x <= cx + cardW) {
          if (world.levelIndex === i) startLevel(i);
          else {
            world.loadLevel(i, seed);
            sound.click();
          }
          return;
        }
      }
    }
    startLevel(world.levelIndex);
    return;
  }
  if (screen === SCREEN_WIN) {
    const next = world.levelIndex < LEVELS.length - 1 ? world.levelIndex + 1 : world.levelIndex;
    startLevel(next, seed + 1);
    return;
  }
  if (ui.paused || x >= MAZE_W) return;
  const cam = renderer.camera;
  const cellX = Math.floor((x / ZOOM + cam.x) / CELL);
  const cellY = Math.floor(((y - HUD_HEIGHT) / ZOOM + cam.y) / CELL);
  if (cellX < 0 || cellY < 0 || cellX >= world.maze.cols || cellY >= world.maze.rows) return;
  if (world.walkToCell(cellX, cellY)) sound.click();
  else world.say('No path there through the hedges', 1.8);
}

const input = new Input(canvas, VIEW, { onKey, onClick });

// Screenshot staging: ?shot=title|play|chart|win&seed=N renders one staged
// frame of the real game and holds it still.
const params = new URLSearchParams(location.search);
if (params.has('shot')) {
  const shotSeed = Number(params.get('seed')) || 7;
  screen = stageShot(params.get('shot'), world, shotSeed);
  renderer.draw(world, screen, ui);
} else {
  world.loadLevel(0, seed);
  let last = performance.now();
  let accumulator = 0;
  const STEP = 1 / 120;
  const frame = (nowMs) => {
    const dt = Math.min(0.1, (nowMs - last) / 1000);
    last = nowMs;
    if (screen === SCREEN_PLAY && !ui.paused) {
      accumulator += dt;
      while (accumulator >= STEP) {
        const events = world.step(STEP, input.direction());
        for (const event of events) {
          if (event === 'ember') sound.ember();
          else if (event === 'step' && world.steps % 1 === 0) sound.footstep();
          else if (event === 'win') {
            sound.win();
            screen = SCREEN_WIN;
            const prev = ui.best[world.levelIndex];
            if (!prev || world.finishTime < prev) {
              ui.best[world.levelIndex] = world.finishTime;
              saveBest();
            }
            announce(`The lamp is lit. Time ${Math.round(world.finishTime)} seconds.`);
          }
        }
        accumulator -= STEP;
      }
    } else {
      world.now += dt;
      world.updateParticles(dt);
    }
    renderer.draw(world, screen, ui);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
