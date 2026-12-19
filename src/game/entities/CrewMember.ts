import {
  angleBetween,
  clamp,
  createVerletChain,
  damp,
  lerpAngle,
  solveTwoBoneIK,
  stepVerletChain,
} from '../math';
import {
  LOWER_CEILING,
  LOWER_FLOOR,
  SUB_LEFT,
  SUB_RIGHT,
  Submarine,
  UPPER_CEILING,
  UPPER_FLOOR,
} from '../sub/Submarine';
import {
  ActiveEmote,
  CrewInput,
  CrewLocomotion,
  CrewRole,
  CrewStateSnapshot,
  CrewStats,
  EmoteType,
  RoomId,
  SuitColorPreset,
  ToolType,
  VerletNode,
} from '../types';

const EMOTE_TEXT: Record<EmoteType, string> = {
  flood: 'FLOOD!',
  fire: 'FIRE!',
  power: 'POWER!',
  sos: 'SOS!',
  coffee: 'JAVA!',
  sus: 'SUS?!',
};

export class CrewMember {
  public id: string;
  public name: string;
  public color: SuitColorPreset;
  public isPlayer: boolean;
  public playerSlot: 0 | 1 | 2;
  public role: CrewRole;

  public x: number;
  public y: number;
  public vx = 0;
  public vy = 0;
  public facing: 1 | -1 = 1;
  public roomId: RoomId = 'gunnery';
  public locomotion: CrewLocomotion = 'walk';
  public ladderId: string | null = null;

  public hp = 100;
  public maxHp = 100;
  public oxygen = 100;
  public stamina = 100;
  public hasDivingSuit = false;
  public tool: ToolType = 'welder';
  public activeStationId: string | null = null;
  public caffeineTimer = 0;
  public stunTimer = 0;
  public sabotageCooldown = 0;
  public batonCooldown = 0;
  public inBrig = false;
  public alive = true;

  // Animation & procedural state
  public aimAngle = 0;
  public bodyTilt = 0;
  public walkCycle = 0;
  public climbCycle = 0;
  public swimCycle = 0;
  public wrenchCycle = 0;
  public hitFlashTimer = 0;
  public isHeadSubmerged = false;
  public isUsingTool = false;
  public squashX = 1;
  public squashY = 1;
  public tumbleTimer = 0;
  public tumbleDir = 1;
  public strap: VerletNode[];
  public emote: ActiveEmote | null = null;
  public emoteCooldown = 0;
  public stats: CrewStats;

  constructor(
    id: string,
    name: string,
    color: SuitColorPreset,
    x: number,
    y: number,
    isPlayer: boolean,
    playerSlot: 0 | 1 | 2,
    role: CrewRole = 'crew'
  ) {
    this.id = id;
    this.name = name;
    this.color = color;
    this.x = x;
    this.y = y;
    this.isPlayer = isPlayer;
    this.playerSlot = playerSlot;
    this.role = role;
    this.strap = createVerletChain(x, y - 8, 5, 2.5, true, false);
    this.stats = {
      breachesWelded: 0,
      firesExtinguished: 0,
      repairsDone: 0,
      monsterDamage: 0,
      submergedSeconds: 0,
      doorsSlammedOnCrew: 0,
      coffeesDrank: 0,
      emergenciesCaused: 0,
      stunsLanded: 0,
    };
  }

  public triggerEmote(type: EmoteType): boolean {
    if (this.emoteCooldown > 0) return false;
    this.emote = { type, timer: 2.8, text: EMOTE_TEXT[type] };
    this.emoteCooldown = 1.1;
    return true;
  }

  public applyKnockback(ix: number, iy: number, stunSec = 0): void {
    this.vx += ix;
    this.vy += iy;
    this.squashX = 1.24;
    this.squashY = 0.78;
    if (stunSec > 0) {
      this.stunTimer = Math.max(this.stunTimer, stunSec);
      this.hitFlashTimer = 0.14;
      this.activeStationId = null;
    }
  }

  public getHeadPosition(): { x: number; y: number } {
    if (this.locomotion === 'swim') {
      return {
        x: this.x + Math.cos(this.bodyTilt) * 6,
        y: this.y - 6 + Math.sin(this.bodyTilt) * 6,
      };
    }
    return { x: this.x, y: this.y - 14 };
  }

