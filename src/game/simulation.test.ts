import test from 'node:test';
import assert from 'node:assert/strict';
import {
  castLightCone,
  createVerletChain,
  intersectRaySegment,
  solveTwoBoneIK,
  stepVerletChain,
} from './math';
import { Submarine } from './sub/Submarine';
import { computeBlackBoxAwards, GameEngine } from './GameEngine';
import { CrewMember } from './entities/CrewMember';
import { AbyssalWorld } from './ocean/AbyssalWorld';
import { LobbyConfig, SUIT_COLORS } from './types';

test('2-bone IK solver respects bone length reach and computes valid joint', () => {
  const root = { x: 0, y: 0 };
  const target = { x: 6, y: 0 };
  const ik = solveTwoBoneIK(root, target, 5, 5, 1);
  const d1 = Math.hypot(ik.joint.x - root.x, ik.joint.y - root.y);
  const d2 = Math.hypot(ik.end.x - ik.joint.x, ik.end.y - ik.joint.y);
  assert.ok(Math.abs(d1 - 5) < 0.05, `Upper bone length should be ~5, got ${d1}`);
  assert.ok(Math.abs(d2 - 5) < 0.05, `Lower bone length should be ~5, got ${d2}`);
  assert.ok(Math.abs(ik.end.x - 6) < 0.05 && Math.abs(ik.end.y) < 0.05);
});

test('Verlet chain maintains pinned anchor and settles under gravity', () => {
  const chain = createVerletChain(10, 10, 5, 4, true, false);
  for (let i = 0; i < 30; i++) {
    stepVerletChain(chain, 4, 1 / 60, 120, 0.92, 4);
  }
  assert.equal(chain[0].x, 10);
  assert.equal(chain[0].y, 10);
  assert.ok(chain[4].y > chain[0].y + 10, 'Bottom node should hang below anchor');
});

test('2D ray-segment intersection and light cone cast are blocked by closed walls', () => {
  const wall = { x1: 50, y1: 0, x2: 50, y2: 100 };
  const hit = intersectRaySegment(10, 50, 1, 0, wall, 100);
  assert.ok(hit !== null && Math.abs(hit - 40) < 0.01);

  const cone = castLightCone(10, 50, 0, 0.2, 100, [wall], 8);
  for (let i = 1; i < cone.length; i++) {
    assert.ok(cone[i].x <= 50.05, `Ray should be blocked by wall at x=50, got ${cone[i].x}`);
  }
});

test('Submarine hull breach floods room and open bulkhead equalizes water while closed door traps water', () => {
  const sub = new Submarine();
  // Close door_u1 between oxygen_bay and gunnery, also close hatch_1
  sub.getDoorById('door_u1')!.open = false;
  sub.getDoorById('door_u1')!.openProgress = 0;
  sub.getDoorById('hatch_1')!.open = false;
  sub.getDoorById('hatch_1')!.openProgress = 0;
  // Disable bilge pump so water stays pure for assertion
  sub.getStation('bilge_pump').health = 0;

  sub.spawnBreach('oxygen_bay', 1.0);
  for (let i = 0; i < 120; i++) sub.step(1 / 60, false);

  assert.ok(sub.rooms.oxygen_bay.water > 0.05, 'Breach should flood oxygen_bay');
  assert.equal(sub.rooms.gunnery.water, 0, 'Closed bulkhead door must trap water inside oxygen_bay');

  // Now open door_u1 -> water should surge into gunnery!
  sub.getDoorById('door_u1')!.open = true;
  sub.getDoorById('door_u1')!.openProgress = 1;
  for (let i = 0; i < 60; i++) sub.step(1 / 60, false);

  assert.ok(sub.rooms.gunnery.water > 0.01, 'Opening bulkhead door should equalize water into gunnery');
});

