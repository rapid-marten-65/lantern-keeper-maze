// Maze generation and pathfinding.
//
// The maze is a grid of cells; each cell knows which of its four walls stand.
// Generation is a recursive-backtracker walk (iterative, so big grids are
// safe), then a "braid" pass knocks through a few extra walls so the maze has
// loops to escape down instead of one perfect tree of dead ends.

export const DIR = {
  north: { dx: 0, dy: -1, wall: 'n', opposite: 's' },
  east: { dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  south: { dx: 0, dy: 1, wall: 's', opposite: 'n' },
  west: { dx: -1, dy: 0, wall: 'w', opposite: 'e' },
};
export const DIRECTIONS = [DIR.north, DIR.east, DIR.south, DIR.west];

export function generateMaze(cols, rows, rng, braidChance) {
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : cells[y * cols + x]);

  // Recursive backtracker: carve a spanning tree through the whole grid.
  const stack = [at(0, rows - 1)];
  stack[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const neighbours = DIRECTIONS
      .map((d) => ({ d, cell: at(current.x + d.dx, current.y + d.dy) }))
      .filter(({ cell }) => cell && !cell.visited);
    if (neighbours.length === 0) {
      stack.pop();
      continue;
    }
    const { d, cell } = neighbours[rng.int(neighbours.length)];
    current.walls[d.wall] = false;
    cell.walls[d.opposite] = false;
    cell.visited = true;
    stack.push(cell);
  }

  // Braid: open a few dead ends into loops so a wrong turn is not a trap.
  for (const cell of cells) {
    const standing = DIRECTIONS.filter((d) => cell.walls[d.wall] && at(cell.x + d.dx, cell.y + d.dy));
    const degree = DIRECTIONS.filter((d) => !cell.walls[d.wall]).length;
    if (degree === 1 && standing.length > 0 && rng.next() < braidChance * 4) {
      const d = standing[rng.int(standing.length)];
      cell.walls[d.wall] = false;
      at(cell.x + d.dx, cell.y + d.dy).walls[d.opposite] = false;
    }
  }
  for (const cell of cells) delete cell.visited;
  return { cols, rows, cells, at };
}

/** Breadth-first distances (in cells) from a start cell to everywhere. */
export function distanceField(maze, startX, startY) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [[startX, startY]];
  dist[startY * maze.cols + startX] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const [x, y] = queue[head];
    const cell = maze.at(x, y);
    for (const d of DIRECTIONS) {
      if (cell.walls[d.wall]) continue;
      const nx = x + d.dx;
      const ny = y + d.dy;
      if (dist[ny * maze.cols + nx] !== -1) continue;
      dist[ny * maze.cols + nx] = dist[y * maze.cols + x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

/** Shortest cell path from (sx, sy) to (tx, ty), inclusive, or null. */
export function findPath(maze, sx, sy, tx, ty) {
  if (sx === tx && sy === ty) return [{ x: sx, y: sy }];
  const prev = new Map();
  const seen = new Set([sy * maze.cols + sx]);
  const queue = [[sx, sy]];
  for (let head = 0; head < queue.length; head += 1) {
    const [x, y] = queue[head];
    const cell = maze.at(x, y);
    for (const d of DIRECTIONS) {
      if (cell.walls[d.wall]) continue;
      const nx = x + d.dx;
      const ny = y + d.dy;
      const key = ny * maze.cols + nx;
      if (seen.has(key)) continue;
      seen.add(key);
      prev.set(key, y * maze.cols + x);
      if (nx === tx && ny === ty) {
        const path = [{ x: tx, y: ty }];
        let k = key;
        while (prev.has(k)) {
          k = prev.get(k);
          path.push({ x: k % maze.cols, y: Math.floor(k / maze.cols) });
        }
        return path.reverse();
      }
      queue.push([nx, ny]);
    }
  }
  return null;
}

/**
 * Scatter embers on cells that reward detours: prefer dead ends and cells far
 * from the start-to-exit route, never on the start or the lighthouse cell.
 */
export function scatterEmbers(maze, rng, count, start, exit) {
  const fromStart = distanceField(maze, start.x, start.y);
  const fromExit = distanceField(maze, exit.x, exit.y);
  const direct = fromStart[exit.y * maze.cols + exit.x];
  const scored = maze.cells
    .filter((c) => !(c.x === start.x && c.y === start.y) && !(c.x === exit.x && c.y === exit.y))
    .map((c) => {
      const degree = DIRECTIONS.filter((d) => !c.walls[d.wall]).length;
      const detour = fromStart[c.y * maze.cols + c.x] + fromExit[c.y * maze.cols + c.x] - direct;
      return { cell: c, score: detour + (degree === 1 ? 9 : 0) + rng.range(0, 7) };
    })
    .sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const { cell } of scored) {
    if (chosen.length >= count) break;
    if (chosen.some((c) => Math.abs(c.x - cell.x) + Math.abs(c.y - cell.y) < 3)) continue;
    chosen.push(cell);
  }
  return chosen.map((c, i) => ({ id: i, cellX: c.x, cellY: c.y, taken: false, phase: rng.range(0, Math.PI * 2) }));
}
