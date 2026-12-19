export const VIRTUAL_WIDTH = 480;
export const VIRTUAL_HEIGHT = 270;

export type GamePhase = 'title' | 'playing' | 'paused' | 'voting' | 'gameover';

export type GameMode = 'coop' | 'saboteur';

export type RolePreference = 'random' | 'crew' | 'saboteur';

export type CrewRole = 'crew' | 'saboteur';

export type ToolType = 'welder' | 'wrench' | 'extinguisher' | 'baton';

export type EmoteType = 'flood' | 'fire' | 'power' | 'sos' | 'coffee' | 'sus';

export type CrewLocomotion = 'walk' | 'climb' | 'swim' | 'station' | 'brig';

export type RoomId =
  | 'oxygen_bay'
  | 'gunnery'
  | 'bridge'
  | 'reactor'
  | 'medbay'
  | 'ballast'
  | 'bow_cone';

export type StationType =
  | 'junction'
  | 'oxygen'
  | 'dorsal_turret'
  | 'tool_rack'
  | 'suit_locker'
  | 'helm'
  | 'intercom'
  | 'reactor'
  | 'medbay_pod'
  | 'coffee'
  | 'ventral_turret'
  | 'bilge_pump'
  | 'brig';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface VerletNode {
  x: number;
  y: number;
  ox: number;
  oy: number;
  pinned?: boolean;
}

export interface SuitColorPreset {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  visor: string;
}

export const SUIT_COLORS: SuitColorPreset[] = [
  { id: 'hazard', name: 'Hazard Yellow', primary: '#f59e0b', secondary: '#b45309', visor: '#7dd3fc' },
  { id: 'teal', name: 'Abyssal Teal', primary: '#14b8a6', secondary: '#0f766e', visor: '#bae6fd' },
  { id: 'crimson', name: 'Crimson Rescue', primary: '#ef4444', secondary: '#991b1b', visor: '#fde68a' },
  { id: 'orange', name: 'Neon Orange', primary: '#f97316', secondary: '#c2410c', visor: '#a5f3fc' },
  { id: 'arctic', name: 'Arctic White', primary: '#e2e8f0', secondary: '#94a3b8', visor: '#38bdf8' },
  { id: 'violet', name: 'Deep Violet', primary: '#a855f7', secondary: '#6b21a8', visor: '#f5d0fe' },
];

export interface LobbyConfig {
  playerName: string;
  playerColorId: string;
  mode: GameMode;
  rolePreference: RolePreference;
  aiCount: number; // 2 to 5
  localCoop: boolean; // 2P shared keyboard
  player2Name: string;
  player2ColorId: string;
  lanUrl: string;
  crtEnabled: boolean;
}

export interface RoomData {
  id: RoomId;
  name: string;
  deck: 'upper' | 'lower' | 'nose';
  rect: Rect;
  water: number; // 0..1
  waveHeights: number[]; // 16 spring nodes
  waveVelocities: number[];
  fire: number; // 0..1 intensity
  fireX: number;
  oxygen: number; // 0..100
  lightHealth: number; // 0..1
  flickerTimer: number;
  temp: number; // Celsius
}

export interface BulkheadDoor {
  id: string;
  kind: 'door' | 'hatch';
  roomA: RoomId;
  roomB: RoomId;
  x: number;
  y: number;
  w: number;
  h: number;
  open: boolean;
  openProgress: number; // 0 closed, 1 open
  jammedTimer: number; // seconds jammed by saboteur or impact
  lastToggledBy: string | null;
  waterfallIntensity: number; // 0..1 visual flow
  flowDirection: number; // -1 (B->A), 0, 1 (A->B)
  surgeTimer: number; // 1.5s dramatic gushing surge on door open
  surgeDir: number; // -1 or 1
}

export interface LadderDef {
  id: string;
  x: number;
  topY: number;
  bottomY: number;
  upperRoom: RoomId;
  lowerRoom: RoomId;
  hatchId: string;
}

export interface StationDef {
  id: string;
  type: StationType;
  roomId: RoomId;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  health: number; // 0..100
  sabotageDelayedTimer: number; // for delayed blackout rig
  inUseBy: string | null;
  suitsAvailable?: number;
}

export interface HullBreach {
  id: string;
  roomId: RoomId;
  x: number;
  y: number;
  normalX: number;
  normalY: number;
  severity: number; // 0.3..1.0
  weldProgress: number; // 0..1 (reaches 1 -> sealed)
  age: number;
}

export interface CrewStats {
  breachesWelded: number;
  firesExtinguished: number;
  repairsDone: number;
  monsterDamage: number;
  submergedSeconds: number;
  doorsSlammedOnCrew: number;
  coffeesDrank: number;
  emergenciesCaused: number;
  stunsLanded: number;
}

export interface ActiveEmote {
  type: EmoteType;
  timer: number;
  text: string;
}

