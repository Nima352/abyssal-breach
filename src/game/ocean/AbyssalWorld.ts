import { clamp, createVerletChain, damp, dist, stepVerletChain } from '../math';
import {
  SUB_BOTTOM,
  SUB_BOW_TIP,
  SUB_LEFT,
  SUB_RIGHT,
  SUB_TOP,
  Submarine,
} from '../sub/Submarine';
import {
  MonsterEntity,
  MonsterType,
  RoomId,
  SonarWave,
  TrenchObstacle,
  TurretProjectile,
  VIRTUAL_HEIGHT,
  VIRTUAL_WIDTH,
} from '../types';

export interface OceanImpactEvent {
  kind:
    | 'crawler_breach'
    | 'jelly_shock'
    | 'leviathan_ram'
    | 'rock_scrape'
    | 'leviathan_roar'
    | 'monster_hit'
    | 'monster_killed';
  roomId: RoomId;
  x: number;
  y: number;
  damage: number;
  ownerId?: string;
}

interface MarineSnow {
  x: number;
  y: number;
  size: number;
  speed: number;
  glow: boolean;
  phase: number;
}

interface BioVent {
  x: number;
  y: number;
  height: number;
  hue: string;
  phase: number;
}

export class AbyssalWorld {
  public monsters: MonsterEntity[] = [];
  public projectiles: TurretProjectile[] = [];
  public sonarWaves: SonarWave[] = [];
  public obstacles: TrenchObstacle[] = [];
  public impactEvents: OceanImpactEvent[] = [];

  public scrollX = 0;
  public monstersSlain = 0;
  private entityCounter = 1;
  private marineSnow: MarineSnow[] = [];
  private bioVents: BioVent[] = [];
  private topRidge: number[] = [];
  private bottomRidge: number[] = [];

  constructor() {
    this.initBackdrop();
  }

  public reset(): void {
    this.monsters = [];
    this.projectiles = [];
    this.sonarWaves = [];
    this.obstacles = [];
    this.impactEvents = [];
    this.scrollX = 0;
    this.monstersSlain = 0;
  }

  private initBackdrop(): void {
    for (let i = 0; i < 65; i++) {
      this.marineSnow.push({
        x: Math.random() * VIRTUAL_WIDTH,
        y: Math.random() * VIRTUAL_HEIGHT,
        size: Math.random() < 0.25 ? 2 : 1,
        speed: 12 + Math.random() * 26,
        glow: Math.random() < 0.28,
        phase: Math.random() * Math.PI * 2,
      });
    }
    for (let i = 0; i < 8; i++) {
      this.bioVents.push({
        x: i * 72 + Math.random() * 40,
        y: VIRTUAL_HEIGHT - 14 - Math.random() * 14,
        height: 10 + Math.random() * 16,
        hue: i % 2 === 0 ? '#22d3ee' : '#34d399',
        phase: Math.random() * Math.PI * 2,
      });
    }
    for (let i = 0; i <= 48; i++) {
      this.topRidge.push(14 + Math.sin(i * 0.55) * 9 + Math.cos(i * 1.3) * 5);
      this.bottomRidge.push(18 + Math.sin(i * 0.48 + 1.2) * 11 + Math.cos(i * 1.1) * 6);
    }
  }

  public emitSonarPing(sub: Submarine, color: 'green' | 'crimson' = 'green', originX?: number, originY?: number): void {
    this.sonarWaves.push({
      x: originX ?? SUB_BOW_TIP - 4,
      y: originY ?? 135 + sub.verticalOffset,
      radius: 8,
      maxRadius: color === 'crimson' ? 320 : 440,
      alpha: 1,
      color,
    });
    if (color === 'green') {
      for (const m of this.monsters) {
        if (m.alive) {
          m.revealedTimer = Math.max(m.revealedTimer, 4.5);
        }
      }
    }
  }

  public fireTurret(
    turret: 'dorsal' | 'ventral',
    angle: number,
    sub: Submarine,
    ownerId: string
  ): TurretProjectile {
    const anchor = turret === 'dorsal' ? sub.dorsalTurretAnchor : sub.ventralTurretAnchor;
    const ox = anchor.x + Math.cos(angle) * 13;
    const oy = anchor.y + sub.verticalOffset + Math.sin(angle) * 13;
    const speed = 250;
    const proj: TurretProjectile = {
      id: `proj_${this.entityCounter++}`,
      x: ox,
      y: oy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      ownerId,
      life: 1.8,
      turret,
    };
    this.projectiles.push(proj);
    return proj;
  }

