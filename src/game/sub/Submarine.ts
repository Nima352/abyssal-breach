import { clamp, damp } from '../math';
import {
  BulkheadDoor,
  HullBreach,
  LadderDef,
  RoomData,
  RoomId,
  Segment,
  StationDef,
} from '../types';

export const SUB_LEFT = 64;
export const SUB_RIGHT = 394;
export const SUB_BOW_TIP = 428;
export const SUB_TAIL_TIP = 44;
export const SUB_TOP = 74;
export const SUB_BOTTOM = 196;

export const UPPER_CEILING = 82;
export const UPPER_FLOOR = 132;
export const LOWER_CEILING = 138;
export const LOWER_FLOOR = 188;

const WAVE_NODES = 16;

export interface WaterPushEvent {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  strength: number;
  roomId: RoomId;
}

export class Submarine {
  public rooms: Record<RoomId, RoomData>;
  public doors: BulkheadDoor[];
  public ladders: LadderDef[];
  public stations: StationDef[];
  public breaches: HullBreach[] = [];

  // Submarine physics & systems
  public depth = 1200; // meters (start 1200m, target 3200m, crush 3550m)
  public targetDepth = 3200;
  public crushDepth = 3550;
  public voyageProgress = 0; // 0..1 (~180s voyage)
  public forwardSpeed = 1.0; // throttle 0.4..1.6
  public verticalOffset = 0; // -26..+26 visual vertical swim offset in ocean
  public verticalVelocity = 0;
  public helmThrustY = 0; // -1..1 player steering
  public pitchAngle = 0; // radians (subtle tilt when flooded or steering)
  public recoilX = 0; // punchy exterior turret recoil offset
  public recoilY = 0;
  public floodlightSweep = 0; // subtle sweeping bow floodlight pitch
  public propellerPhase = 0;
  public sonarDishAngle = 0;

  // Core ship telemetry
  public hullIntegrity = 100;
  public powerKw = 105;
  public maxPowerKw = 120;
  public reactorHeat = 22; // 0..100 (>= 88 triggers fire / blackout)
  public blackout = false;
  public blackoutRecoveryTimer = 0;
  public oxygenAvg = 98;
  public totalFloodRatio = 0;

  // Counters & events
  private breachIdCounter = 1;
  public waterPushEvents: WaterPushEvent[] = [];
  public sonarPingRequested = false;
  public emergencyBeaconPhase = 0;

  // Cached exterior turret anchor positions (in sub local coords)
  public readonly dorsalTurretAnchor = { x: 228, y: 72 };
  public readonly ventralTurretAnchor = { x: 238, y: 198 };
  public dorsalTurretAngle = -Math.PI * 0.5;
  public ventralTurretAngle = Math.PI * 0.5;

  constructor() {
    this.rooms = this.createRooms();
    this.doors = this.createDoors();
    this.ladders = this.createLadders();
    this.stations = this.createStations();
  }

  public reset(): void {
    this.rooms = this.createRooms();
    this.doors = this.createDoors();
    this.ladders = this.createLadders();
    this.stations = this.createStations();
    this.breaches = [];
    this.depth = 1200;
    this.voyageProgress = 0;
    this.forwardSpeed = 1.0;
    this.verticalOffset = 0;
    this.verticalVelocity = 0;
    this.helmThrustY = 0;
    this.pitchAngle = 0;
    this.recoilX = 0;
    this.recoilY = 0;
    this.floodlightSweep = 0;
    this.hullIntegrity = 100;
    this.powerKw = 108;
    this.reactorHeat = 22;
    this.blackout = false;
    this.blackoutRecoveryTimer = 0;
    this.oxygenAvg = 98;
    this.totalFloodRatio = 0;
    this.waterPushEvents = [];
    this.dorsalTurretAngle = -Math.PI * 0.5;
    this.ventralTurretAngle = Math.PI * 0.5;
  }

  private makeRoom(
    id: RoomId,
    name: string,
    deck: 'upper' | 'lower' | 'nose',
    x: number,
    y: number,
    w: number,
    h: number
  ): RoomData {
    return {
      id,
      name,
      deck,
      rect: { x, y, w, h },
      water: 0,
      waveHeights: new Array(WAVE_NODES).fill(0),
      waveVelocities: new Array(WAVE_NODES).fill(0),
      fire: 0,
      fireX: x + w * 0.5,
      oxygen: 99,
      lightHealth: 1,
      flickerTimer: 0,
      temp: 21,
    };
  }

  private createRooms(): Record<RoomId, RoomData> {
    return {
      oxygen_bay: this.makeRoom('oxygen_bay', 'O2 & JUNCTION', 'upper', 64, UPPER_CEILING, 106, 50),
      gunnery: this.makeRoom('gunnery', 'GUNNERY & ARMORY', 'upper', 174, UPPER_CEILING, 110, 50),
      bridge: this.makeRoom('bridge', 'COMMAND BRIDGE', 'upper', 288, UPPER_CEILING, 106, 50),
      reactor: this.makeRoom('reactor', 'REACTOR CORE', 'lower', 64, LOWER_CEILING, 106, 50),
      medbay: this.makeRoom('medbay', 'MEDBAY & LOUNGE', 'lower', 174, LOWER_CEILING, 110, 50),
      ballast: this.makeRoom('ballast', 'BALLAST & PUMPS', 'lower', 288, LOWER_CEILING, 106, 50),
      bow_cone: this.makeRoom('bow_cone', 'BOW SONAR DOME', 'nose', 394, 100, 34, 70),
    };
  }

  private createDoors(): BulkheadDoor[] {
    return [
      {
        id: 'door_u1',
        kind: 'door',
        roomA: 'oxygen_bay',
        roomB: 'gunnery',
        x: 170,
        y: UPPER_CEILING + 10,
        w: 4,
        h: 40,
        open: true,
        openProgress: 1,
        jammedTimer: 0,
        lastToggledBy: null,
        waterfallIntensity: 0,
        flowDirection: 0,
        surgeTimer: 0,
        surgeDir: 0,
      },
      {
        id: 'door_u2',
        kind: 'door',
        roomA: 'gunnery',
        roomB: 'bridge',
        x: 284,
        y: UPPER_CEILING + 10,
        w: 4,
        h: 40,
        open: true,
        openProgress: 1,
        jammedTimer: 0,
        lastToggledBy: null,
        waterfallIntensity: 0,
        flowDirection: 0,
        surgeTimer: 0,
        surgeDir: 0,
      },
      {
        id: 'door_l1',
        kind: 'door',
        roomA: 'reactor',
        roomB: 'medbay',
        x: 170,
        y: LOWER_CEILING + 10,
        w: 4,
        h: 40,
        open: true,
        openProgress: 1,
        jammedTimer: 0,
        lastToggledBy: null,
        waterfallIntensity: 0,
        flowDirection: 0,
        surgeTimer: 0,
        surgeDir: 0,
      },
      {
        id: 'door_l2',
        kind: 'door',
        roomA: 'medbay',
        roomB: 'ballast',
        x: 284,
        y: LOWER_CEILING + 10,
        w: 4,
        h: 40,
        open: true,
        openProgress: 1,
        jammedTimer: 0,
        lastToggledBy: null,
        waterfallIntensity: 0,
        flowDirection: 0,
        surgeTimer: 0,
        surgeDir: 0,
      },
      {
        id: 'hatch_1',
        kind: 'hatch',
        roomA: 'oxygen_bay',
        roomB: 'reactor',
        x: 145,
        y: UPPER_FLOOR,
        w: 18,
        h: 6,
        open: true,
        openProgress: 1,
        jammedTimer: 0,
        lastToggledBy: null,
        waterfallIntensity: 0,
        flowDirection: 0,
        surgeTimer: 0,
        surgeDir: 0,
      },
      {
        id: 'hatch_2',
        kind: 'hatch',
        roomA: 'bridge',
        roomB: 'ballast',
        x: 295,
        y: UPPER_FLOOR,
        w: 18,
        h: 6,
        open: true,
        openProgress: 1,
        jammedTimer: 0,
        lastToggledBy: null,
        waterfallIntensity: 0,
        flowDirection: 0,
        surgeTimer: 0,
        surgeDir: 0,
      },
    ];
  }

