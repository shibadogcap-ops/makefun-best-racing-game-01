// VELVET APEX — shared tuning constants. Everything the other modules need to
// agree on lives here: canvas size, race format, car stats and the palette.

export const VIEW_W = 1280;
export const VIEW_H = 800;

export const LAPS = 3;
export const CHECKPOINT_COUNT = 8;
export const FIELD_SIZE = 5; // player + 4 rivals

// The circuit's ribbon width in world units; a car is "on track" while its
// centre stays within half of this minus a small margin.
export const TRACK_WIDTH = 96;
export const TRACK_HALF = TRACK_WIDTH / 2;

// Fixed-step simulation rate.
export const STEP = 1 / 120;

// Player-selectable machinery. topSpeed in world units/second, accel in
// units/second^2, gripLat how hard lateral slide is killed (1/s),
// steerMax the peak yaw rate factor, brakeDecel in units/second^2.
export const PLAYER_CARS = [
  {
    id: 'apex-gt',
    name: 'APEX GT',
    tag: 'Balanced',
    colour: '#e8b93c',
    accent: '#1d1d24',
    topSpeed: 340,
    accel: 210,
    brakeDecel: 420,
    gripLat: 7.5,
    steerMax: 2.6,
    hbGrip: 2.4,
    hbYaw: 3.4,
    silhouette: 'coupe',
  },
  {
    id: 'comet-s',
    name: 'COMET S',
    tag: 'Fastest, slides easy',
    colour: '#3fa7ff',
    accent: '#101820',
    topSpeed: 385,
    accel: 195,
    brakeDecel: 380,
    gripLat: 5.6,
    steerMax: 2.35,
    hbGrip: 1.9,
    hbYaw: 3.8,
    silhouette: 'streamline',
  },
  {
    id: 'terra-x',
    name: 'TERRA X',
    tag: 'Planted, a touch slower',
    colour: '#58c472',
    accent: '#14261a',
    topSpeed: 315,
    accel: 225,
    brakeDecel: 460,
    gripLat: 9.5,
    steerMax: 2.9,
    hbGrip: 3.2,
    hbYaw: 3.1,
    silhouette: 'buggy',
  },
];

// The four AI rivals. skill nudges their pace; offset is their preferred
// lane position (negative = left of centreline, positive = right). Lanes
// are spread edge-to-edge so packed cars hold distinct lines instead of
// drawing on top of each other.
export const AI_DRIVERS = [
  { name: 'VEX', colour: '#e04f4f', accent: '#2a0f0f', skill: 1.0, offset: -22, silhouette: 'coupe' },
  { name: 'ONYX', colour: '#9a6bff', accent: '#1c1430', skill: 0.97, offset: 22, silhouette: 'streamline' },
  { name: 'JOLT', colour: '#f2f2f2', accent: '#333', skill: 0.94, offset: -11, silhouette: 'buggy' },
  { name: 'MIRA', colour: '#ff8a3d', accent: '#33200f', skill: 0.9, offset: 11, silhouette: 'coupe' },
];

// Car-select cards on the title screen (canvas coordinates, 1280x800).
export const SELECT_CARDS = [
  { x: 265, y: 300, w: 230, h: 300 },
  { x: 525, y: 300, w: 230, h: 300 },
  { x: 785, y: 300, w: 230, h: 300 },
];

// Palette for the world.
export const PALETTE = {
  grassA: '#3d7a3a',
  grassB: '#357034',
  grassSpeck: '#2c5f2b',
  asphalt: '#3c3f45',
  asphaltEdge: '#2c2f34',
  line: '#e8e4d8',
  kerbRed: '#d8443c',
  kerbWhite: '#f2efe6',
  wall: '#22252b',
  tyre: '#181a1e',
  stand: '#6b5a4a',
  standRoof: '#8a3d3d',
  shadow: 'rgba(0,0,0,0.28)',
};