  public spawnObstacle(sub: Submarine): void {
    const isTop = Math.random() < 0.5;
    const y = isTop ? 36 + Math.random() * 48 : VIRTUAL_HEIGHT - 36 - Math.random() * 48;
    this.obstacles.push({
      id: `obs_${this.entityCounter++}`,
      x: VIRTUAL_WIDTH + 24,
      y,
      radius: 8 + Math.random() * 5,
      kind: Math.random() < 0.45 ? 'mine' : 'rock',
      hit: false,
    });
  }

  public spawnMonster(type: MonsterType, sub: Submarine): MonsterEntity {
    const fromRight = Math.random() < 0.7;
    const topHalf = Math.random() < 0.5;
    let x = fromRight ? VIRTUAL_WIDTH + 28 : -28;
    let y = topHalf ? 22 + Math.random() * 38 : VIRTUAL_HEIGHT - 22 - Math.random() * 38;

    if (type === 'leviathan') {
      x = VIRTUAL_WIDTH + 60;
      y = 46;
    }

    const segments = [];
    const tentacles = [];

    if (type === 'leviathan') {
      // 14-segment massive procedural IK sea serpent!
      for (let i = 0; i < 14; i++) {
        segments.push({ x: x + i * 9.5, y });
      }
    } else if (type === 'jelly') {
      for (let t = 0; t < 4; t++) {
        tentacles.push(createVerletChain(x + (t - 1.5) * 4, y + 6, 7, 3.2, true, false));
      }
    }

    const maxHp = type === 'leviathan' ? 240 : type === 'jelly' ? 42 : 32;
    const radius = type === 'leviathan' ? 14 : type === 'jelly' ? 10 : 8;

    const m: MonsterEntity = {
      id: `mon_${this.entityCounter++}`,
      type,
      x,
      y,
      vx: 0,
      vy: 0,
      hp: maxHp,
      maxHp,
      radius,
      phase: Math.random() * Math.PI * 2,
      revealedTimer: type === 'leviathan' ? 5.0 : 1.5,
      latchedRoomId: null,
      latchOffsetX: 0,
      latchOffsetY: 0,
      attackTimer: type === 'leviathan' ? 4.0 : 1.6,
      telegraphTimer: 0,
      hitFlashTimer: 0,
      koTimer: 0,
      alive: true,
      segments,
      tentacles,
      targetAngle: Math.PI,
      chargeState: 'prowl',
    };

    // Ensure non-overlapping spawn relative to sub
    if (y > SUB_TOP + sub.verticalOffset - 10 && y < SUB_BOTTOM + sub.verticalOffset + 10) {
      y = topHalf ? 26 : VIRTUAL_HEIGHT - 26;
      m.y = y;
    }

    this.monsters.push(m);
    return m;
  }

  public getActiveLeviathan(): MonsterEntity | undefined {
    return this.monsters.find((m) => m.type === 'leviathan' && m.alive && m.koTimer <= 0);
  }