  private createLadders(): LadderDef[] {
    return [
      {
        id: 'ladder_1',
        x: 154,
        topY: UPPER_CEILING + 8,
        bottomY: LOWER_FLOOR,
        upperRoom: 'oxygen_bay',
        lowerRoom: 'reactor',
        hatchId: 'hatch_1',
      },
      {
        id: 'ladder_2',
        x: 304,
        topY: UPPER_CEILING + 8,
        bottomY: LOWER_FLOOR,
        upperRoom: 'bridge',
        lowerRoom: 'ballast',
        hatchId: 'hatch_2',
      },
    ];
  }

  private createStations(): StationDef[] {
    return [
      // Upper-Left: O2 & Junction
      { id: 'st_junction', type: 'junction', roomId: 'oxygen_bay', x: 82, y: UPPER_FLOOR - 22, w: 18, h: 22, label: 'JUNCTION', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
      { id: 'st_oxygen', type: 'oxygen', roomId: 'oxygen_bay', x: 118, y: UPPER_FLOOR - 24, w: 18, h: 24, label: 'O2 GEN', health: 100, sabotageDelayedTimer: 0, inUseBy: null },

      // Upper-Center: Gunnery & Armory
      { id: 'st_dorsal', type: 'dorsal_turret', roomId: 'gunnery', x: 194, y: UPPER_FLOOR - 24, w: 18, h: 24, label: 'TOP GUN', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
      { id: 'st_tools', type: 'tool_rack', roomId: 'gunnery', x: 225, y: UPPER_FLOOR - 20, w: 20, h: 20, label: 'TOOLS', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
      { id: 'st_suits', type: 'suit_locker', roomId: 'gunnery', x: 256, y: UPPER_FLOOR - 26, w: 20, h: 26, label: 'SUITS', health: 100, sabotageDelayedTimer: 0, inUseBy: null, suitsAvailable: 3 },

      // Upper-Right: Command Bridge
      { id: 'st_intercom', type: 'intercom', roomId: 'bridge', x: 325, y: UPPER_FLOOR - 18, w: 14, h: 18, label: 'VOTE', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
      { id: 'st_helm', type: 'helm', roomId: 'bridge', x: 356, y: UPPER_FLOOR - 22, w: 22, h: 22, label: 'HELM', health: 100, sabotageDelayedTimer: 0, inUseBy: null },

      // Lower-Left: Reactor Core
      { id: 'st_reactor', type: 'reactor', roomId: 'reactor', x: 92, y: LOWER_FLOOR - 32, w: 30, h: 32, label: 'REACTOR', health: 100, sabotageDelayedTimer: 0, inUseBy: null },

      // Lower-Center: Medbay & Lounge
      { id: 'st_medbay', type: 'medbay_pod', roomId: 'medbay', x: 185, y: LOWER_FLOOR - 26, w: 18, h: 26, label: 'MEDPOD', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
      { id: 'st_coffee', type: 'coffee', roomId: 'medbay', x: 213, y: LOWER_FLOOR - 18, w: 14, h: 18, label: 'COFFEE', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
      { id: 'st_ventral', type: 'ventral_turret', roomId: 'medbay', x: 237, y: LOWER_FLOOR - 24, w: 18, h: 24, label: 'BTM GUN', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
      { id: 'st_brig', type: 'brig', roomId: 'medbay', x: 263, y: LOWER_FLOOR - 28, w: 16, h: 28, label: 'BRIG', health: 100, sabotageDelayedTimer: 0, inUseBy: null },

      // Lower-Right: Ballast & Pump Room
      { id: 'st_bilge', type: 'bilge_pump', roomId: 'ballast', x: 344, y: LOWER_FLOOR - 24, w: 24, h: 24, label: 'PUMP', health: 100, sabotageDelayedTimer: 0, inUseBy: null },
    ];
  }

  public getInteriorRoomIds(): RoomId[] {
    return ['oxygen_bay', 'gunnery', 'bridge', 'reactor', 'medbay', 'ballast'];
  }

  public getRoomAt(x: number, y: number): RoomId {
    const ids = this.getInteriorRoomIds();
    for (const id of ids) {
      const r = this.rooms[id].rect;
      if (x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4) {
        return id;
      }
    }
    return y < LOWER_CEILING ? 'gunnery' : 'medbay';
  }

  public getStation(type: StationDef['type']): StationDef {
    return this.stations.find((s) => s.type === type)!;
  }

  public getStationById(id: string): StationDef | undefined {
    return this.stations.find((s) => s.id === id);
  }

  public getDoorById(id: string): BulkheadDoor | undefined {
    return this.doors.find((d) => d.id === id);
  }

  /**
   * Create a hull breach on an exterior wall of the specified room.
   */
  public spawnBreach(roomId: RoomId, severity = 0.75, customX?: number, customY?: number): HullBreach {
    const room = this.rooms[roomId];
    const r = room.rect;
    let x = customX ?? r.x + 18 + Math.random() * (r.w - 36);
    let y = customY ?? (room.deck === 'upper' ? r.y + 4 : r.y + r.h - 6);
    let normalX = 0;
    let normalY = room.deck === 'upper' ? 1 : -1;

    if (roomId === 'oxygen_bay' || roomId === 'reactor') {
      if (customX === undefined && Math.random() < 0.35) {
        x = r.x + 2;
        y = r.y + 12 + Math.random() * (r.h - 24);
        normalX = 1;
        normalY = 0;
      }
    } else if (roomId === 'bridge' || roomId === 'ballast') {
      if (customX === undefined && Math.random() < 0.35) {
        x = r.x + r.w - 2;
        y = r.y + 12 + Math.random() * (r.h - 24);
        normalX = -1;
        normalY = 0;
      }
    }

    // Clamp inside room walls
    x = clamp(x, r.x + 2, r.x + r.w - 2);
    y = clamp(y, r.y + 3, r.y + r.h - 4);

    // Avoid overlapping existing breach
    const existing = this.breaches.find(
      (b) => b.roomId === roomId && Math.hypot(b.x - x, b.y - y) < 16
    );
    if (existing) {
      existing.severity = clamp(existing.severity + 0.25, 0.4, 1.0);
      existing.weldProgress = Math.max(0, existing.weldProgress - 0.3);
      return existing;
    }

    const breach: HullBreach = {
      id: `breach_${this.breachIdCounter++}`,
      roomId,
      x,
      y,
      normalX,
      normalY,
      severity: clamp(severity, 0.35, 1.0),
      weldProgress: 0,
      age: 0,
    };
    this.breaches.push(breach);
    this.splashRoomWave(roomId, x, 2.4);
    return breach;
  }

  public startFire(roomId: RoomId, intensity = 0.45, fireX?: number): void {
    const room = this.rooms[roomId];
    if (room.water > 0.35) return; // wet room won't ignite
    room.fire = clamp(Math.max(room.fire, intensity), 0, 1);
    if (fireX !== undefined) {
      room.fireX = clamp(fireX, room.rect.x + 12, room.rect.x + room.rect.w - 12);
    }
  }

  public splashRoomWave(roomId: RoomId, worldX: number, velocity: number): void {
    const room = this.rooms[roomId];
    if (!room || room.water < 0.03) return;
    const rel = clamp((worldX - room.rect.x) / room.rect.w, 0, 1);
    const idx = Math.min(WAVE_NODES - 1, Math.max(0, Math.round(rel * (WAVE_NODES - 1))));
    room.waveVelocities[idx] += velocity;
    if (idx > 0) room.waveVelocities[idx - 1] += velocity * 0.5;
    if (idx < WAVE_NODES - 1) room.waveVelocities[idx + 1] += velocity * 0.5;
  }

  public getWaterSurfaceY(roomId: RoomId, worldX?: number): number {
    const room = this.rooms[roomId];
    const baseSurface = room.rect.y + room.rect.h * (1 - room.water);
    if (worldX === undefined || room.water <= 0.01) return baseSurface;
    const rel = clamp((worldX - room.rect.x) / room.rect.w, 0, 1);
    const fIdx = rel * (WAVE_NODES - 1);
    const i0 = Math.floor(fIdx);
    const i1 = Math.min(WAVE_NODES - 1, i0 + 1);
    const frac = fIdx - i0;
    const wave = room.waveHeights[i0] * (1 - frac) + room.waveHeights[i1] * frac;
    return clamp(baseSurface + wave, room.rect.y + 1, room.rect.y + room.rect.h);
  }

  public toggleDoor(
    doorId: string,
    actorId: string | null
  ): { toggled: boolean; jammed: boolean; triggeredSurge: boolean } {
    const door = this.getDoorById(doorId);
    if (!door) return { toggled: false, jammed: false, triggeredSurge: false };
    if (door.jammedTimer > 0) {
      return { toggled: false, jammed: true, triggeredSurge: false };
    }
    door.open = !door.open;
    door.lastToggledBy = actorId;
    let triggeredSurge = false;
    if (door.open && door.kind === 'door') {
      const diff = this.rooms[door.roomA].water - this.rooms[door.roomB].water;
      if (Math.abs(diff) > 0.18) {
        door.surgeTimer = 1.5;
        door.surgeDir = diff > 0 ? 1 : -1;
        door.waterfallIntensity = clamp(Math.abs(diff) * 2.4, 0.55, 1);
        door.flowDirection = door.surgeDir;
        triggeredSurge = true;
      }
    }
    return { toggled: true, jammed: false, triggeredSurge };
  }

  /**
   * Solid wall & closed door segments for real-time 2D raycasted lighting shadows.
   */
  public getShadowSegments(): Segment[] {
    const segs: Segment[] = [
      // Outer hull bounds
      { x1: SUB_LEFT, y1: UPPER_CEILING, x2: SUB_RIGHT, y2: UPPER_CEILING },
      { x1: SUB_LEFT, y1: LOWER_FLOOR, x2: SUB_RIGHT, y2: LOWER_FLOOR },
      { x1: SUB_LEFT, y1: UPPER_CEILING, x2: SUB_LEFT, y2: LOWER_FLOOR },
      { x1: SUB_RIGHT, y1: UPPER_CEILING, x2: SUB_RIGHT, y2: LOWER_FLOOR },
      // Mid-deck floor with gaps for hatches
      { x1: SUB_LEFT, y1: UPPER_FLOOR + 3, x2: 145, y2: UPPER_FLOOR + 3 },
      { x1: 163, y1: UPPER_FLOOR + 3, x2: 295, y2: UPPER_FLOOR + 3 },
      { x1: 313, y1: UPPER_FLOOR + 3, x2: SUB_RIGHT, y2: UPPER_FLOOR + 3 },
      // Door lintels (10px walls above doors)
      { x1: 172, y1: UPPER_CEILING, x2: 172, y2: UPPER_CEILING + 10 },
      { x1: 286, y1: UPPER_CEILING, x2: 286, y2: UPPER_CEILING + 10 },
      { x1: 172, y1: LOWER_CEILING, x2: 172, y2: LOWER_CEILING + 10 },
      { x1: 286, y1: LOWER_CEILING, x2: 286, y2: LOWER_CEILING + 10 },
    ];

    for (const d of this.doors) {
      if (d.openProgress < 0.45) {
        if (d.kind === 'door') {
          segs.push({ x1: d.x + 2, y1: d.y, x2: d.x + 2, y2: d.y + d.h });
        } else {
          segs.push({ x1: d.x, y1: d.y + 3, x2: d.x + d.w, y2: d.y + 3 });
        }
      }
    }
    return segs;
  }

  /**
   * Main submarine physics & systems simulation step.
   */
  public step(dt: number, isTitleDemo = false): void {
    this.waterPushEvents.length = 0;
    this.propellerPhase += dt * (8 + this.forwardSpeed * 12);
    this.sonarDishAngle += dt * 2.2;
    this.emergencyBeaconPhase += dt * 5.2;
    this.floodlightSweep = Math.sin(this.sonarDishAngle * 0.45) * 0.24;
    this.recoilX = damp(this.recoilX, 0, 14, dt);
    this.recoilY = damp(this.recoilY, 0, 14, dt);

    const junction = this.getStation('junction');
    const reactor = this.getStation('reactor');
    const oxygenGen = this.getStation('oxygen');
    const bilge = this.getStation('bilge_pump');

    // 1. Delayed saboteur junction timers
    for (const st of this.stations) {
      if (st.sabotageDelayedTimer > 0) {
        st.sabotageDelayedTimer -= dt;
        if (st.sabotageDelayedTimer <= 0) {
          st.sabotageDelayedTimer = 0;
          st.health = Math.min(st.health, 22);
          this.startFire(st.roomId, 0.35, st.x + st.w * 0.5);
        }
      }
    }

    // 2. Doors animation, surge decay & jam decay
    for (const d of this.doors) {
      if (d.jammedTimer > 0) d.jammedTimer = Math.max(0, d.jammedTimer - dt);
      if (d.surgeTimer > 0) {
        d.surgeTimer = Math.max(0, d.surgeTimer - dt);
        if (!d.open) d.surgeTimer = 0;
      }
      const speed = this.blackout ? 2.4 : 6.5;
      const target = d.open ? 1 : 0;
      if (d.openProgress < target) {
        d.openProgress = Math.min(target, d.openProgress + speed * dt);
      } else if (d.openProgress > target) {
        d.openProgress = Math.max(target, d.openProgress - speed * dt);
      }
      const floorFlow = d.surgeTimer > 0 ? clamp(d.surgeTimer / 1.5, 0.25, 1) : 0;
      d.waterfallIntensity = Math.max(floorFlow, damp(d.waterfallIntensity, 0, 6, dt));
      if (d.waterfallIntensity < 0.02 && d.surgeTimer <= 0) d.flowDirection = 0;
    }

    // 3. Reactor heat & power grid
    const reactorWetPenalty = this.rooms.reactor.water > 0.4 ? 10 : 0;
    if (!isTitleDemo) {
      const heatRate = (100 - reactor.health) * 0.09 + (this.rooms.reactor.fire > 0.1 ? 6.5 : 0) - 1.8;
      this.reactorHeat = clamp(this.reactorHeat + heatRate * dt, 18, 100);

      if (this.reactorHeat >= 88 && this.rooms.reactor.fire < 0.25 && this.rooms.reactor.water < 0.3) {
        this.startFire('reactor', 0.55, reactor.x + 15);
        reactor.health = Math.max(10, reactor.health - 8 * dt);
      }
    }

    const reactorFactor = clamp(reactor.health / 100, 0, 1);
    const junctionFactor = clamp(junction.health / 100, 0, 1);
    const heatTrip = this.reactorHeat >= 94 ? 0.1 : 1;
    const targetKw = this.maxPowerKw * reactorFactor * junctionFactor * heatTrip - reactorWetPenalty;
    this.powerKw = damp(this.powerKw, Math.max(0, targetKw), 4, dt);

    const shouldBlackout = !isTitleDemo && (this.powerKw < 28 || junction.health < 30 || reactor.health < 25 || this.reactorHeat >= 95);
    if (shouldBlackout) {
      this.blackout = true;
      this.blackoutRecoveryTimer = 0.8;
    } else if (this.blackout) {
      this.blackoutRecoveryTimer -= dt;
      if (this.blackoutRecoveryTimer <= 0 && this.powerKw >= 36) {
        this.blackout = false;
      }
    }

    // 4. Hull Breaches flood rooms & erode hull integrity
    const depthPressureFactor = 0.75 + ((this.depth - 1200) / 2200) * 0.75;
    for (let i = this.breaches.length - 1; i >= 0; i--) {
      const b = this.breaches[i];
      b.age += dt;
      const room = this.rooms[b.roomId];
      if (room) {
        const inflow = b.severity * 0.048 * depthPressureFactor * dt;
        room.water = clamp(room.water + inflow, 0, 1);
        // Parabolic jet hits water surface dynamically and creates real spring ripples!
        const impactX = clamp(b.x + b.normalX * (22 + b.severity * 16), room.rect.x + 4, room.rect.x + room.rect.w - 4);
        if (Math.random() < 0.45) {
          this.splashRoomWave(b.roomId, impactX, (1.4 + b.severity * 1.4) * (Math.random() < 0.5 ? 1 : -1));
        }
      }
      if (!isTitleDemo) {
        this.hullIntegrity = Math.max(0, this.hullIntegrity - b.severity * 0.42 * dt);
      }
    }

    // 5. Inter-room water equalization & waterfall cascades
    for (const d of this.doors) {
      if (d.openProgress < 0.15) continue;
      const roomA = this.rooms[d.roomA];
      const roomB = this.rooms[d.roomB];
      const aperture = d.openProgress;

      if (d.kind === 'door') {
        const diff = roomA.water - roomB.water;
        if (Math.abs(diff) > 0.015) {
          const transfer = diff * Math.min(1, 1.55 * aperture * dt);
          roomA.water = clamp(roomA.water - transfer * 0.5, 0, 1);
          roomB.water = clamp(roomB.water + transfer * 0.5, 0, 1);

          const intensity = clamp(Math.abs(diff) * 2.4 * aperture, 0, 1);
          d.waterfallIntensity = Math.max(d.waterfallIntensity, intensity);
          d.flowDirection = diff > 0 ? 1 : -1;

          if (diff > 0) {
            this.splashRoomWave(d.roomB, roomB.rect.x + 12, intensity * 2.1);
          } else {
            this.splashRoomWave(d.roomA, roomA.rect.x + roomA.rect.w - 12, intensity * 2.1);
          }

          if ((Math.abs(diff) > 0.18 || d.surgeTimer > 0.2) && aperture > 0.35) {
            const dir = d.surgeTimer > 0 ? d.surgeDir : diff > 0 ? 1 : -1;
            const surgeBoost = d.surgeTimer > 0 ? 1.45 : 1.0;
            this.waterPushEvents.push({
              x: d.x + d.w * 0.5 + dir * 10,
              y: d.y + d.h - 10,
              dirX: dir,
              dirY: -0.15,
              strength: clamp(Math.max(Math.abs(diff), d.surgeTimer * 0.45) * 210 * surgeBoost, 65, 220),
              roomId: dir > 0 ? d.roomB : d.roomA,
            });
          }
        } else if (d.surgeTimer > 0.25) {
          // Keep surging wave momentum pushing briefly during the 1.5s cascade!
          const dir = d.surgeDir || 1;
          this.waterPushEvents.push({
            x: d.x + d.w * 0.5 + dir * 10,
            y: d.y + d.h - 10,
            dirX: dir,
            dirY: -0.1,
            strength: clamp(d.surgeTimer * 95, 50, 150),
            roomId: dir > 0 ? d.roomB : d.roomA,
          });
        }
      } else {
        // Horizontal Hatch: upper room pours dramatically downward into lower room!
        if (roomA.water > 0.02 && roomB.water < 0.99) {
          const pour = Math.min(roomA.water, 1 - roomB.water, 0.34 * aperture * dt);
          roomA.water = clamp(roomA.water - pour, 0, 1);
          roomB.water = clamp(roomB.water + pour, 0, 1);
          d.waterfallIntensity = clamp(roomA.water * 2.5 * aperture, 0.2, 1);
          d.flowDirection = 1;
          this.splashRoomWave(d.roomB, d.x + d.w * 0.5, 1.8 * d.waterfallIntensity);
        }
      }
    }

    // 6. Bilge / Ballast Pump drainage
    const pumpPower = this.blackout ? 0 : clamp(bilge.health / 100, 0, 1) * clamp(this.powerKw / 75, 0, 1);
    if (pumpPower > 0.1) {
      // Drains ballast strongly, and slowly drains adjacent lower deck rooms via bilge piping
      const ballastDrain = 0.095 * pumpPower * dt;
      this.rooms.ballast.water = Math.max(0, this.rooms.ballast.water - ballastDrain);
      this.rooms.medbay.water = Math.max(0, this.rooms.medbay.water - ballastDrain * 0.38);
      this.rooms.reactor.water = Math.max(0, this.rooms.reactor.water - ballastDrain * 0.28);
      // Slight drainage for upper deck scuppers
      this.rooms.oxygen_bay.water = Math.max(0, this.rooms.oxygen_bay.water - ballastDrain * 0.14);
      this.rooms.gunnery.water = Math.max(0, this.rooms.gunnery.water - ballastDrain * 0.14);
      this.rooms.bridge.water = Math.max(0, this.rooms.bridge.water - ballastDrain * 0.14);
    }

    // 7. Fire simulation, Oxygen generation & Room Spring-Wave Physics
    let sumWater = 0;
    let sumO2 = 0;
    const roomIds = this.getInteriorRoomIds();
    const o2Power = this.blackout ? 0 : clamp(oxygenGen.health / 100, 0, 1) * clamp(this.powerKw / 70, 0, 1);

    for (const id of roomIds) {
      const r = this.rooms[id];
      sumWater += r.water;

      // Water puts out fire
      if (r.water > 0.28 && r.fire > 0) {
        r.fire = Math.max(0, r.fire - (0.55 + r.water) * dt);
      } else if (r.fire > 0) {
        r.fire = clamp(r.fire + 0.025 * dt, 0, 1);
        r.oxygen = Math.max(5, r.oxygen - r.fire * 7.5 * dt);
        // Fire damages nearby stations in this room
        for (const st of this.stations) {
          if (st.roomId === id && st.type !== 'brig' && st.type !== 'tool_rack' && st.type !== 'suit_locker') {
            st.health = Math.max(12, st.health - r.fire * 2.8 * dt);
          }
        }
        // Chance to spread through open bulkhead doors
        if (r.fire > 0.72) {
          for (const d of this.doors) {
            if (d.kind === 'door' && d.openProgress > 0.6) {
              const otherId = d.roomA === id ? d.roomB : d.roomB === id ? d.roomA : null;
              if (otherId && this.rooms[otherId].fire < 0.05 && this.rooms[otherId].water < 0.2 && Math.random() < 0.12 * dt) {
                this.startFire(otherId, 0.28);
              }
            }
          }
        }
      }

      // Oxygen regeneration vs consumption
      const o2Target = o2Power > 0.15 ? 100 : 12;
      const o2Rate = o2Power > 0.15 ? 3.8 * o2Power : 1.15;
      if (r.oxygen < o2Target && r.fire < 0.15) {
        r.oxygen = Math.min(o2Target, r.oxygen + o2Rate * dt);
      } else if (o2Power <= 0.15) {
        r.oxygen = Math.max(8, r.oxygen - 1.35 * dt);
      }
      sumO2 += r.oxygen;

      // Flicker lights if flooded or low power
      if (r.water > 0.55 || this.powerKw < 62) {
        r.flickerTimer += dt * 14;
        r.lightHealth = 0.55 + Math.sin(r.flickerTimer * 2.7) * 0.35;
      } else {
        r.lightHealth = damp(r.lightHealth, 1, 8, dt);
      }

      // 1D Spring-Wave Water Surface Simulation
      const k = 110; // spring stiffness
      const damping = 5.2;
      const spread = 0.24;
      for (let i = 0; i < WAVE_NODES; i++) {
        const accel = -k * r.waveHeights[i] - damping * r.waveVelocities[i];
        r.waveVelocities[i] += accel * dt;
        r.waveHeights[i] += r.waveVelocities[i] * dt;
        // Subtle ambient submarine sway ripple
        r.waveHeights[i] = clamp(r.waveHeights[i], -4.5, 4.5);
      }
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < WAVE_NODES; i++) {
          if (i > 0) {
            const delta = spread * (r.waveHeights[i] - r.waveHeights[i - 1]);
            r.waveVelocities[i - 1] += delta * 18 * dt;
          }
          if (i < WAVE_NODES - 1) {
            const delta = spread * (r.waveHeights[i] - r.waveHeights[i + 1]);
            r.waveVelocities[i + 1] += delta * 18 * dt;
          }
        }
      }
    }

    this.totalFloodRatio = sumWater / roomIds.length;
    this.oxygenAvg = sumO2 / roomIds.length;

    // 8. Buoyancy, Uneven Reactor vs Ballast Water Weight Pitch, Depth & Voyage Progression
    const leftWeight = this.rooms.reactor.water * 1.35 + this.rooms.oxygen_bay.water * 0.85;
    const rightWeight = this.rooms.ballast.water * 1.35 + this.rooms.bridge.water * 0.85;
    const targetPitch = clamp((rightWeight - leftWeight) * 0.095 + this.helmThrustY * 0.045, -0.14, 0.14);
    this.pitchAngle = damp(this.pitchAngle, targetPitch, 3.2, dt);

    if (!isTitleDemo) {
      // Forward voyage progress (~175 seconds at 1.0x speed)
      const enginePower = this.blackout ? 0.22 : clamp(this.powerKw / 85, 0.35, 1.15);
      const floodDrag = 1 - this.totalFloodRatio * 0.55;
      const progressStep = (dt / 172) * this.forwardSpeed * enginePower * floodDrag;
      this.voyageProgress = clamp(this.voyageProgress + progressStep, 0, 1);

      // Depth increases gradually along the trench + drops faster when flooded!
      const plannedDepth = 1200 + this.voyageProgress * (this.targetDepth - 1200);
      const floodSinkRate = Math.max(0, this.totalFloodRatio - 0.32) * 58;
      const helmClimb = this.helmThrustY * 22;
      if (floodSinkRate > 0.5) {
        this.depth += (floodSinkRate + helmClimb) * dt;
      } else {
        this.depth = damp(this.depth, plannedDepth + this.verticalOffset * 3.5, 0.85, dt);
      }

      // Crush depth hull damage
      if (this.depth > this.targetDepth + 140) {
        const excess = (this.depth - (this.targetDepth + 140)) / 120;
        this.hullIntegrity = Math.max(0, this.hullIntegrity - excess * 4.5 * dt);
      }

      // Visual vertical offset in ocean viewport
      const targetVy = this.helmThrustY * 24 + Math.max(0, this.totalFloodRatio - 0.38) * 28;
      this.verticalVelocity = damp(this.verticalVelocity, targetVy, 4, dt);
      this.verticalOffset = clamp(this.verticalOffset + this.verticalVelocity * dt, -26, 26);
    } else {
      // Title screen gentle descent bobbing
      this.depth = 1200 + Math.sin(this.sonarDishAngle * 0.4) * 35;
      this.verticalOffset = Math.sin(this.sonarDishAngle * 0.6) * 5;
      this.pitchAngle = Math.cos(this.sonarDishAngle * 0.6) * 0.025;
    }
  }

  /**
   * Render Layer 3 & 4: Outer steel submarine cutaway & richly detailed procedural pixel rooms.
   */
  public renderHullAndInteriors(ctx: CanvasRenderingContext2D, time: number): void {
    // --- OUTER SUBMARINE SILHOUETTE ---
    // Tail fin & spinning propeller (left)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(SUB_TAIL_TIP + 4, 114, 18, 42);
    ctx.fillStyle = '#334155';
    ctx.fillRect(SUB_TAIL_TIP + 6, 116, 14, 38);
    // Stabilizer fins
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(SUB_TAIL_TIP + 8, 96, 14, 18);
    ctx.fillRect(SUB_TAIL_TIP + 8, 156, 14, 18);
    // Spinning bronze propeller blades
    const bladeH = Math.max(4, Math.round(Math.abs(Math.sin(this.propellerPhase)) * 18));
    ctx.fillStyle = '#d97706';
    ctx.fillRect(SUB_TAIL_TIP - 2, 135 - bladeH, 5, bladeH * 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(SUB_TAIL_TIP - 1, 134, 4, 3);

    // Main outer steel pressure hull
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(SUB_LEFT - 6, SUB_TOP - 2, SUB_RIGHT - SUB_LEFT + 12, SUB_BOTTOM - SUB_TOP + 4);
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(SUB_LEFT - 4, SUB_TOP, SUB_RIGHT - SUB_LEFT + 8, SUB_BOTTOM - SUB_TOP);
    // Steel top & bottom bevel highlights
    ctx.fillStyle = '#475569';
    ctx.fillRect(SUB_LEFT - 2, SUB_TOP, SUB_RIGHT - SUB_LEFT + 4, 3);
    ctx.fillStyle = '#334155';
    ctx.fillRect(SUB_LEFT - 2, SUB_BOTTOM - 4, SUB_RIGHT - SUB_LEFT + 4, 4);

    // Conning tower sail fin on top-right
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(310, SUB_TOP - 14, 46, 14);
    ctx.fillStyle = '#475569';
    ctx.fillRect(312, SUB_TOP - 14, 42, 2);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(314, SUB_TOP - 8, 38, 2);
    // Periscope mast
    ctx.fillStyle = '#64748b';
    ctx.fillRect(334, SUB_TOP - 22, 3, 9);
    ctx.fillRect(334, SUB_TOP - 22, 7, 3);

    // Warning stripes along hull rim
    for (let sx = SUB_LEFT; sx < SUB_RIGHT - 8; sx += 12) {
      ctx.fillStyle = (Math.floor(sx / 12) % 2 === 0) ? '#f59e0b' : '#111827';
      ctx.fillRect(sx, SUB_TOP + 4, 6, 3);
      ctx.fillRect(sx, SUB_BOTTOM - 7, 6, 3);
    }

    // Exterior rivets
    ctx.fillStyle = '#64748b';
    for (let rx = SUB_LEFT; rx <= SUB_RIGHT; rx += 16) {
      ctx.fillRect(rx, SUB_TOP + 2, 1, 1);
      ctx.fillRect(rx, SUB_BOTTOM - 3, 1, 1);
    }

    // --- 7th COMPARTMENT: BOW NOSE CONE / SONAR DOME (Right) ---
    ctx.fillStyle = '#1f2937';
    ctx.beginPath();
    ctx.moveTo(SUB_RIGHT, SUB_TOP + 2);
    ctx.lineTo(SUB_BOW_TIP - 8, 102);
    ctx.lineTo(SUB_BOW_TIP, 126);
    ctx.lineTo(SUB_BOW_TIP, 144);
    ctx.lineTo(SUB_BOW_TIP - 8, 168);
    ctx.lineTo(SUB_RIGHT, SUB_BOTTOM - 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Sonar emitter dome interior cutaway
    ctx.fillStyle = '#091522';
    ctx.fillRect(396, 114, 20, 42);
    ctx.fillStyle = '#0ea5e9';
    const dishY = 135 + Math.round(Math.sin(this.sonarDishAngle) * 10);
    ctx.fillRect(408, dishY - 3, 4, 6);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(412, dishY - 1, 4, 2);
    // Bow Floodlight Lens
    ctx.fillStyle = this.blackout ? '#450a0a' : '#fef08a';
    ctx.fillRect(SUB_BOW_TIP - 4, 128, 4, 14);

    // --- EXTERIOR DORSAL & VENTRAL TURRET PODS ---
    this.renderTurretPod(ctx, this.dorsalTurretAnchor.x, this.dorsalTurretAnchor.y, this.dorsalTurretAngle, true);
    this.renderTurretPod(ctx, this.ventralTurretAnchor.x, this.ventralTurretAnchor.y, this.ventralTurretAngle, false);

    // --- INTERIOR COMPARTMENT BACKGROUNDS ---
    const roomIds = this.getInteriorRoomIds();
    for (const id of roomIds) {
      this.renderRoomInterior(ctx, this.rooms[id], time);
    }

    // --- STEEL DECK BEAMS & VERTICAL BULKHEAD WALLS ---
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(SUB_LEFT, UPPER_FLOOR, SUB_RIGHT - SUB_LEFT, 6);
    // Floor grating texture
    ctx.fillStyle = '#334155';
    for (let gx = SUB_LEFT + 2; gx < SUB_RIGHT - 2; gx += 4) {
      ctx.fillRect(gx, UPPER_FLOOR, 2, 2);
      ctx.fillRect(gx, LOWER_FLOOR - 1, 2, 2);
    }

    // Bulkhead vertical wall dividers (lintels above doors)
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(170, UPPER_CEILING, 4, 10);
    ctx.fillRect(284, UPPER_CEILING, 4, 10);
    ctx.fillRect(170, LOWER_CEILING, 4, 10);
    ctx.fillRect(284, LOWER_CEILING, 4, 10);

    // --- LADDERS ---
    for (const lad of this.ladders) {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(lad.x - 5, lad.topY, 1, lad.bottomY - lad.topY);
      ctx.fillRect(lad.x + 4, lad.topY, 1, lad.bottomY - lad.topY);
      ctx.fillStyle = '#94a3b8';
      for (let ry = lad.topY + 4; ry < lad.bottomY - 2; ry += 6) {
        ctx.fillRect(lad.x - 4, ry, 8, 1);
      }
    }

    // --- STATIONS ---
    for (const st of this.stations) {
      this.renderStation(ctx, st, time);
    }

    // --- WATERTIGHT BULKHEAD DOORS & HATCHES ---
    for (const d of this.doors) {
      this.renderDoor(ctx, d, time);
    }

    // --- HULL BREACHES ---
    for (const b of this.breaches) {
      this.renderBreach(ctx, b, time);
    }
  }

  private renderTurretPod(
    ctx: CanvasRenderingContext2D,
    ax: number,
    ay: number,
    angle: number,
    isTop: boolean
  ): void {
    ctx.fillStyle = '#334155';
    ctx.fillRect(ax - 8, isTop ? ay - 4 : ay - 2, 16, 6);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(ax - 5, isTop ? ay - 7 : ay + 2, 10, 5);
    // Rotating gun barrel
    ctx.save();
    ctx.translate(ax, isTop ? ay - 5 : ay + 4);
    ctx.rotate(angle);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(0, -2, 13, 4);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(10, -1, 4, 2);
    ctx.restore();
  }

  private renderRoomInterior(ctx: CanvasRenderingContext2D, room: RoomData, time: number): void {
    const { x, y, w, h } = room.rect;

    // Base dark industrial hull backdrop
    const bgPalette: Record<RoomId, string> = {
      oxygen_bay: '#111d2b',
      gunnery: '#141c27',
      bridge: '#0f1c2e',
      reactor: '#111b24',
      medbay: '#112026',
      ballast: '#101824',
      bow_cone: '#091522',
    };
    ctx.fillStyle = bgPalette[room.id];
    ctx.fillRect(x, y, w, h);

    // Subtle steel wall panels & horizontal pipes
    ctx.fillStyle = '#1c2b3c';
    for (let px = x + 12; px < x + w - 8; px += 22) {
      ctx.fillRect(px, y + 3, 1, h - 6);
    }
    // Overhead conduit pipe
    ctx.fillStyle = '#27384d';
    ctx.fillRect(x + 2, y + 5, w - 4, 3);
    ctx.fillStyle = '#3b4f68';
    ctx.fillRect(x + 2, y + 5, w - 4, 1);

    // Room-specific pixel art details
    if (room.id === 'oxygen_bay') {
      // Green O2 pressure tanks on back wall
      ctx.fillStyle = '#065f46';
      ctx.fillRect(x + 42, y + 12, 5, 16);
      ctx.fillRect(x + 49, y + 12, 5, 16);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(x + 43, y + 14, 2, 10);
      ctx.fillRect(x + 50, y + 14, 2, 10);
    } else if (room.id === 'gunnery') {
      // Ammo shelf & hazard stripes
      ctx.fillStyle = '#334155';
      ctx.fillRect(x + 8, y + 14, 18, 10);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 10, y + 16, 3, 5);
      ctx.fillRect(x + 15, y + 16, 3, 5);
      ctx.fillRect(x + 20, y + 16, 3, 5);
    } else if (room.id === 'bridge') {
      // Panoramic bow viewport window!
      ctx.fillStyle = '#051527';
      ctx.fillRect(x + 76, y + 10, 26, 20);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 76, y + 10, 26, 20);
      // Window specular streak
      ctx.fillStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.fillRect(x + 80, y + 12, 4, 16);
      // Blinking sonar wall monitor
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(x + 42, y + 12, 18, 12);
      ctx.fillStyle = '#10b981';
      const sweepX = x + 44 + Math.floor((time * 12) % 14);
      ctx.fillRect(sweepX, y + 14, 1, 8);
    } else if (room.id === 'reactor') {
      // Containment pipes & warning stripes behind reactor
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(x + 18, y + 10, 44, 3);
      ctx.fillStyle = '#0f172a';
      for (let sx = x + 20; sx < x + 60; sx += 6) {
        ctx.fillRect(sx, y + 10, 3, 3);
      }
      // Blinking telemetry servers
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 6, y + 14, 12, 24);
      ctx.fillStyle = Math.sin(time * 5) > 0 ? '#22d3ee' : '#0284c7';
      ctx.fillRect(x + 8, y + 17, 3, 2);
      ctx.fillStyle = this.reactorHeat > 70 ? '#ef4444' : '#10b981';
      ctx.fillRect(x + 13, y + 17, 3, 2);
    } else if (room.id === 'medbay') {
      // Red Cross medical emblem on wall
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(x + 14, y + 11, 10, 10);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x + 18, y + 13, 2, 6);
      ctx.fillRect(x + 16, y + 15, 6, 2);
    } else if (room.id === 'ballast') {
      // Heavy blue water intake pipes
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(x + 36, y + 10, 62, 5);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(x + 36, y + 11, 62, 1);
      // Depth gauge placard
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(x + 84, y + 20, 14, 14);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 86, y + 24, 10, 2);
    }

    // Overhead ceiling lamp fixture
    const lampX = x + Math.floor(w * 0.5) - 6;
    ctx.fillStyle = '#334155';
    ctx.fillRect(lampX, y, 12, 3);
    if (!this.blackout && room.lightHealth > 0.3) {
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(lampX + 2, y + 2, 8, 2);
    } else {
      // Red emergency beacon bulb
      const pulse = Math.sin(this.emergencyBeaconPhase + x * 0.05) > 0;
      ctx.fillStyle = pulse ? '#ef4444' : '#450a0a';
      ctx.fillRect(lampX + 4, y + 2, 4, 2);
    }
  }

  private renderStation(ctx: CanvasRenderingContext2D, st: StationDef, time: number): void {
    const damaged = st.health < 55;
    const broken = st.health < 30;

    switch (st.type) {
      case 'junction': {
        ctx.fillStyle = '#334155';
        ctx.fillRect(st.x, st.y, st.w, st.h);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(st.x + 2, st.y + 2, st.w - 4, st.h - 4);
        // Lightning bolt panel & status LED
        ctx.fillStyle = broken ? '#ef4444' : damaged ? '#f59e0b' : '#22c55e';
        ctx.fillRect(st.x + 4, st.y + 4, 4, 3);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(st.x + 9, st.y + 8, 4, 2);
        ctx.fillRect(st.x + 7, st.y + 10, 4, 2);
        ctx.fillRect(st.x + 9, st.y + 12, 3, 4);
        break;
      }
      case 'oxygen': {
        ctx.fillStyle = '#0f766e';
        ctx.fillRect(st.x + 2, st.y, st.w - 4, st.h);
        ctx.fillStyle = '#14b8a6';
        ctx.fillRect(st.x + 4, st.y + 3, 4, st.h - 8);
        ctx.fillStyle = '#083344';
        ctx.fillRect(st.x + 10, st.y + 4, 5, 10);
        // Bubbling gauge
        const bh = Math.round((st.health / 100) * 8);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(st.x + 11, st.y + 13 - bh, 3, bh);
        break;
      }
      case 'dorsal_turret':
      case 'ventral_turret': {
        ctx.fillStyle = '#475569';
        ctx.fillRect(st.x + 4, st.y, 10, st.h);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(st.x + 2, st.y + 6, 14, 10);
        ctx.fillStyle = st.inUseBy ? '#38bdf8' : '#f59e0b';
        ctx.fillRect(st.x + 5, st.y + 8, 8, 5);
        // Periscope handles
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(st.x, st.y + 11, 3, 2);
        ctx.fillRect(st.x + 15, st.y + 11, 3, 2);
        break;
      }
      case 'tool_rack': {
        ctx.fillStyle = '#334155';
        ctx.fillRect(st.x, st.y, st.w, st.h);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(st.x + 2, st.y + 2, st.w - 4, st.h - 4);
        // Tiny tool silhouettes
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(st.x + 3, st.y + 5, 3, 10);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(st.x + 8, st.y + 5, 3, 10);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(st.x + 13, st.y + 6, 4, 9);
        break;
      }
      case 'suit_locker': {
        ctx.fillStyle = '#475569';
        ctx.fillRect(st.x, st.y, st.w, st.h);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(st.x + 2, st.y + 2, st.w - 4, st.h - 4);
        const count = st.suitsAvailable ?? 0;
        for (let i = 0; i < Math.min(3, count); i++) {
          ctx.fillStyle = '#facc15';
          ctx.fillRect(st.x + 3 + i * 5, st.y + 6, 4, 14);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(st.x + 4 + i * 5, st.y + 7, 2, 3);
        }
        break;
      }
      case 'helm': {
        ctx.fillStyle = '#334155';
        ctx.fillRect(st.x, st.y + 4, st.w, st.h - 4);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(st.x + 2, st.y + 6, st.w - 4, 9);
        // Glowing sonar screen
        ctx.fillStyle = '#10b981';
        ctx.fillRect(st.x + 4, st.y + 8, 10, 5);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(st.x + 16, st.y + 8, 3, 5);
        // Steering wheel rim
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(st.x + 6, st.y, 10, 4);
        break;
      }
      case 'intercom': {
        ctx.fillStyle = '#475569';
        ctx.fillRect(st.x + 2, st.y + 4, 10, 14);
        // Big red emergency button
        ctx.fillStyle = Math.sin(time * 4) > 0 ? '#ef4444' : '#b91c1c';
        ctx.fillRect(st.x + 4, st.y + 6, 6, 5);
        break;
      }
      case 'reactor': {
        ctx.fillStyle = '#334155';
        ctx.fillRect(st.x, st.y, st.w, st.h);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(st.x + 4, st.y + 4, st.w - 8, st.h - 8);
        // Pulsing turquoise/orange fusion core
        const pulse = 0.75 + Math.sin(time * (this.reactorHeat > 65 ? 14 : 4)) * 0.25;
        const coreColor = this.reactorHeat > 72 ? '#f97316' : this.blackout ? '#164e63' : '#22d3ee';
        ctx.fillStyle = coreColor;
        ctx.globalAlpha = pulse;
        ctx.fillRect(st.x + 7, st.y + 6, st.w - 14, st.h - 12);
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#ecfeff';
        ctx.fillRect(st.x + 12, st.y + 10, 6, st.h - 20);
        // Heat bar on side
        const heatH = Math.round((this.reactorHeat / 100) * 20);
        ctx.fillStyle = this.reactorHeat > 72 ? '#ef4444' : '#38bdf8';
        ctx.fillRect(st.x + st.w - 3, st.y + 26 - heatH, 2, heatH);
        break;
      }
      case 'medbay_pod': {
        ctx.fillStyle = '#334155';
        ctx.fillRect(st.x, st.y, st.w, st.h);
        ctx.fillStyle = '#064e3b';
        ctx.fillRect(st.x + 3, st.y + 3, st.w - 6, st.h - 6);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(st.x + 5, st.y + 6, st.w - 10, 12);
        break;
      }
      case 'coffee': {
        ctx.fillStyle = '#475569';
        ctx.fillRect(st.x + 1, st.y + 4, 12, 14);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(st.x + 3, st.y + 8, 8, 6);
        // Coffee pot
        ctx.fillStyle = '#78350f';
        ctx.fillRect(st.x + 5, st.y + 10, 4, 4);
        // Warm indicator
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(st.x + 4, st.y + 5, 2, 2);
        break;
      }
      case 'brig': {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(st.x, st.y, st.w, st.h);
        // Steel jail bars
        ctx.fillStyle = '#94a3b8';
        for (let bx = st.x + 2; bx < st.x + st.w - 1; bx += 4) {
          ctx.fillRect(bx, st.y + 2, 1, st.h - 4);
        }
        break;
      }
      case 'bilge_pump': {
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(st.x, st.y + 4, st.w, st.h - 4);
        ctx.fillStyle = '#3b82f6';
        ctx.fillRect(st.x + 3, st.y + 7, st.w - 6, 10);
        // Spinning impeller indicator
        const phase = Math.floor(time * 10) % 2;
        ctx.fillStyle = broken ? '#ef4444' : '#93c5fd';
        ctx.fillRect(st.x + 8 + phase * 3, st.y + 10, 4, 4);
        break;
      }
    }

    // Damage health bar above damaged stations
    if (st.health < 95 && st.type !== 'brig' && st.type !== 'tool_rack' && st.type !== 'suit_locker') {
      const bw = 16;
      const bx = st.x + Math.floor((st.w - bw) * 0.5);
      const by = st.y - 5;
      ctx.fillStyle = '#020617';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      ctx.fillStyle = broken ? '#ef4444' : damaged ? '#f59e0b' : '#22c55e';
      ctx.fillRect(bx, by, Math.round((st.health / 100) * bw), 2);
    }
  }

  private renderDoor(ctx: CanvasRenderingContext2D, d: BulkheadDoor, time: number): void {
    const ledColor =
      d.jammedTimer > 0 || this.blackout
        ? '#ef4444'
        : d.open
          ? '#22c55e'
          : '#f59e0b';

    if (d.kind === 'door') {
      // Door frame
      ctx.fillStyle = '#475569';
      ctx.fillRect(d.x, d.y - 2, d.w, 2);
      // Sliding door leaf (slides up into lintel as openProgress -> 1)
      const closedH = Math.round(d.h * (1 - d.openProgress));
      if (closedH > 0) {
        ctx.fillStyle = d.jammedTimer > 0 ? '#7f1d1d' : '#64748b';
        ctx.fillRect(d.x, d.y, d.w, closedH);
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(d.x + 1, d.y + Math.max(0, closedH - 6), 2, Math.min(4, closedH));
      }
      // Status LED on both sides of lintel
      ctx.fillStyle = ledColor;
      ctx.fillRect(d.x - 1, d.y - 4, 2, 2);
      ctx.fillRect(d.x + d.w - 1, d.y - 4, 2, 2);

      // Intense 1.5s gushing horizontal pixel waterfall surge through opened bulkhead door!
      if ((d.waterfallIntensity > 0.08 || d.surgeTimer > 0) && d.openProgress > 0.2) {
        const surgeStrength = Math.max(d.waterfallIntensity, clamp(d.surgeTimer / 1.5, 0, 1));
        const dir = d.surgeTimer > 0 ? d.surgeDir || 1 : d.flowDirection || 1;
        const reach = Math.round(14 + surgeStrength * 26);
        const startX = dir > 0 ? d.x + d.w : d.x;
        const topY = d.y + d.h - Math.max(8, Math.round(d.h * surgeStrength * 0.82));
        const floorY = d.y + d.h;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(startX, floorY);
        ctx.lineTo(startX, topY);
        ctx.quadraticCurveTo(startX + dir * reach * 0.65, topY + 2, startX + dir * reach, floorY);
        ctx.closePath();
        ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.fill();

        // Inner bright white-cyan rushing foam bands
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(startX, topY + 1);
        ctx.quadraticCurveTo(startX + dir * reach * 0.62, topY + 3, startX + dir * (reach - 2), floorY - 1);
        ctx.stroke();

        // Animated rushing pixel foam chunks
        ctx.fillStyle = '#f0f9ff';
        for (let k = 0; k < 4; k++) {
          const prog = ((time * 3.4 + k * 0.25) % 1);
          const fx = startX + dir * prog * reach;
          const fy = topY + prog * prog * (floorY - topY - 2);
          ctx.fillRect(Math.round(fx), Math.round(fy), 3, 2);
        }
        ctx.restore();
      }
    } else {
      // Horizontal floor hatch (splits outward as openProgress -> 1)
      const halfW = Math.round((d.w * 0.5) * (1 - d.openProgress));
      if (halfW > 0) {
        ctx.fillStyle = d.jammedTimer > 0 ? '#7f1d1d' : '#64748b';
        ctx.fillRect(d.x, d.y + 1, halfW, 4);
        ctx.fillRect(d.x + d.w - halfW, d.y + 1, halfW, 4);
      }
      ctx.fillStyle = ledColor;
      ctx.fillRect(d.x - 2, d.y + 2, 2, 2);
      ctx.fillRect(d.x + d.w, d.y + 2, 2, 2);

      // Upper-to-lower waterfall cascade through open hatch!
      if (d.waterfallIntensity > 0.08 && d.openProgress > 0.2) {
        const streamW = Math.max(4, Math.round(12 * d.waterfallIntensity));
        const sx = d.x + Math.floor((d.w - streamW) * 0.5);
        const lowerFloorY = this.getWaterSurfaceY(d.roomB, d.x + d.w * 0.5);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.fillRect(sx, d.y + 3, streamW, Math.max(4, lowerFloorY - (d.y + 3)));
        ctx.fillStyle = '#bae6fd';
        const dropY = d.y + 6 + Math.floor((time * 65) % Math.max(8, lowerFloorY - d.y - 6));
        ctx.fillRect(sx + 1, dropY, streamW - 2, 4);
      }
    }
  }

  private renderBreach(ctx: CanvasRenderingContext2D, b: HullBreach, time: number): void {
    const bx = Math.round(b.x);
    const by = Math.round(b.y);
    const room = this.rooms[b.roomId];

    // Dramatic curved parabolic pressurized water jet hitting the room water surface!
    if (room) {
      const targetX = clamp(
        b.x + b.normalX * (22 + b.severity * 16),
        room.rect.x + 4,
        room.rect.x + room.rect.w - 4
      );
      const surfaceY = this.getWaterSurfaceY(b.roomId, targetX);
      const ctrlX = (b.x + targetX) * 0.5 + b.normalX * 6;
      const ctrlY = Math.min(b.y, surfaceY) + (b.normalY < 0 ? -10 : 4);

      ctx.save();
      // Outer pressurized cyan water arc
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.82)';
      ctx.lineWidth = 2.5 + b.severity;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, targetX, surfaceY);
      ctx.stroke();

      // Inner shimmering white foam core
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, targetX, surfaceY);
      ctx.stroke();

      // Shimmering traveling pixel foam droplets along parabola
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 4; i++) {
        const t = (time * 4.2 + i * 0.25) % 1;
        const inv = 1 - t;
        const px = inv * inv * b.x + 2 * inv * t * ctrlX + t * t * targetX;
        const py = inv * inv * b.y + 2 * inv * t * ctrlY + t * t * surfaceY;
        ctx.fillRect(Math.round(px - 1), Math.round(py - 1), 2, 2);
      }