  public step(dt: number, input: CrewInput, sub: Submarine, isTitleDemo = false): void {
    this.roomId = sub.getRoomAt(this.x, this.y - 8);
    const room = sub.rooms[this.roomId];

    // Decay timers
    if (this.caffeineTimer > 0) this.caffeineTimer = Math.max(0, this.caffeineTimer - dt);
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    if (this.sabotageCooldown > 0) this.sabotageCooldown = Math.max(0, this.sabotageCooldown - dt);
    if (this.batonCooldown > 0) this.batonCooldown = Math.max(0, this.batonCooldown - dt);
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.tumbleTimer > 0) this.tumbleTimer = Math.max(0, this.tumbleTimer - dt);
    if (this.emoteCooldown > 0) this.emoteCooldown = Math.max(0, this.emoteCooldown - dt);
    if (this.emote) {
      this.emote.timer -= dt;
      if (this.emote.timer <= 0) this.emote = null;
    }

    this.squashX = damp(this.squashX, 1, 10, dt);
    this.squashY = damp(this.squashY, 1, 10, dt);

    if (input.emote) {
      this.triggerEmote(input.emote);
    }

    if (!this.alive) {
      this.vx = damp(this.vx, 0, 5, dt);
      this.vy = damp(this.vy, 0, 5, dt);
      this.updateStrap(dt, room.water > 0.4);
      return;
    }

    // If locked in Brig
    if (this.inBrig) {
      const brig = sub.getStation('brig');
      this.x = brig.x + brig.w * 0.5;
      this.y = LOWER_FLOOR;
      this.locomotion = 'brig';
      this.activeStationId = null;
      this.isUsingTool = false;
      this.updateStrap(dt, room.water > 0.4);
      return;
    }

    // Tool switch
    if (input.toolSelect) {
      this.tool = input.toolSelect;
    }

    // Aim angle
    const head = this.getHeadPosition();
    this.aimAngle = angleBetween(head.x, head.y, input.aimX, input.aimY);
    if (Math.abs(input.aimX - this.x) > 2) {
      this.facing = input.aimX >= this.x ? 1 : -1;
    }

    // Check water submersion
    const waterY = sub.getWaterSurfaceY(this.roomId, this.x);
    this.isHeadSubmerged = room.water > 0.12 && head.y > waterY + 1;
    const roomDeepWater = room.water >= 0.55;

    if (this.isHeadSubmerged) {
      this.stats.submergedSeconds += dt;
    }

    // Oxygen & pressure damage
    if (!isTitleDemo) {
      if (this.isHeadSubmerged && !this.hasDivingSuit) {
        this.oxygen = Math.max(0, this.oxygen - 12.5 * dt);
        // Deep water pressure squeeze without suit
        if (sub.depth > 2200) {
          this.hp = Math.max(0, this.hp - 2.2 * dt);
        }
      } else if (room.oxygen < 35 && !this.hasDivingSuit) {
        this.oxygen = Math.max(0, this.oxygen - 6.5 * dt);
      } else {
        this.oxygen = Math.min(100, this.oxygen + (this.hasDivingSuit ? 14 : 22) * dt);
      }

      if (this.oxygen <= 0) {
        this.hp = Math.max(0, this.hp - 9 * dt);
      }

      // Fire burn damage if standing near room fire
      if (room.fire > 0.2 && Math.abs(this.x - room.fireX) < 16 && Math.abs(this.y - (room.rect.y + room.rect.h)) < 16) {
        this.hp = Math.max(0, this.hp - room.fire * (this.hasDivingSuit ? 5 : 10) * dt);
      }

      if (this.hp <= 0) {
        this.alive = false;
        this.activeStationId = null;
        this.triggerEmote('sos');
        return;
      }
    }

