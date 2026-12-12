// Screenshot scenes behind ?shot=title|play|chart|win&seed=N.
// Each scene plays the real game forward with an autopilot that walks hedge
// paths (detouring for embers), so every frame is a moment a player could
// actually reach, and the same seed always stages the same frame.

import { CELL, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './config.js';
import { findPath } from './maze.js';

const STEP = 1 / 60;

/** Walk the keeper along a cell path at sprint, stepping the real world. */
function walkPath(world, path, maxSeconds = 240) {
  if (!path || path.length < 2) return;
  world.path = path.slice(1).map((c) => ({ x: (c.x + 0.5) * CELL, y: (c.y + 0.5) * CELL }));
  let guard = maxSeconds / STEP;
  while (world.path && guard > 0 && !world.finished) {
    world.step(STEP, { x: 0, y: 0, sprint: true });
    guard -= 1;
  }
  world.path = null;
}

function walkTo(world, cellX, cellY) {
  walkPath(world, findPath(world.maze, world.cellX, world.cellY, cellX, cellY));
}

/** Route via the nearest few embers, then on toward the lighthouse. */
function tourEmbers(world, howMany) {
  for (let n = 0; n < howMany; n += 1) {
    const remaining = world.embers.filter((e) => !e.taken);
    if (remaining.length === 0) break;
    let best = null;
    let bestLength = Infinity;
    for (const ember of remaining) {
      const path = findPath(world.maze, world.cellX, world.cellY, ember.cellX, ember.cellY);
      if (path && path.length < bestLength) {
        bestLength = path.length;
        best = ember;
      }
    }
    if (!best) break;
    walkTo(world, best.cellX, best.cellY);
  }
}

/** Walk part of the way to the lighthouse and stop mid-maze, lantern lit. */
function walkTowardExit(world, fraction) {
  const path = findPath(world.maze, world.cellX, world.cellY, world.exit.x, world.exit.y);
  if (!path) return;
  const stop = Math.max(2, Math.floor(path.length * fraction));
  walkPath(world, path.slice(0, stop));
}

export function stageShot(name, world, seed) {
  if (name === 'play') {
    world.loadLevel(1, seed);
    tourEmbers(world, 3);
    walkTowardExit(world, 0.45);
    world.say('Ember gathered — 3 of 12', 30);
    return SCREEN_PLAY;
  }
  if (name === 'chart') {
    world.loadLevel(2, seed);
    tourEmbers(world, 5);
    walkTowardExit(world, 0.72);
    return SCREEN_PLAY;
  }
  if (name === 'win') {
    world.loadLevel(0, seed);
    tourEmbers(world, 5);
    walkTo(world, world.exit.x, world.exit.y);
    // Let the beam sweep to a handsome angle and the sparks settle.
    for (let i = 0; i < 150; i += 1) world.step(STEP, { x: 0, y: 0, sprint: false });
    return SCREEN_WIN;
  }
  // Title: the fresh first maze behind the lettering, lantern lit at the
  // jetty, journal map still almost blank.
  world.loadLevel(0, seed);
  return SCREEN_TITLE;
}