  public step(dt: number, sub: Submarine, isTitleDemo = false): void {
    this.impactEvents.length = 0;
    const speedFactor = isTitleDemo ? 0.55 : sub.forwardSpeed * (sub.blackout ? 0.35 : 1);
    this.scrollX += 26 * speedFactor * dt;

    // 1. Marine snow drift
    for (const p of this.marineSnow) {
      p.x -= p.speed * speedFactor * dt;
      p.y += Math.sin(p.phase + this.scrollX * 0.03) * 4 * dt;
      if (p.x < -4) {
        p.x = VIRTUAL_WIDTH + 4;
        p.y = Math.random() * VIRTUAL_HEIGHT;
      }
    }

    // 2. Bio-vents scroll
    for (const v of this.bioVents) {
      v.x -= 16 * speedFactor * dt;
      if (v.x < -20) {
        v.x = VIRTUAL_WIDTH + 20 + Math.random() * 45;
      }
    }

    // 3. Sonar Waves expand
    for (let i = this.sonarWaves.length - 1; i >= 0; i--) {
      const w = this.sonarWaves[i];
      w.radius += (w.color === 'crimson' ? 310 : 260) * dt;
      w.alpha = clamp(1 - w.radius / w.maxRadius, 0, 1);
      if (w.radius >= w.maxRadius) {
        this.sonarWaves.splice(i, 1);
      }
    }

    if (isTitleDemo) {
      // Gently animate showcase bioluminescent jelly ahead of the sweeping bow floodlight!
      for (const m of this.monsters) {
        if (m.type !== 'jelly') continue;
        m.phase += dt * 4.5;
        m.x = 445 + Math.sin(m.phase * 0.25) * 18;
        m.y = 128 + Math.sin(m.phase * 0.42) * 34;
        for (let t = 0; t < m.tentacles.length; t++) {
          const chain = m.tentacles[t];
          chain[0].x = m.x + (t - 1.5) * 4;
          chain[0].y = m.y + 5;
          chain[0].ox = chain[0].x;
          chain[0].oy = chain[0].y;
          stepVerletChain(chain, 3.3, dt, 30, 0.9, 3, Math.sin(m.phase + t) * 14 - 8);
        }
      }
      return;
    }

    // 4. Trench Obstacles (rocks & mines)
    const subCenterY = 135 + sub.verticalOffset;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const ob = this.obstacles[i];
      ob.x -= 48 * speedFactor * dt;
      if (ob.x < -30) {
        this.obstacles.splice(i, 1);
        continue;
      }
      if (!ob.hit) {
        const hitX = ob.x + ob.radius > SUB_LEFT && ob.x - ob.radius < SUB_BOW_TIP - 8;
        const hitY = ob.y + ob.radius > SUB_TOP + sub.verticalOffset && ob.y - ob.radius < SUB_BOTTOM + sub.verticalOffset;
        if (hitX && hitY) {
          ob.hit = true;
          const isTop = ob.y < subCenterY;
          const roomId: RoomId =
            ob.x < 175
              ? isTop ? 'oxygen_bay' : 'reactor'
              : ob.x < 290
                ? isTop ? 'gunnery' : 'medbay'
                : isTop ? 'bridge' : 'ballast';
          this.impactEvents.push({
            kind: 'rock_scrape',
            roomId,
            x: clamp(ob.x, SUB_LEFT + 12, SUB_RIGHT - 12),
            y: isTop ? SUB_TOP + 10 : SUB_BOTTOM - 12,
            damage: ob.kind === 'mine' ? 12 : 6,
          });
          this.obstacles.splice(i, 1);
        }
      }
    }