    // Water pushback & knockback tumble from surging bulkhead doors!
    for (const ev of sub.waterPushEvents) {
      if (Math.hypot(this.x - ev.x, this.y - 8 - ev.y) < 28) {
        this.vx += ev.dirX * ev.strength * dt * 7.5;
        if (Math.abs(ev.strength) > 85 && this.tumbleTimer <= 0) {
          this.tumbleTimer = 0.55;
          this.tumbleDir = ev.dirX >= 0 ? 1 : -1;
          this.squashX = 1.28;
          this.squashY = 0.75;
          this.activeStationId = null;
        }
      }
    }

    // Stunned state disables controls
    if (this.stunTimer > 0) {
      this.vx = damp(this.vx, 0, 5, dt);
      this.vy = damp(this.vy, 0, 5, dt);
      this.isUsingTool = false;
      this.moveAndCollide(dt, sub, roomDeepWater);
      this.updateStrap(dt, roomDeepWater);
      return;
    }

    // Operating a station (Helm or Turret)
    if (this.activeStationId) {
      const st = sub.getStationById(this.activeStationId);
      if (!st) {
        this.activeStationId = null;
      } else {
        this.locomotion = 'station';
        this.x = damp(this.x, st.x + st.w * 0.5, 14, dt);
        const floorY = st.roomId === 'oxygen_bay' || st.roomId === 'gunnery' || st.roomId === 'bridge'
          ? UPPER_FLOOR
          : LOWER_FLOOR;
        this.y = damp(this.y, floorY, 14, dt);
        this.vx = 0;
        this.vy = 0;
        this.bodyTilt = damp(this.bodyTilt, 0, 10, dt);
        this.isUsingTool = false;
        this.updateStrap(dt, roomDeepWater);
        return;
      }
    }

    // Speed modifiers (coffee boost, diving suit slight weight on land, faster in water)
    const speedMult = (this.caffeineTimer > 0 ? 1.48 : 1.0) * (this.hasDivingSuit && !roomDeepWater ? 0.88 : 1.0);

    // Check ladder grab
    const nearbyLadder = sub.ladders.find(
      (l) => Math.abs(this.x - l.x) < 10 && this.y >= l.topY - 4 && this.y <= l.bottomY + 4
    );

    if (
      nearbyLadder &&
      Math.abs(input.moveY) > 0.35 &&
      (!roomDeepWater || Math.abs(this.x - nearbyLadder.x) < 7)
    ) {
      // Check if hatch blocks crossing deck seam
      const hatch = sub.getDoorById(nearbyLadder.hatchId);
      const crossingUp = input.moveY < 0 && this.y > UPPER_FLOOR && this.y < LOWER_CEILING + 10;
      const crossingDown = input.moveY > 0 && this.y <= UPPER_FLOOR + 2 && this.y > UPPER_FLOOR - 14;
      const blockedByHatch = hatch && hatch.openProgress < 0.45 && (crossingUp || crossingDown);

      if (!blockedByHatch) {
        this.locomotion = 'climb';
        this.ladderId = nearbyLadder.id;
      }
    }

