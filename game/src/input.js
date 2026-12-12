// Keyboard and mouse. Keys give a held direction; a click on the maze asks
// the keeper to walk there by the shortest hedge path (see World.walkToCell).

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export class Input {
  constructor(canvas, view, handlers) {
    this.keys = new Set();
    this.handlers = handlers;
    window.addEventListener('keydown', (event) => {
      if (KEY_DIRS[event.code] || event.code === 'Space') event.preventDefault();
      if (!event.repeat) {
        this.keys.add(event.code);
        handlers.onKey(event.code);
      }
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointerdown', (event) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * view.width;
      const y = ((event.clientY - rect.top) / rect.height) * view.height;
      handlers.onClick(x, y);
    });
  }

  direction() {
    let x = 0;
    let y = 0;
    for (const code of this.keys) {
      const dir = KEY_DIRS[code];
      if (dir) {
        x += dir[0];
        y += dir[1];
      }
    }
    return {
      x: Math.max(-1, Math.min(1, x)),
      y: Math.max(-1, Math.min(1, y)),
      sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
    };
  }
}