      // Impact foam crown on the water surface!
      const splashW = 4 + Math.floor(Math.sin(time * 22 + bx) * 2);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(Math.round(targetX - splashW * 0.5), Math.round(surfaceY - 2), splashW, 2);
      ctx.restore();
    }

    // Jagged dark hull tear with glowing pressurized core
    ctx.fillStyle = '#020617';
    ctx.fillRect(bx - 4, by - 4, 8, 8);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(bx - 3, by - 2, 6, 4);
    ctx.fillStyle = '#e0f2fe';
    const shimmer = Math.floor(time * 20) % 2;
    ctx.fillRect(bx - 2 + shimmer, by - 1, 3, 2);

    // Welding progress bar if partially welded
    if (b.weldProgress > 0.01) {
      ctx.fillStyle = '#020617';
      ctx.fillRect(bx - 8, by - 9, 16, 4);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(bx - 7, by - 8, Math.round(b.weldProgress * 14), 2);
    }
  }

  /**
   * Render Layer 6: Translucent sloshing water with spring-wave crests over crew & stations.
   */
  public renderWaterOverlay(ctx: CanvasRenderingContext2D, time: number): void {
    const roomIds = this.getInteriorRoomIds();
    for (const id of roomIds) {
      const r = this.rooms[id];
      if (r.water <= 0.015) continue;

      const { x, y, w, h } = r.rect;
      const baseSurfaceY = y + h * (1 - r.water);
      const stepX = w / (WAVE_NODES - 1);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      for (let i = 0; i < WAVE_NODES; i++) {
        const wx = x + i * stepX;
        const ripple = Math.sin(time * 5 + i * 0.9 + x * 0.05) * 0.7;
        const wy = clamp(baseSurfaceY + r.waveHeights[i] + ripple, y + 1, y + h);
        ctx.lineTo(wx, wy);
      }
      ctx.lineTo(x + w, y + h);
      ctx.closePath();

      // Deep ocean blue interior flood fill
      const grad = ctx.createLinearGradient(0, baseSurfaceY, 0, y + h);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0.44)');
      grad.addColorStop(0.35, 'rgba(30, 144, 255, 0.52)');
      grad.addColorStop(1, 'rgba(12, 74, 110, 0.68)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Bright pixel foam crest line
      ctx.strokeStyle = '#bae6fd';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let i = 0; i < WAVE_NODES; i++) {
        const wx = x + i * stepX;
        const ripple = Math.sin(time * 5 + i * 0.9 + x * 0.05) * 0.7;
        const wy = clamp(baseSurfaceY + r.waveHeights[i] + ripple, y + 1, y + h);
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();

      // Subtle rising micro-bubbles inside water volume
      ctx.fillStyle = 'rgba(224, 242, 254, 0.55)';
      const bubbleCount = Math.ceil(r.water * 6);
      for (let b = 0; b < bubbleCount; b++) {
        const bx = x + ((b * 23 + Math.floor(time * 9)) % (w - 6)) + 3;
        const by = y + h - ((time * 16 + b * 17) % Math.max(4, h * r.water));
        if (by > baseSurfaceY + 2) {
          ctx.fillRect(Math.round(bx), Math.round(by), 1, 1);
        }
      }
      ctx.restore();
    }
  }
}