    if (this.locomotion === 'climb' && this.ladderId) {
      const lad = sub.ladders.find((l) => l.id === this.ladderId);
      if (!lad || Math.abs(input.moveX) > 0.65 && (Math.abs(this.y - UPPER_FLOOR) < 7 || Math.abs(this.y - LOWER_FLOOR) < 7)) {
        // Disembark onto deck
        if (Math.abs(this.y - UPPER_FLOOR) < 9) this.y = UPPER_FLOOR;
        else if (Math.abs(this.y - LOWER_FLOOR) < 9) this.y = LOWER_FLOOR;
        this.locomotion = roomDeepWater ? 'swim' : 'walk';
        this.ladderId = null;
      } else {
        this.x = damp(this.x, lad.x, 18, dt);
        const climbSpeed = 54 * speedMult;
        let nextY = this.y + input.moveY * climbSpeed * dt;
        // Hatch collision during climb
        const hatch = sub.getDoorById(lad.hatchId);
        if (hatch && hatch.openProgress < 0.45) {
          if (this.y <= UPPER_FLOOR + 1 && nextY > UPPER_FLOOR) nextY = UPPER_FLOOR;
          if (this.y >= LOWER_CEILING + 16 && nextY < LOWER_CEILING + 16) nextY = LOWER_CEILING + 16;
        }
        this.y = clamp(nextY, UPPER_FLOOR, LOWER_FLOOR);
        this.vx = 0;
        this.vy = input.moveY * climbSpeed;
        if (Math.abs(input.moveY) > 0.1) {
          this.climbCycle += Math.abs(input.moveY) * dt * 11;
        }
        this.bodyTilt = damp(this.bodyTilt, 0, 12, dt);
      }
    } else if (roomDeepWater) {
      // --- SEAMLESS 360° UNDERWATER SWIMMING ---
      this.locomotion = 'swim';
      this.ladderId = null;
      const swimSpeed = (this.hasDivingSuit ? 58 : 48) * speedMult;
      const boost = input.sonarPressed ? 1.45 : 1.0;
      const targetVx = input.moveX * swimSpeed * boost;
      const targetVy = input.moveY * swimSpeed * boost + 4; // slight gentle sink
      this.vx = damp(this.vx, targetVx, 5.5, dt);
      this.vy = damp(this.vy, targetVy, 5.5, dt);

      const moveMag = Math.hypot(this.vx, this.vy);
      if (moveMag > 6) {
        const desiredAngle = Math.atan2(this.vy, this.vx);
        this.bodyTilt = lerpAngle(this.bodyTilt, desiredAngle, 1 - Math.exp(-8 * dt));
        this.facing = this.vx >= 0 ? 1 : -1;
        this.swimCycle += dt * (6 + moveMag * 0.12);
      } else {
        this.bodyTilt = lerpAngle(this.bodyTilt, this.facing === 1 ? -0.15 : Math.PI + 0.15, 1 - Math.exp(-4 * dt));
        this.swimCycle += dt * 3.2;
      }

      if (Math.abs(this.y - waterY) < 6 && moveMag > 16) {
        sub.splashRoomWave(this.roomId, this.x, (Math.random() - 0.5) * 1.4);
      }
      this.moveAndCollide(dt, sub, true);
    } else {
      // --- DRY DECK WALKING (with shallow water drag) ---
      this.locomotion = 'walk';
      this.ladderId = null;
      const shallowDrag = 1 - room.water * 0.45;
      const walkSpeed = 66 * speedMult * shallowDrag;
      const prevVx = this.vx;
      this.vx = damp(this.vx, input.moveX * walkSpeed, 14, dt);
      this.vy = 0;

      // Subtle squash on sharp direction reversal
      if (Math.sign(prevVx) !== 0 && Math.sign(this.vx) !== 0 && Math.sign(prevVx) !== Math.sign(this.vx) && Math.abs(prevVx) > 25) {
        this.squashX = 1.14;
        this.squashY = 0.88;
      }

      // Snap smoothly to current deck floor
      const deckFloor = this.y <= UPPER_FLOOR + 4 ? UPPER_FLOOR : LOWER_FLOOR;
      this.y = damp(this.y, deckFloor, 18, dt);

      // Sync walk cycle strictly to horizontal distance traveled (zero skating!)
      this.walkCycle += Math.abs(this.vx) * dt * 0.34;
      this.bodyTilt = damp(this.bodyTilt, clamp(this.vx / 260, -0.22, 0.22), 12, dt);

      if (room.water > 0.08 && Math.abs(this.vx) > 20 && Math.random() < 0.25) {
        sub.splashRoomWave(this.roomId, this.x, (Math.random() - 0.5) * 0.9);
      }

      this.moveAndCollide(dt, sub, false);
    }

    // Tool usage animation
    this.isUsingTool = input.useTool;
    if (this.isUsingTool && this.tool === 'wrench') {
      this.wrenchCycle += dt * 16;
    }