    // 5. Turret Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0 || p.x < -20 || p.x > VIRTUAL_WIDTH + 20 || p.y < -20 || p.y > VIRTUAL_HEIGHT + 20) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Hit mines
      let consumed = false;
      for (let oi = this.obstacles.length - 1; oi >= 0; oi--) {
        const ob = this.obstacles[oi];
        if (ob.kind === 'mine' && dist(p.x, p.y, ob.x, ob.y) < ob.radius + 4) {
          this.obstacles.splice(oi, 1);
          consumed = true;
          break;
        }
      }
      if (consumed) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Hit monsters
      for (const m of this.monsters) {
        if (!m.alive || m.koTimer > 0) continue;
        let hit = dist(p.x, p.y, m.x, m.y) < m.radius + 5;
        if (!hit && m.type === 'leviathan') {
          for (let s = 1; s < Math.min(8, m.segments.length); s++) {
            if (dist(p.x, p.y, m.segments[s].x, m.segments[s].y) < 11) {
              hit = true;
              break;
            }
          }
        }
        if (hit) {
          m.hp -= 12;
          m.hitFlashTimer = 0.08;
          m.revealedTimer = Math.max(m.revealedTimer, 3.0);
          if (m.type === 'crawler' && m.latchedRoomId && Math.random() < 0.35) {
            m.latchedRoomId = null; // knock crawler off hull
            m.vy = m.y < subCenterY ? -45 : 45;
          }
          if (m.hp <= 0) {
            m.koTimer = 0.45;
            this.monstersSlain++;
            this.impactEvents.push({
              kind: 'monster_killed',
              roomId: 'gunnery',
              x: m.x,
              y: m.y,
              damage: 12,
              ownerId: p.ownerId,
            });
          } else {
            this.impactEvents.push({
              kind: 'monster_hit',
              roomId: 'gunnery',
              x: p.x,
              y: p.y,
              damage: 12,
              ownerId: p.ownerId,
            });
          }
          (m as MonsterEntity & { lastHitBy?: string }).lastHitBy = p.ownerId;
          this.projectiles.splice(i, 1);
          break;
        }
      }
    }

    // 6. Step Monsters (3 Distinct AI Policies!)
    for (let i = this.monsters.length - 1; i >= 0; i--) {
      const m = this.monsters[i];
      if (m.hitFlashTimer > 0) m.hitFlashTimer = Math.max(0, m.hitFlashTimer - dt);
      if (m.revealedTimer > 0) m.revealedTimer = Math.max(0, m.revealedTimer - dt);
      m.phase += dt * 6;

      // KO dissolve transition
      if (m.koTimer > 0) {
        m.koTimer -= dt;
        m.y += 22 * dt;
        m.x -= 18 * dt;
        if (m.koTimer <= 0) {
          m.alive = false;
          this.monsters.splice(i, 1);
        }
        continue;
      }

      if (m.type === 'crawler') {
        this.stepCrawler(m, dt, sub);
      } else if (m.type === 'jelly') {
        this.stepJelly(m, dt, sub);
      } else if (m.type === 'leviathan') {
        this.stepLeviathan(m, dt, sub);
      }
    }
  }

  private stepCrawler(m: MonsterEntity, dt: number, sub: Submarine): void {
    const subTopY = SUB_TOP + sub.verticalOffset;
    const subBotY = SUB_BOTTOM + sub.verticalOffset;

    if (m.latchedRoomId) {
      // Cling to hull and chew breaches!
      m.x = m.latchOffsetX;
      m.y = m.latchOffsetY + sub.verticalOffset;
      m.attackTimer -= dt;
      if (m.attackTimer <= 0) {
        m.attackTimer = 3.8;
        this.impactEvents.push({
          kind: 'crawler_breach',
          roomId: m.latchedRoomId,
          x: clamp(m.x, SUB_LEFT + 10, SUB_RIGHT - 10),
          y: m.y < 135 + sub.verticalOffset ? 86 : 184,
          damage: 4,
        });
      }
      return;
    }

    // Swim aggressively toward top or bottom exterior hull plate
    const attachTop = m.y < 135 + sub.verticalOffset;
    const targetX = clamp(m.x, SUB_LEFT + 28, SUB_RIGHT - 28);
    const targetY = attachTop ? subTopY - 3 : subBotY + 3;
    const dx = targetX - m.x;
    const dy = targetY - m.y;
    const d = Math.hypot(dx, dy) || 1;

    const speed = 44;
    m.vx = damp(m.vx, (dx / d) * speed, 4, dt);
    m.vy = damp(m.vy, (dy / d) * speed, 4, dt);
    m.x += m.vx * dt;
    m.y += m.vy * dt;

    if (d < 10 && m.x > SUB_LEFT + 14 && m.x < SUB_RIGHT - 14) {
      const roomId: RoomId =
        m.x < 172
          ? attachTop ? 'oxygen_bay' : 'reactor'
          : m.x < 286
            ? attachTop ? 'gunnery' : 'medbay'
            : attachTop ? 'bridge' : 'ballast';
      m.latchedRoomId = roomId;
      m.latchOffsetX = m.x;
      m.latchOffsetY = attachTop ? SUB_TOP - 3 : SUB_BOTTOM + 3;
      m.attackTimer = 1.4;
      m.revealedTimer = Math.max(m.revealedTimer, 3.0);
    }
  }

  private stepJelly(m: MonsterEntity, dt: number, sub: Submarine): void {
    // Pulsing rhythmic propulsion toward submarine power/upper deck
    const pulse = 0.5 + Math.max(0, Math.sin(m.phase * 0.75)) * 1.1;
    const targetX = 165; // gravitates toward Junction & Reactor side!
    const targetY = 135 + sub.verticalOffset + Math.sin(m.phase * 0.35) * 58;
    const dx = targetX - m.x;
    const dy = targetY - m.y;
    const d = Math.hypot(dx, dy) || 1;

    m.vx = damp(m.vx, (dx / d) * 28 * pulse, 2.5, dt);
    m.vy = damp(m.vy, (dy / d) * 26 * pulse, 2.5, dt);
    m.x += m.vx * dt;
    m.y += m.vy * dt;

    // Step 4 Verlet tentacles
    for (let t = 0; t < m.tentacles.length; t++) {
      const chain = m.tentacles[t];
      chain[0].x = m.x + (t - 1.5) * 4;
      chain[0].y = m.y + 5;
      chain[0].ox = chain[0].x;
      chain[0].oy = chain[0].y;
      stepVerletChain(chain, 3.4, dt, 35, 0.88, 3, -m.vx * 1.2 + Math.sin(m.phase + t) * 14);
    }

    // Contact with hull discharges electrical shock!
    m.attackTimer -= dt;
    const nearHull =
      m.x > SUB_LEFT - 12 &&
      m.x < SUB_RIGHT + 12 &&
      m.y > SUB_TOP + sub.verticalOffset - 14 &&
      m.y < SUB_BOTTOM + sub.verticalOffset + 14;
    if (nearHull && m.attackTimer <= 0) {
      m.attackTimer = 4.2;
      m.vy = m.y < 135 + sub.verticalOffset ? -42 : 42; // bounce back slightly
      this.impactEvents.push({
        kind: 'jelly_shock',
        roomId: m.y < 135 + sub.verticalOffset ? 'oxygen_bay' : 'reactor',
        x: m.x,
        y: m.y,
        damage: 5,
      });
    }
  }

  private stepLeviathan(m: MonsterEntity, dt: number, sub: Submarine): void {
    const subCenterX = 230;
    const subCenterY = 135 + sub.verticalOffset;

    if (m.chargeState === 'prowl') {
      // Circle wide around the submarine in the darkness
      m.targetAngle += dt * 0.72;
      const orbitX = subCenterX + Math.cos(m.targetAngle) * 195;
      const orbitY = clamp(subCenterY + Math.sin(m.targetAngle) * 105, 22, VIRTUAL_HEIGHT - 22);
      const dx = orbitX - m.x;
      const dy = orbitY - m.y;
      const d = Math.hypot(dx, dy) || 1;
      m.vx = damp(m.vx, (dx / d) * 78, 3, dt);
      m.vy = damp(m.vy, (dy / d) * 78, 3, dt);

      m.attackTimer -= dt;
      if (m.attackTimer <= 0) {
        m.chargeState = 'telegraph';
        m.telegraphTimer = 1.25;
        m.revealedTimer = 5.0;
        // Dramatic crimson sonar warning spike right before the Leviathan rams!
        this.emitSonarPing(sub, 'crimson', m.x, m.y);
        this.impactEvents.push({
          kind: 'leviathan_roar',
          roomId: 'bridge',
          x: m.x,
          y: m.y,
          damage: 0,
        });
      }
    } else if (m.chargeState === 'telegraph') {
      // Pause, glow golden eyes, and coil toward sub!
      m.vx = damp(m.vx, 0, 6, dt);
      m.vy = damp(m.vy, 0, 6, dt);
      m.telegraphTimer -= dt;
      if (m.telegraphTimer <= 0) {
        m.chargeState = 'charge';
        m.attackTimer = 1.85;
        const dx = subCenterX - m.x;
        const dy = subCenterY - m.y;
        const d = Math.hypot(dx, dy) || 1;
        m.vx = (dx / d) * 142;
        m.vy = (dy / d) * 142;
      }
    } else if (m.chargeState === 'charge') {
      m.attackTimer -= dt;
      const hitHull =
        m.x > SUB_LEFT - 4 &&
        m.x < SUB_RIGHT + 14 &&
        m.y > SUB_TOP + sub.verticalOffset - 4 &&
        m.y < SUB_BOTTOM + sub.verticalOffset + 4;

      if (hitHull) {
        const isTop = m.y < subCenterY;
        const roomId: RoomId =
          m.x < 172
            ? isTop ? 'oxygen_bay' : 'reactor'
            : m.x < 286
              ? isTop ? 'gunnery' : 'medbay'
              : isTop ? 'bridge' : 'ballast';
        this.impactEvents.push({
          kind: 'leviathan_ram',
          roomId,
          x: clamp(m.x, SUB_LEFT + 14, SUB_RIGHT - 14),
          y: isTop ? 86 : 184,
          damage: 11,
        });
        m.chargeState = 'retreat';
        m.attackTimer = 2.6;
        m.vx = -m.vx * 0.55;
        m.vy = (isTop ? -1 : 1) * 75;
      } else if (m.attackTimer <= 0) {
        m.chargeState = 'retreat';
        m.attackTimer = 1.8;
      }
    } else {
      // Retreat back to outer orbit
      m.attackTimer -= dt;
      if (m.attackTimer <= 0) {
        m.chargeState = 'prowl';
        m.attackTimer = 4.8;
      }
    }

    m.x += m.vx * dt;
    m.y = clamp(m.y + m.vy * dt, 16, VIRTUAL_HEIGHT - 16);

    // 12-segment procedural IK spine following the head with undulating swimming wave!
    if (m.segments.length > 0) {
      m.segments[0].x = m.x;
      m.segments[0].y = m.y;
      const segSpacing = 9.5;
      for (let s = 1; s < m.segments.length; s++) {
        const prev = m.segments[s - 1];
        const curr = m.segments[s];
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const d = Math.hypot(dx, dy) || 1;
        const nx = dx / d;
        const ny = dy / d;
        // Perpendicular swimming undulation
        const wave = Math.sin(m.phase * 1.4 - s * 0.65) * 1.4;
        curr.x = prev.x + nx * segSpacing - ny * wave;
        curr.y = prev.y + ny * segSpacing + nx * wave;
      }
    }
  }

  /**
   * Render Layer 1: Deep abyssal ocean gradient, parallax trench ridges, marine snow, bioluminescent vents.
   */
  public renderBackdrop(ctx: CanvasRenderingContext2D, time: number, depth: number): void {
    // Abyssal depth-reactive gradient
    const depthRatio = clamp((depth - 1200) / 2000, 0, 1);
    const grad = ctx.createLinearGradient(0, 0, 0, VIRTUAL_HEIGHT);
    grad.addColorStop(0, depthRatio > 0.6 ? '#010409' : '#030c18');
    grad.addColorStop(0.5, depthRatio > 0.6 ? '#030914' : '#061526');
    grad.addColorStop(1, '#01040a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

    // Far parallax trench silhouette walls (upper ceiling & lower abyssal floor)
    this.drawRidge(ctx, this.topRidge, true, this.scrollX * 0.35, '#071524', 0);
    this.drawRidge(ctx, this.bottomRidge, false, this.scrollX * 0.45, '#061220', 0);
    this.drawRidge(ctx, this.bottomRidge, false, this.scrollX * 0.85, '#040c16', -6);

    // Swaying bioluminescent deep-sea vents / flora on trench floor
    for (const v of this.bioVents) {
      const sway = Math.sin(time * 2.2 + v.phase) * 3;
      ctx.strokeStyle = '#0f2942';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(v.x, VIRTUAL_HEIGHT);
      ctx.quadraticCurveTo(v.x + sway, v.y + v.height * 0.4, v.x + sway * 1.3, v.y);
      ctx.stroke();
      // Glowing bulb tip
      ctx.fillStyle = v.hue;
      ctx.globalAlpha = 0.55 + Math.sin(time * 3.5 + v.phase) * 0.3;
      ctx.fillRect(Math.round(v.x + sway * 1.3 - 1), Math.round(v.y - 1), 3, 3);
      ctx.globalAlpha = 1;
    }

    // Drifting marine snow & glowing plankton
    for (const p of this.marineSnow) {
      ctx.fillStyle = p.glow ? 'rgba(56, 189, 248, 0.42)' : 'rgba(148, 163, 184, 0.22)';
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
  }

  private drawRidge(
    ctx: CanvasRenderingContext2D,
    heights: number[],
    isTop: boolean,
    offset: number,
    color: string,
    extraY: number
  ): void {
    const step = 16;
    const count = heights.length;
    const shift = ((offset % (step * count)) + step * count) % (step * count);

    ctx.fillStyle = color;
    ctx.beginPath();
    if (isTop) {
      ctx.moveTo(0, 0);
      for (let x = -step; x <= VIRTUAL_WIDTH + step; x += step) {
        const idx = Math.floor(((x + shift) / step) % count);
        const h = heights[(idx + count) % count] + extraY;
        ctx.lineTo(x, h);
      }
      ctx.lineTo(VIRTUAL_WIDTH, 0);
    } else {
      ctx.moveTo(0, VIRTUAL_HEIGHT);
      for (let x = -step; x <= VIRTUAL_WIDTH + step; x += step) {
        const idx = Math.floor(((x + shift) / step) % count);
        const h = heights[(idx + count) % count] + extraY;
        ctx.lineTo(x, VIRTUAL_HEIGHT - h);
      }
      ctx.lineTo(VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    }
    ctx.closePath();
    ctx.fill();
  }

  /**
   * Render Layer 2: Exterior bow floodlight beam, obstacles, monsters, turret tracers, and active sonar rings.
   */
  public renderExteriorEntities(ctx: CanvasRenderingContext2D, sub: Submarine, time: number): void {
    const subY = sub.verticalOffset;

    // 1. Sweeping Exterior Bow Nose Floodlight Cone piercing the dark abyss!
    if (!sub.blackout) {
      ctx.save();
      const noseX = SUB_BOW_TIP - 2;
      const noseY = 135 + subY;
      ctx.translate(noseX, noseY);
      ctx.rotate(sub.floodlightSweep);
      const grad = ctx.createLinearGradient(0, 0, 140, 0);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
      grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.14)');
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(142, -52);
      ctx.lineTo(142, 52);
      ctx.lineTo(0, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 2. Trench Rocks & Naval Mines
    for (const ob of this.obstacles) {
      const ox = Math.round(ob.x);
      const oy = Math.round(ob.y);
      if (ob.kind === 'mine') {
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(ox, oy, ob.radius * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#64748b';
        ctx.fillRect(ox - ob.radius, oy - 1, ob.radius * 2, 2);
        ctx.fillRect(ox - 1, oy - ob.radius, 2, ob.radius * 2);
        ctx.fillStyle = Math.sin(time * 8 + ox) > 0 ? '#ef4444' : '#7f1d1d';
        ctx.fillRect(ox - 1, oy - 1, 3, 3);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(ox, oy, ob.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#334155';
        ctx.fillRect(ox - 3, oy - 4, 5, 3);
      }
    }

    // 3. Procedural Deep-Sea Monsters
    for (const m of this.monsters) {
      this.renderMonster(ctx, m, time);
    }

    // 4. Punchy Turret Harpoon / Autocannon Tracer Bolts with glowing tails!
    for (const p of this.projectiles) {
      const angle = Math.atan2(p.vy, p.vx);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.45)';
      ctx.fillRect(-14, -1, 10, 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(-6, -1.5, 7, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, -1, 4, 2);
      ctx.restore();
    }

    // 5. Active Green Sonar Rings & Crimson Leviathan Warning Spikes
    for (const w of this.sonarWaves) {
      ctx.save();
      const isCrimson = w.color === 'crimson';
      ctx.strokeStyle = isCrimson
        ? `rgba(239, 68, 68, ${w.alpha * 0.88})`
        : `rgba(16, 185, 129, ${w.alpha * 0.78})`;
      ctx.lineWidth = isCrimson ? 2.5 : 2;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isCrimson
        ? `rgba(251, 191, 36, ${w.alpha * 0.35})`
        : `rgba(110, 231, 183, ${w.alpha * 0.3})`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(w.x, w.y, Math.max(0, w.radius - 4), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderMonster(ctx: CanvasRenderingContext2D, m: MonsterEntity, time: number): void {
    const flash = m.hitFlashTimer > 0;
    const alpha = m.koTimer > 0 ? clamp(m.koTimer / 0.45, 0, 1) : m.revealedTimer > 0 ? 1 : 0.72;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (m.type === 'crawler') {
      const x = Math.round(m.x);
      const y = Math.round(m.y);
      // 6 skittering procedural legs
      ctx.strokeStyle = flash ? '#ffffff' : '#94a3b8';
      ctx.lineWidth = 1.25;
      for (let l = -1; l <= 1; l++) {
        const wig = Math.sin(m.phase * 2.2 + l * 2) * 3;
        ctx.beginPath();
        ctx.moveTo(x + l * 4, y);
        ctx.lineTo(x + l * 7, y - 6 + wig);
        ctx.moveTo(x + l * 4, y);
        ctx.lineTo(x + l * 7, y + 6 - wig);
        ctx.stroke();
      }
      // Pale armored carapace
      ctx.fillStyle = flash ? '#ffffff' : '#cbd5e1';
      ctx.fillRect(x - 6, y - 4, 12, 8);
      ctx.fillStyle = flash ? '#fef08a' : '#64748b';
      ctx.fillRect(x - 4, y - 2, 8, 4);
      // Glowing predator red eyes
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x - 4, y - 2, 2, 2);
      ctx.fillRect(x + 2, y - 2, 2, 2);
    } else if (m.type === 'jelly') {
      const x = Math.round(m.x);
      const y = Math.round(m.y);
      // 4 Verlet electric tentacles
      ctx.strokeStyle = flash ? '#ffffff' : '#22d3ee';
      ctx.lineWidth = 1.25;
      for (const chain of m.tentacles) {
        ctx.beginPath();
        for (let i = 0; i < chain.length; i++) {
          if (i === 0) ctx.moveTo(chain[i].x, chain[i].y);
          else ctx.lineTo(chain[i].x, chain[i].y);
        }
        ctx.stroke();
      }
      // Pulsing translucent dome
      const squish = Math.sin(m.phase * 0.75) * 2;
      ctx.fillStyle = flash ? '#ffffff' : 'rgba(34, 211, 238, 0.55)';
      ctx.beginPath();
      ctx.arc(x, y, 9 + squish * 0.5, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#ecfeff';
      ctx.fillRect(x - 3, y - 5, 6, 3);
    } else if (m.type === 'leviathan') {
      // Draw 14-segment undulating armored spine from tail to head with pulsing bioluminescent dorsal spines!
      const isLunging = m.chargeState === 'telegraph' || m.chargeState === 'charge';
      for (let s = m.segments.length - 1; s >= 1; s--) {
        const seg = m.segments[s];
        const r = Math.max(3.5, 12.5 - s * 0.62);
        ctx.fillStyle = flash ? '#ffffff' : s % 2 === 0 ? '#0f172a' : '#1e293b';
        ctx.beginPath();
        ctx.arc(seg.x, seg.y, r, 0, Math.PI * 2);
        ctx.fill();
        // Armor highlight band
        ctx.fillStyle = flash ? '#fef08a' : '#334155';
        ctx.fillRect(Math.round(seg.x - r * 0.5), Math.round(seg.y - r * 0.6), Math.round(r), 2);
        // Bioluminescent dorsal spines that pulse golden/crimson before a lunge!
        const pulseWave = Math.sin(time * (isLunging ? 18 : 6) - s * 0.55) > 0;
        ctx.fillStyle = isLunging
          ? pulseWave ? '#fef08a' : '#ef4444'
          : pulseWave ? '#38bdf8' : '#0284c7';
        ctx.fillRect(Math.round(seg.x - 1), Math.round(seg.y - r - 3), 2, 4);
      }

      // Massive armored Leviathan head & animated snapping jaw
      const head = m.segments[0] ?? { x: m.x, y: m.y };
      const headAngle = Math.atan2(m.vy || 0.01, m.vx || -1);
      ctx.save();
      ctx.translate(head.x, head.y);
      ctx.rotate(headAngle);
      const jawSnap =
        m.chargeState === 'telegraph'
          ? 6 + Math.sin(time * 24) * 2
          : m.chargeState === 'charge'
            ? 7
            : 2 + Math.abs(Math.sin(time * 7)) * 2.5;

      // Glowing abyssal throat inside open jaw
      if (isLunging) {
        ctx.fillStyle = '#f97316';
        ctx.fillRect(0, -1, 10, jawSnap + 1);
      }

      // Upper cranium
      ctx.fillStyle = flash ? '#ffffff' : '#0f172a';
      ctx.fillRect(-11, -11, 24, 11);
      ctx.fillStyle = '#475569';
      ctx.fillRect(-9, -10, 19, 4);
      // Lower snapping jaw
      ctx.fillStyle = flash ? '#ffffff' : '#1e293b';
      ctx.fillRect(-9, jawSnap, 20, 5);
      // Razor ivory fangs
      ctx.fillStyle = '#f8fafc';
      for (let tx = 0; tx <= 10; tx += 4) {
        ctx.fillRect(tx, 0, 2, 3);
        ctx.fillRect(tx + 1, jawSnap - 2, 2, 2);
      }
      // Blazing golden predator eyes!
      ctx.fillStyle = isLunging ? '#fef08a' : '#f59e0b';
      ctx.fillRect(4, -8, 5, 4);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(7, -7, 2, 2);
      ctx.restore();
    }

    // Sonar reveal ping brackets around revealed monsters
    if (m.revealedTimer > 0 && m.koTimer <= 0) {
      const rx = Math.round(m.x);
      const ry = Math.round(m.y);
      const pad = m.radius + 4;
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
      ctx.lineWidth = 1;
      ctx.strokeRect(rx - pad, ry - pad, pad * 2, pad * 2);
    }

    ctx.restore();
  }
}
