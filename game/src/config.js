// The Lantern Keeper — a night-island maze game.
// You are the keeper of a small lighthouse that has gone dark. Cross the hedge
// maze by lantern light, gather the scattered embers, and relight the lamp.
// The map at your side only fills in where your light has actually been.

export const VIEW = { width: 1280, height: 720 };
export const PANEL_WIDTH = 308; // right-hand journal panel: minimap + run stats
export const HUD_HEIGHT = 58; // top strip over the maze: level name + counters

export const CELL = 44; // world pixels per maze cell
export const WALL = 10; // hedge thickness drawn around a cell edge
export const PLAYER_RADIUS = 11;
export const WALK_SPEED = 168; // world px per second
export const SPRINT_SPEED = 252;
export const LIGHT_RADIUS = 252; // lantern reach, in world px
export const SIGHT_CELLS = 4; // cells the keeper can chart around herself

export const LEVELS = [
  {
    name: 'Harbor Hedge',
    subtitle: 'A short walk from the jetty',
    cols: 19,
    rows: 13,
    embers: 8,
    parSeconds: 75,
    braid: 0.1,
  },
  {
    name: 'Pinewood Deep',
    subtitle: 'The trees lean in after dark',
    cols: 25,
    rows: 17,
    embers: 12,
    parSeconds: 140,
    braid: 0.08,
  },
  {
    name: 'The Long Night',
    subtitle: 'Every hedge looks the same at 3 a.m.',
    cols: 31,
    rows: 21,
    embers: 16,
    parSeconds: 220,
    braid: 0.06,
  },
];

export const PALETTE = {
  night: '#0a1226',
  nightDeep: '#060b1a',
  floor: '#1d2b45',
  floorAlt: '#223350',
  floorSeen: '#16223a',
  hedge: '#123524',
  hedgeLit: '#1e5c3a',
  hedgeEdge: '#2e7d4f',
  parchment: '#e8d9b0',
  parchmentDim: '#b8a67e',
  ink: '#2a2118',
  ember: '#ffb347',
  emberCore: '#ffe9b8',
  lantern: '#ffd98a',
  scarf: '#c8433c',
  coat: '#31517d',
  beacon: '#fff3c4',
  panel: '#101a30',
  panelEdge: '#2b3d63',
};

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_WIN = 'win';