    // Update Verlet oxygen hose / utility strap
    this.updateStrap(dt, roomDeepWater);
  }

  private moveAndCollide(dt: number, sub: Submarine, isSwimming: boolean): void {
    const nextX = this.x + this.vx * dt;
    const minX = SUB_LEFT + 6;
    const maxX = SUB_RIGHT - 6;
    let clampedX = clamp(nextX, minX, maxX);

    // Collide with closed vertical bulkhead doors
    const bodyMidY = this.y - 8;
    for (const d of sub.doors) {
      if (d.kind !== 'door' || d.openProgress > 0.45) continue;
      if (bodyMidY >= d.y - 4 && bodyMidY <= d.y + d.h + 4) {
        const doorCenter = d.x + d.w * 0.5;
        const margin = 5;
        if (this.x < doorCenter && clampedX > doorCenter - margin) {
          clampedX = doorCenter - margin;
          this.vx = 0;
        } else if (this.x > doorCenter && clampedX < doorCenter + margin) {
          clampedX = doorCenter + margin;
          this.vx = 0;
        }
      }
    }
    this.x = clampedX;

    if (isSwimming) {
      const room = sub.rooms[this.roomId];
      const waterY = sub.getWaterSurfaceY(this.roomId, this.x);
      const minY = Math.max(room.rect.y + 12, waterY + 4);
      const maxY = room.rect.y + room.rect.h - 2;
      this.y = clamp(this.y + this.vy * dt, minY, maxY);
    }
  }

  private updateStrap(dt: number, inWater: boolean): void {
    const anchorX = this.x - this.facing * 3;
    const anchorY = this.y - 10;
    this.strap[0].x = anchorX;
    this.strap[0].y = anchorY;
    this.strap[0].ox = anchorX;
    this.strap[0].oy = anchorY;
    const grav = inWater ? 18 : 130;
    const drag = inWater ? 0.82 : 0.91;
    stepVerletChain(this.strap, 2.6, dt, grav, drag, 4, -this.vx * 1.4);
  }

  public toSnapshot(): CrewStateSnapshot {
    return {
      id: this.id,
      name: this.name,
      color: this.color,
      isPlayer: this.isPlayer,
      playerSlot: this.playerSlot,
      role: this.role,
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      facing: this.facing,
      roomId: this.roomId,
      locomotion: this.locomotion,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      oxygen: Math.round(this.oxygen),
      stamina: Math.round(this.stamina),
      hasDivingSuit: this.hasDivingSuit,
      tool: this.tool,
      activeStationId: this.activeStationId,
      caffeineTimer: this.caffeineTimer,
      stunTimer: this.stunTimer,
      sabotageCooldown: this.sabotageCooldown,
      inBrig: this.inBrig,
      alive: this.alive,
      emote: this.emote ? { ...this.emote } : null,
      stats: { ...this.stats },
    };
  }

  /**
   * Procedural Pixel-Art Crew Renderer:
   * - 2-bone IK legs (walking, climbing rungs, swimming flutter kick)
   * - 5-node Verlet air hose/strap
   * - Expressive glass helmet visor with cursor-tracking eyes
   * - 360° aiming procedural arm + tactile active tool
   * - Armored yellow diving suit overlay
   */
  public render(ctx: CanvasRenderingContext2D, time: number, isBlackout: boolean): void {
    const suitPrimary = this.hasDivingSuit ? '#facc15' : this.color.primary;
    const suitSecondary = this.hasDivingSuit ? '#a16207' : this.color.secondary;
    const visorColor = this.hasDivingSuit ? '#38bdf8' : this.color.visor;

    // 1. Render Verlet strap/air hose behind body
    ctx.strokeStyle = this.hasDivingSuit ? '#78350f' : '#334155';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    for (let i = 0; i < this.strap.length; i++) {
      const n = this.strap[i];
      if (i === 0) ctx.moveTo(n.x, n.y);
      else ctx.lineTo(n.x, n.y);
    }
    ctx.stroke();

    if (!this.alive) {
      // Knocked out / floating flat
      ctx.fillStyle = suitSecondary;
      ctx.fillRect(Math.round(this.x - 6), Math.round(this.y - 4), 12, 4);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(Math.round(this.x + 3), Math.round(this.y - 5), 4, 4);
      return;
    }

    ctx.save();
    ctx.translate(Math.round(this.x), Math.round(this.y));

    // Stunned electric skeleton flash!
    const stunFlash = this.stunTimer > 0 && Math.floor(time * 24) % 2 === 0;

    if (this.locomotion === 'swim') {
      ctx.translate(0, -8);
      ctx.rotate(this.bodyTilt);
      // Flutter-kicking IK legs behind torso
      const kickA = Math.sin(this.swimCycle) * 3.5;
      const kickB = Math.sin(this.swimCycle + Math.PI) * 3.5;
      this.drawIKLeg(ctx, -3, 1, -10, 1 + kickA, 4.5, 4.5, 1, suitSecondary);
      this.drawIKLeg(ctx, -3, -1, -10, -1 + kickB, 4.5, 4.5, -1, suitPrimary);

      // Torso horizontal
      ctx.fillStyle = stunFlash ? '#fef08a' : suitPrimary;
      ctx.fillRect(-4, -3, 8, 6);
      // Oxygen tank on back
      ctx.fillStyle = this.hasDivingSuit ? '#ca8a04' : '#64748b';
      ctx.fillRect(-3, -5, 6, 2);

      // Helmet forward
      ctx.fillStyle = stunFlash ? '#ffffff' : suitPrimary;
      ctx.fillRect(3, -4, 7, 7);
      ctx.fillStyle = visorColor;
      ctx.fillRect(6, -3, 4, 4);
      this.drawVisorEyes(ctx, 7, -1, isBlackout, time);

      // Swimming arm + tool
      this.drawToolArm(ctx, 2, 1, 0, suitPrimary, time);
      ctx.restore();
      this.renderOverlays(ctx, time);
      return;
    }

    // Standing / Walking / Climbing / Station (with hilarious waterfall knockback tumble!)
    ctx.scale(this.squashX, this.squashY);
    if (this.tumbleTimer > 0) {
      ctx.translate(0, -8);
      ctx.rotate(this.tumbleDir * (1 - this.tumbleTimer / 0.55) * Math.PI * 2);
      ctx.translate(0, 8);
    } else {
      ctx.rotate(this.bodyTilt);
    }

    // 2. Procedural 2-Bone IK Legs
    const hipY = -7;
    if (this.locomotion === 'climb') {
      const lStep = Math.sin(this.climbCycle) * 3;
      const rStep = Math.sin(this.climbCycle + Math.PI) * 3;
      this.drawIKLeg(ctx, -2, hipY, -3, -1 + lStep, 4.2, 4.2, -1, suitSecondary);
      this.drawIKLeg(ctx, 2, hipY, 3, -1 + rStep, 4.2, 4.2, 1, suitPrimary);
    } else {
      const isMoving = Math.abs(this.vx) > 5;
      const stride = isMoving ? 4.4 : 0.8;
      const lift = isMoving ? 2.4 : 0;
      const lFootX = Math.sin(this.walkCycle) * stride;
      const lFootY = -Math.max(0, Math.cos(this.walkCycle)) * lift;
      const rFootX = Math.sin(this.walkCycle + Math.PI) * stride;
      const rFootY = -Math.max(0, Math.cos(this.walkCycle + Math.PI)) * lift;
      const bend: 1 | -1 = this.facing === 1 ? -1 : 1;
      this.drawIKLeg(ctx, -1, hipY, lFootX - 1, lFootY, 4.3, 4.3, bend, suitSecondary);
      this.drawIKLeg(ctx, 1, hipY, rFootX + 1, rFootY, 4.3, 4.3, bend, suitPrimary);
    }

    // 3. Backpack / Diving Tank
    ctx.fillStyle = this.hasDivingSuit ? '#ca8a04' : '#475569';
    ctx.fillRect(this.facing === 1 ? -5 : 2, -13, 3, 6);

    // 4. Torso
    const jitter = this.caffeineTimer > 0 ? Math.round(Math.sin(time * 45)) : 0;
    ctx.fillStyle = stunFlash ? '#fef08a' : suitPrimary;
    ctx.fillRect(-3 + jitter, -13, 6, 7);
    ctx.fillStyle = suitSecondary;
    ctx.fillRect(-3 + jitter, -8, 6, 2);

    // Diving suit chest reinforcement
    if (this.hasDivingSuit) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-2 + jitter, -12, 4, 3);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(-1 + jitter, -11, 2, 1);
    }

    // 5. Round Glass Helmet & Expressive Eyes
    const headY = -19;
    ctx.fillStyle = stunFlash ? '#ffffff' : suitPrimary;
    ctx.fillRect(-4 + jitter, headY, 8, 7);
    // Helmet rim highlight
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-3 + jitter, headY, 6, 1);

    // Glass Visor
    const visorX = this.facing === 1 ? -1 + jitter : -4 + jitter;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(visorX, headY + 1, 5, 4);
    ctx.fillStyle = visorColor;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(visorX, headY + 1, 5, 4);
    ctx.globalAlpha = 1;

    this.drawVisorEyes(ctx, visorX + 1, headY + 2, isBlackout, time);

    // Helmet headlamp node
    ctx.fillStyle = isBlackout ? '#fef08a' : '#94a3b8';
    ctx.fillRect(this.facing === 1 ? 3 + jitter : -4 + jitter, headY + 1, 1, 2);

    // 6. Procedural 360° Tool Arm
    const localAim = this.aimAngle - this.bodyTilt;
    if (this.locomotion === 'climb') {
      const armReach = Math.sin(this.climbCycle) * 3;
      ctx.fillStyle = suitPrimary;
      ctx.fillRect(-4, -14 - armReach, 2, 5);
      ctx.fillRect(2, -14 + armReach, 2, 5);
    } else if (this.locomotion !== 'station') {
      this.drawToolArm(ctx, 0, -11, localAim, suitPrimary, time);
    }

    ctx.restore();
    this.renderOverlays(ctx, time);
  }

  private drawIKLeg(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    fx: number,
    fy: number,
    l1: number,
    l2: number,
    bend: 1 | -1,
    color: string
  ): void {
    const ik = solveTwoBoneIK({ x: hx, y: hy }, { x: fx, y: fy }, l1, l2, bend);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hx, hy);
    ctx.lineTo(ik.joint.x, ik.joint.y);
    ctx.lineTo(ik.end.x, ik.end.y);
    ctx.stroke();
    // Boot pixel
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(Math.round(ik.end.x - 1), Math.round(ik.end.y - 1), 3, 2);
  }

  private drawVisorEyes(
    ctx: CanvasRenderingContext2D,
    vx: number,
    vy: number,
    isBlackout: boolean,
    time: number
  ): void {
    if (this.stunTimer > 0) {
      // Dizzy spinning eyes
      const blink = Math.floor(time * 12) % 2;
      ctx.fillStyle = '#facc15';
      ctx.fillRect(vx + blink, vy, 1, 1);
      ctx.fillRect(vx + 2 - blink, vy + 1, 1, 1);
      return;
    }

    const panicked = (this.isHeadSubmerged && !this.hasDivingSuit) || isBlackout || this.hp < 35;
    if (this.isUsingTool && this.tool === 'welder') {
      // Welding squint
      ctx.fillStyle = '#67e8f9';
      ctx.fillRect(vx, vy + 1, 3, 1);
    } else if (panicked) {
      // Wide O_O terror eyes!
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(vx, vy, 1, 2);
      ctx.fillRect(vx + 2, vy, 1, 2);
    } else {
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(vx, vy + 1, 1, 1);
      ctx.fillRect(vx + 2, vy + 1, 1, 1);
    }
  }

  private drawToolArm(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    angle: number,
    suitColor: string,
    time: number
  ): void {
    ctx.save();
    ctx.translate(sx, sy);
    const ratchet = this.isUsingTool && this.tool === 'wrench' ? Math.sin(this.wrenchCycle) * 0.55 : 0;
    ctx.rotate(angle + ratchet);

    // Arm sleeve
    ctx.fillStyle = suitColor;
    ctx.fillRect(0, -1, 5, 2);

    // Active Tool Sprite
    if (this.tool === 'welder') {
      ctx.fillStyle = '#475569';
      ctx.fillRect(4, -2, 5, 3);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(9, -1, 2, 1);
      if (this.isUsingTool) {
        // Blinding plasma arc tip
        ctx.fillStyle = Math.floor(time * 30) % 2 === 0 ? '#ecfeff' : '#38bdf8';
        ctx.fillRect(10, -2, 4, 3);
      }
    } else if (this.tool === 'wrench') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(4, -1, 7, 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(10, -2, 2, 4);
    } else if (this.tool === 'extinguisher') {
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(3, -2, 6, 4);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(9, -1, 3, 2);
    } else if (this.tool === 'baton') {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(4, -1, 5, 2);
      ctx.fillStyle = this.isUsingTool ? '#facc15' : '#38bdf8';
      ctx.fillRect(9, -1, 3, 2);
    }

    ctx.restore();
  }

  private renderOverlays(ctx: CanvasRenderingContext2D, time: number): void {
    const topY = Math.round(this.y - 24);

    // Player slot / name indicator
    if (this.isPlayer) {
      ctx.fillStyle = this.playerSlot === 1 ? '#38bdf8' : '#f59e0b';
      const bob = Math.round(Math.sin(time * 6));
      ctx.fillRect(Math.round(this.x - 1), topY - 4 + bob, 3, 2);
      ctx.fillRect(Math.round(this.x), topY - 2 + bob, 1, 1);
    }

    // Low HP or Low O2 micro-bar above head
    if (this.hp < 85 || this.oxygen < 70) {
      const bx = Math.round(this.x - 6);
      const by = topY - 1;
      ctx.fillStyle = '#020617';
      ctx.fillRect(bx, by, 12, 3);
      ctx.fillStyle = this.oxygen < 40 ? '#38bdf8' : '#ef4444';
      const ratio = this.oxygen < 40 ? this.oxygen / 100 : this.hp / 100;
      ctx.fillRect(bx + 1, by + 1, Math.round(ratio * 10), 1);
    }
  }

  /**
   * Renders crisp procedural pixel-icon speech bubbles on Layer 8 above blackout shadows and station tags.
   */
  public renderEmote(ctx: CanvasRenderingContext2D, offsetY: number): void {
    if (!this.alive || !this.emote) return;
    const ex = Math.round(this.x - 18);
    const ey = Math.round(this.y + offsetY - 41);
    const borderColor =
      this.emote.type === 'fire'
        ? '#f97316'
        : this.emote.type === 'flood'
          ? '#38bdf8'
          : this.emote.type === 'power'
            ? '#facc15'
            : this.emote.type === 'coffee'
              ? '#d97706'
              : this.emote.type === 'sus'
                ? '#c084fc'
                : '#ef4444';

    ctx.fillStyle = '#07111f';
    ctx.fillRect(ex, ey, 36, 11);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(ex + 0.5, ey + 0.5, 35, 10);

    // Tiny procedural pixel icon inside left side of speech bubble
    const ix = ex + 3;
    const iy = ey + 2;
    if (this.emote.type === 'flood') {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(ix, iy + 3, 6, 3);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(ix, iy + 2, 2, 1);
      ctx.fillRect(ix + 3, iy + 2, 2, 1);
    } else if (this.emote.type === 'fire') {
      ctx.fillStyle = '#f97316';
      ctx.fillRect(ix + 1, iy + 2, 4, 4);
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(ix + 2, iy + 1, 2, 3);
    } else if (this.emote.type === 'power') {
      ctx.fillStyle = '#facc15';
      ctx.fillRect(ix + 2, iy, 3, 2);
      ctx.fillRect(ix + 1, iy + 2, 3, 2);
      ctx.fillRect(ix + 2, iy + 4, 2, 2);
    } else if (this.emote.type === 'coffee') {
      ctx.fillStyle = '#d97706';
      ctx.fillRect(ix + 1, iy + 2, 4, 4);
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(ix + 2, iy, 1, 1);
      ctx.fillRect(ix + 4, iy + 1, 1, 1);
    } else if (this.emote.type === 'sus') {
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(ix + 1, iy, 4, 1);
      ctx.fillRect(ix + 4, iy + 1, 1, 2);
      ctx.fillRect(ix + 2, iy + 3, 2, 1);
      ctx.fillRect(ix + 2, iy + 5, 2, 1);
    } else {
      // Skull SOS icon
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(ix + 1, iy + 1, 4, 4);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(ix + 1, iy + 2, 1, 1);
      ctx.fillRect(ix + 4, iy + 2, 1, 1);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 6px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(this.emote.text, ex + 11, ey + 8);
  }
}