test('Opening bulkhead door between flooded and dry rooms triggers 1.5s waterfall surge and push event', () => {
  const sub = new Submarine();
  const door = sub.getDoorById('door_u1')!;
  door.open = false;
  door.openProgress = 0;
  sub.rooms.oxygen_bay.water = 0.65;
  sub.rooms.gunnery.water = 0;

  const res = sub.toggleDoor('door_u1', 'p1');
  assert.equal(res.toggled, true);
  assert.equal(res.triggeredSurge, true, 'Opening flooded bulkhead into dry room should trigger waterfall surge');
  assert.equal(door.surgeTimer, 1.5, 'Surge timer should start at 1.5s');
  assert.equal(door.surgeDir, 1, 'Water should surge right into gunnery');

  // Open progress crosses 0.25 -> emits a strong WaterPushEvent shoving crew toward gunnery
  door.openProgress = 0.5;
  sub.step(1 / 60, false);
  assert.ok(sub.waterPushEvents.length > 0, 'Active surge must emit WaterPushEvent');
  assert.ok(sub.waterPushEvents[0].dirX > 0 && sub.waterPushEvents[0].strength > 0, 'Push direction should shove crew toward dry room');
});

test('Submarine open floor hatch pours water from upper deck into lower deck', () => {
  const sub = new Submarine();
  sub.getStation('bilge_pump').health = 0;
  sub.rooms.oxygen_bay.water = 0.6;
  sub.rooms.reactor.water = 0;
  sub.getDoorById('hatch_1')!.open = true;
  sub.getDoorById('hatch_1')!.openProgress = 1;

  for (let i = 0; i < 60; i++) sub.step(1 / 60, false);
  assert.ok(sub.rooms.reactor.water > 0.1, 'Upper room water must cascade down open hatch into reactor');
  assert.ok(sub.rooms.oxygen_bay.water < 0.55, 'Upper room water must drain downward');
});

test('Abyssal Leviathan spawns with 14 IK segments and supports crimson warning sonar wave', () => {
  const sub = new Submarine();
  const ocean = new AbyssalWorld();
  const leviathan = ocean.spawnMonster('leviathan', sub);
  assert.equal(leviathan.segments.length, 14, 'Leviathan must have 14 procedural IK segments');

  ocean.emitSonarPing(sub, 'crimson');
  assert.equal(ocean.sonarWaves.length, 1);
  assert.equal(ocean.sonarWaves[0].color, 'crimson');
});

test('Submarine reactor damage triggers blackout and crew survives opening seconds without input', () => {
  const config: LobbyConfig = {
    playerName: 'Tester',
    playerColorId: 'hazard',
    mode: 'coop',
    rolePreference: 'crew',
    aiCount: 3,
    localCoop: false,
    player2Name: 'P2',
    player2ColorId: 'teal',
    lanUrl: '',
    crtEnabled: false,
  };
  const engine = new GameEngine(config, () => {});
  engine.startMission();

  // Survive opening 5 seconds with zero player input
  for (let i = 0; i < 300; i++) {
    engine.stepSimulation(1 / 60);
  }
  assert.equal(engine.phase, 'playing');
  assert.ok(engine.sub.hullIntegrity > 80);

  // Break junction box -> triggers blackout
  engine.sub.getStation('junction').health = 10;
  for (let i = 0; i < 30; i++) {
    engine.stepSimulation(1 / 60);
  }
  assert.equal(engine.sub.blackout, true);
});

test('Black Box Awards assign dynamic comedy commendations accurately', () => {
  const a = new CrewMember('a', 'Ripley', SUIT_COLORS[0], 100, 132, true, 1);
  const b = new CrewMember('b', 'Nemo', SUIT_COLORS[1], 140, 132, false, 0);
  a.stats.breachesWelded = 5;
  a.stats.coffeesDrank = 4;
  b.stats.submergedSeconds = 42;
  b.stats.doorsSlammedOnCrew = 3;

  const awards = computeBlackBoxAwards([a, b]);
  assert.ok(awards.some((w) => w.title === 'Flex-Tape Legend' && w.recipientName === 'Ripley'));
  assert.ok(awards.some((w) => w.title === 'Aquaman' && w.recipientName === 'Nemo'));
  assert.ok(awards.some((w) => w.title === 'Door Slammer' && w.recipientName === 'Nemo'));
  assert.ok(awards.some((w) => w.title === 'Espresso Overlord' && w.recipientName === 'Ripley'));
});