export interface CrewInput {
  moveX: number; // -1..1
  moveY: number; // -1..1
  aimX: number; // virtual canvas X
  aimY: number; // virtual canvas Y
  useTool: boolean;
  interactPressed: boolean;
  sonarPressed: boolean;
  sabotagePressed: boolean;
  toolSelect: ToolType | null;
  emote: EmoteType | null;
}

export interface CrewStateSnapshot {
  id: string;
  name: string;
  color: SuitColorPreset;
  isPlayer: boolean;
  playerSlot: 0 | 1 | 2; // 1 = P1, 2 = P2, 0 = Bot/Remote
  role: CrewRole;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  roomId: RoomId;
  locomotion: CrewLocomotion;
  hp: number;
  maxHp: number;
  oxygen: number;
  stamina: number;
  hasDivingSuit: boolean;
  tool: ToolType;
  activeStationId: string | null;
  caffeineTimer: number;
  stunTimer: number;
  sabotageCooldown: number;
  inBrig: boolean;
  alive: boolean;
  emote: ActiveEmote | null;
  stats: CrewStats;
}

export type MonsterType = 'crawler' | 'jelly' | 'leviathan';

export interface MonsterEntity {
  id: string;
  type: MonsterType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  phase: number;
  revealedTimer: number; // revealed by sonar
  latchedRoomId: RoomId | null;
  latchOffsetX: number;
  latchOffsetY: number;
  attackTimer: number;
  telegraphTimer: number;
  hitFlashTimer: number;
  koTimer: number; // >0 while dying animation plays
  alive: boolean;
  // Procedural segments (for Leviathan spine) or Verlet tentacles (for Jelly)
  segments: Vec2[];
  tentacles: VerletNode[][];
  targetAngle: number;
  chargeState: 'prowl' | 'telegraph' | 'charge' | 'retreat';
}

export interface TurretProjectile {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId: string;
  life: number;
  turret: 'dorsal' | 'ventral';
}

export interface SonarWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  color?: 'green' | 'crimson';
}

export interface TrenchObstacle {
  id: string;
  x: number;
  y: number;
  radius: number;
  kind: 'rock' | 'mine';
  hit: boolean;
}

export interface VoteClue {
  speakerName: string;
  speakerColor: string;
  text: string;
}

export interface VoteSession {
  callerId: string;
  callerName: string;
  timeRemaining: number;
  votes: Record<string, string>; // voterId -> targetCrewId | 'skip'
  clues: VoteClue[];
  resolved: boolean;
  resultText: string;
  ejectedId: string | null;
}

export interface BlackBoxAward {
  title: string;
  recipientName: string;
  recipientColor: string;
  detail: string;
}

export interface VoyageSummary {
  outcome: 'victory' | 'crushed' | 'crew_lost' | 'saboteur_win';
  headline: string;
  subtitle: string;
  depthReached: number;
  targetDepth: number;
  elapsedSeconds: number;
  breachesWelded: number;
  monstersSlain: number;
  saboteurName: string | null;
  saboteurCaught: boolean;
  awards: BlackBoxAward[];
  shipLog: string[];
}

export interface HudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  depth: number;
  targetDepth: number;
  distanceProgress: number; // 0..1
  hullIntegrity: number; // 0..100
  powerKw: number; // 0..120
  powerRatio: number; // 0..1
  oxygenAvg: number; // 0..100
  reactorHeat: number; // 0..100
  blackout: boolean;
  localSubmerged: boolean;
  totalFloodRatio: number; // 0..1
  activeBreaches: number;
  activeFires: number;
  monstersNearby: number;
  leviathanActive: boolean;
  leviathanHpRatio: number;
  sonarCooldown: number;
  intercomCooldown: number;
  elapsedSeconds: number;
  localCrew: CrewStateSnapshot | null;
  player2Crew: CrewStateSnapshot | null;
  allCrew: CrewStateSnapshot[];
  alerts: string[];
  voteSession: VoteSession | null;
  summary: VoyageSummary | null;
  muted: boolean;
  crtEnabled: boolean;
  miniSonarOpen: boolean;
  lanConnected: boolean;
  lanPeers: number;
}

export type LanPacket =
  | { type: 'JOIN'; name: string; colorId: string; mode: GameMode }
  | { type: 'LOBBY_UPDATE'; peers: Array<{ id: string; name: string; colorId: string }> }
  | { type: 'INPUT'; crewId: string; input: CrewInput }
  | { type: 'STATE_SNAPSHOT'; tick: number; depth: number; hullIntegrity: number; blackout: boolean }
  | { type: 'EMOTE'; crewId: string; emote: EmoteType }
  | { type: 'VOTE'; voterId: string; targetId: string }
  | { type: 'MISSION_END'; summary: VoyageSummary };
