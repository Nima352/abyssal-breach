import { castLightCone, clamp, createVerletChain, stepVerletChain } from '../math';
import { CrewMember } from '../entities/CrewMember';
import {
  LOWER_CEILING,
  SUB_TAIL_TIP,
  Submarine,
  UPPER_CEILING,
} from '../sub/Submarine';
import { VerletNode, VIRTUAL_HEIGHT, VIRTUAL_WIDTH } from '../types';

export type ParticleKind =
  | 'water'
  | 'spark'
  | 'foam'
  | 'fire'
  | 'bubble'
  | 'electric'
  | 'smoke';

interface PooledParticle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  gravity: number;
}

const MAX_PARTICLES = 420;

export class LightingAndEffects {
  private particles: PooledParticle[] = [];
  private particleCursor = 0;
  private ceilingCables: VerletNode[][] = [];

  // Offscreen lightmap canvas for crisp 2D raycasted lighting & blackout shadows
  private lightCanvas: HTMLCanvasElement | null = null;
  private lightCtx: CanvasRenderingContext2D | null = null;
  private whiteGlowStamp: HTMLCanvasElement | null = null;
  private redGlowStamp: HTMLCanvasElement | null = null;
  private cyanGlowStamp: HTMLCanvasElement | null = null;
  private orangeGlowStamp: HTMLCanvasElement | null = null;
  private muzzleFlashes: Array<{ x: number; y: number; life: number; maxLife: number }> = [];

  // Camera shake & sim hit-stop
  public trauma = 0;
  public shakeX = 0;
  public shakeY = 0;
  public hitstopTimer = 0;

  constructor() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        kind: 'bubble',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        color: '#ffffff',
        gravity: 0,
      });
    }
    this.initCeilingCables();

    if (typeof document !== 'undefined') {
      this.lightCanvas = document.createElement('canvas');
      this.lightCanvas.width = VIRTUAL_WIDTH;
      this.lightCanvas.height = VIRTUAL_HEIGHT;
      this.lightCtx = this.lightCanvas.getContext('2d');

      this.whiteGlowStamp = this.createGlowStamp('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
      this.redGlowStamp = this.createGlowStamp('rgba(239,68,68,0.65)', 'rgba(239,68,68,0)');
      this.cyanGlowStamp = this.createGlowStamp('rgba(34,211,238,0.65)', 'rgba(34,211,238,0)');
      this.orangeGlowStamp = this.createGlowStamp('rgba(249,115,22,0.65)', 'rgba(249,115,22,0)');
    }
  }

  private createGlowStamp(inner: string, outer: string): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const gctx = c.getContext('2d');
    if (gctx) {
      const g = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      g.addColorStop(0, inner);
      g.addColorStop(0.55, inner.replace(/[\d.]+\)$/, '0.45)'));
      g.addColorStop(1, outer);
      gctx.fillStyle = g;
      gctx.fillRect(0, 0, 64, 64);
    }
    return c;
  }

  private stampGlow(
    target: CanvasRenderingContext2D,
    stamp: HTMLCanvasElement | null,
    cx: number,
    cy: number,
    radius: number,
    alpha = 1
  ): void {
    if (!stamp || alpha <= 0.01) return;
    target.globalAlpha = clamp(alpha, 0, 1);
    target.drawImage(stamp, cx - radius, cy - radius, radius * 2, radius * 2);
  }

  public reset(): void {
    for (const p of this.particles) p.active = false;
    this.muzzleFlashes.length = 0;
    this.trauma = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.hitstopTimer = 0;
    this.initCeilingCables();
  }

  public emitMuzzleFlash(x: number, y: number): void {
    this.muzzleFlashes.push({ x, y, life: 0.14, maxLife: 0.14 });
    if (this.muzzleFlashes.length > 8) this.muzzleFlashes.shift();
  }

  private initCeilingCables(): void {
    // Hanging Verlet cables across upper & lower ceilings that sway when hull takes hits!
    const anchors: Array<[number, number, number, number]> = [
      [74, UPPER_CEILING + 2, 118, UPPER_CEILING + 2],
      [184, UPPER_CEILING + 2, 232, UPPER_CEILING + 2],
      [314, UPPER_CEILING + 2, 360, UPPER_CEILING + 2],
      [76, LOWER_CEILING + 2, 132, LOWER_CEILING + 2],
      [192, LOWER_CEILING + 2, 250, LOWER_CEILING + 2],
      [318, LOWER_CEILING + 2, 376, LOWER_CEILING + 2],
    ];
    this.ceilingCables = anchors.map(([x1, y1, x2, y2]) =>
      createVerletChain(x1, y1, 7, Math.hypot(x2 - x1, y2 - y1) / 5.4, true, true, x2, y2)
    );
  }

  public addShake(amount: number, hitstopSec = 0): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
    if (hitstopSec > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, hitstopSec);
    }
    // Jolt all hanging ceiling cables!
    for (const cable of this.ceilingCables) {
      for (let i = 1; i < cable.length - 1; i++) {
        cable[i].ox -= (Math.random() - 0.5) * amount * 5;
        cable[i].oy -= Math.random() * amount * 3;
      }
    }
  }

  public spawnParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: string,
    gravity: number
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.life = life;
    p.maxLife = life;
    p.size = size;
    p.color = color;
    p.gravity = gravity;
  }

  public emitWeldSparks(x: number, y: number, count = 4): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 35 + Math.random() * 70;
      this.spawnParticle(
        'spark',
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp - 20,
        0.25 + Math.random() * 0.3,
        Math.random() < 0.35 ? 2 : 1,
        Math.random() < 0.4 ? '#fef08a' : '#f97316',
        160
      );
    }
  }

  public emitExtinguisherFoam(x: number, y: number, angle: number, count = 4): void {
    for (let i = 0; i < count; i++) {
      const spread = angle + (Math.random() - 0.5) * 0.45;
      const sp = 55 + Math.random() * 40;
      this.spawnParticle(
        'foam',
        x,
        y,
        Math.cos(spread) * sp,
        Math.sin(spread) * sp,
        0.35 + Math.random() * 0.25,
        2 + Math.floor(Math.random() * 2),
        Math.random() < 0.5 ? '#f8fafc' : '#cbd5e1',
        -12
      );
    }
  }

  public emitElectricBurst(x: number, y: number, count = 10): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 25 + Math.random() * 65;
      this.spawnParticle(
        'electric',
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        0.18 + Math.random() * 0.2,
        2,
        Math.random() < 0.5 ? '#facc15' : '#38bdf8',
        20
      );
    }
  }

  public emitExplosionBurst(x: number, y: number, count = 18, color = '#f97316'): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 20 + Math.random() * 85;
      this.spawnParticle(
        'spark',
        x,
        y,
        Math.cos(a) * sp,
        Math.sin(a) * sp,
        0.3 + Math.random() * 0.35,
        2,
        i % 3 === 0 ? '#fef08a' : color,
        40
      );
    }
  }

  public step(dt: number, realDt: number, sub: Submarine, crew: CrewMember[]): void {
    // Camera shake always ticks in realDt so hitstop feels snappy!
    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - 1.9 * realDt);
      const mag = this.trauma * this.trauma * 7.5;
      this.shakeX = (Math.random() * 2 - 1) * mag;
      this.shakeY = (Math.random() * 2 - 1) * mag;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
    }

    // Update turret muzzle flash blooms
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= realDt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }

    // Step hanging Verlet ceiling cables & emit sparks when damaged or blackout!
    for (const cable of this.ceilingCables) {
      const segLen = Math.hypot(
        cable[cable.length - 1].x - cable[0].x,
        cable[cable.length - 1].y - cable[0].y
      ) / 5.4;
      stepVerletChain(cable, segLen, dt, 85, 0.94, 4, this.shakeX * 38);

      const sparkChance = sub.blackout ? 0.045 : sub.hullIntegrity < 75 ? 0.018 : 0.002;
      if (Math.random() < sparkChance) {
        const mid = cable[Math.floor(cable.length * 0.5)];
        this.emitElectricBurst(mid.x, mid.y, 4);
      }
    }

    // Emit intense splash droplets during bulkhead door waterfall surges!
    for (const d of sub.doors) {
      if (d.kind === 'door' && d.openProgress > 0.2 && (d.surgeTimer > 0 || d.waterfallIntensity > 0.3)) {
        const dir = d.surgeTimer > 0 ? d.surgeDir || 1 : d.flowDirection || 1;
        const count = d.surgeTimer > 0 ? 3 : 1;
        for (let k = 0; k < count; k++) {
          this.spawnParticle(
            'water',
            d.x + (dir > 0 ? d.w : 0),
            d.y + d.h - 4 - Math.random() * 18,
            dir * (48 + Math.random() * 55),
            -18 - Math.random() * 25,
            0.38 + Math.random() * 0.22,
            Math.random() < 0.45 ? 2 : 1,
            Math.random() < 0.4 ? '#ffffff' : '#38bdf8',
            180
          );
        }
      }
    }

    // Emit pressurized water breach jets & dynamic surface splash droplets!
    for (const b of sub.breaches) {
      if (Math.random() < 0.95) {
        const spread = (Math.random() - 0.5) * 0.38;
        const baseAngle = Math.atan2(b.normalY, b.normalX) + spread;
        const speed = 62 + Math.random() * 48 * b.severity;
        this.spawnParticle(
          'water',
          b.x,
          b.y,
          Math.cos(baseAngle) * speed,
          Math.sin(baseAngle) * speed - 8,
          0.44 + Math.random() * 0.25,
          Math.random() < 0.45 ? 2 : 1,
          Math.random() < 0.45 ? '#ffffff' : '#38bdf8',
          175
        );
      }
      // Surface splash crown droplets where jet hits the water
      const room = sub.rooms[b.roomId];
      if (room && Math.random() < 0.45) {
        const ix = clamp(b.x + b.normalX * (22 + b.severity * 16), room.rect.x + 4, room.rect.x + room.rect.w - 4);
        const sy = sub.getWaterSurfaceY(b.roomId, ix);
        this.spawnParticle(
          'water',
          ix,
          sy - 1,
          (Math.random() - 0.5) * 34,
          -20 - Math.random() * 24,
          0.26,
          1,
          '#e0f2fe',
          160
        );
      }
    }

    // Emit room fire flames & rising smoke
    for (const id of sub.getInteriorRoomIds()) {
      const r = sub.rooms[id];
      if (r.fire > 0.08 && Math.random() < 0.7) {
        const fx = r.fireX + (Math.random() - 0.5) * 16 * r.fire;
        const fy = r.rect.y + r.rect.h - 2;
        this.spawnParticle(
          'fire',
          fx,
          fy,
          (Math.random() - 0.5) * 12,
          -22 - Math.random() * 24 * r.fire,
          0.35 + Math.random() * 0.25,
          2 + Math.floor(Math.random() * 2),
          Math.random() < 0.4 ? '#fef08a' : Math.random() < 0.7 ? '#f97316' : '#ef4444',
          -15
        );
      }
    }

    // Emit crew underwater oxygen bubbles & exterior propeller wake bubbles
    for (const c of crew) {
      if (c.alive && c.isHeadSubmerged && Math.random() < (c.hasDivingSuit ? 0.26 : 0.55)) {
        const head = c.getHeadPosition();
        this.spawnParticle(
          'bubble',
          head.x + (Math.random() - 0.5) * 5,
          head.y - 2,
          (Math.random() - 0.5) * 10,
          -18 - Math.random() * 16,
          0.85,
          Math.random() < 0.3 ? 2 : 1,
          '#e0f2fe',
          -12
        );
      }
    }

    if (Math.random() < 0.55) {
      this.spawnParticle(
        'bubble',
        SUB_TAIL_TIP - 4,
        135 + (Math.random() - 0.5) * 12,
        -35 - Math.random() * 25,
        (Math.random() - 0.5) * 12,
        0.85,
        Math.random() < 0.3 ? 2 : 1,
        'rgba(186, 230, 253, 0.65)',
        -12
      );
    }

    // Update active pooled particles in-place (Zero GC!)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.kind === 'foam') {
        p.vx *= 0.94;
        p.vy *= 0.94;
      } else if (p.kind === 'spark') {
        // Bounce sparks off deck floors
        if (p.y > 131 && p.y < 134 && p.vy > 0) {
          p.y = 131;
          p.vy *= -0.45;
        } else if (p.y > 187 && p.vy > 0) {
          p.y = 187;
          p.vy *= -0.45;
        }
      }
    }
  }

  public renderCeilingCables(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    for (const cable of this.ceilingCables) {
      ctx.beginPath();
      for (let i = 0; i < cable.length; i++) {
        if (i === 0) ctx.moveTo(cable[i].x, cable[i].y);
        else ctx.lineTo(cable[i].x, cable[i].y);
      }
      ctx.stroke();
    }
  }

  public renderParticles(ctx: CanvasRenderingContext2D): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = p.kind === 'foam' ? alpha * 0.8 : alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Render Layer 7: Real-Time 2D Raycasted Lighting & Blackout Shadow Buffer.
   * Casts true shadows behind solid walls, decks, and closed bulkhead doors!
   */
  public renderLightingPass(
    ctx: CanvasRenderingContext2D,
    sub: Submarine,
    crew: CrewMember[],
    time: number
  ): void {
    if (!this.lightCanvas || !this.lightCtx) return;
    const lctx = this.lightCtx;
    const subY = sub.verticalOffset;

    // 1. Deeper ambient darkness during power blackouts for cinematic tension!
    lctx.globalCompositeOperation = 'source-over';
    lctx.globalAlpha = 1;
    lctx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    const ambientDarkness = sub.blackout ? 0.94 : 0.36;
    lctx.fillStyle = `rgba(2, 5, 13, ${ambientDarkness})`;
    lctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);

    // 2. Cut out light volumes using destination-out with pre-baked glow stamps
    lctx.globalCompositeOperation = 'destination-out';

    if (!sub.blackout) {
      const sweepY = Math.sin(sub.floodlightSweep) * 38;
      this.stampGlow(lctx, this.whiteGlowStamp, 455, 135 + subY + sweepY * 0.5, 126, 0.9);
    }

    // Bright exterior turret muzzle flashes light up the dark ocean!
    for (const mf of this.muzzleFlashes) {
      const t = mf.life / mf.maxLife;
      this.stampGlow(lctx, this.whiteGlowStamp, mf.x, mf.y, 68 * t + 22, t);
    }

    const roomIds = sub.getInteriorRoomIds();
    for (const id of roomIds) {
      const r = sub.rooms[id];
      const cx = r.rect.x + r.rect.w * 0.5;
      const cy = r.rect.y + 10 + subY;

      if (!sub.blackout && r.lightHealth > 0.25) {
        this.stampGlow(lctx, this.whiteGlowStamp, cx, cy, 68 * r.lightHealth, 0.96 * r.lightHealth);
      } else {
        const pulse = 0.14 + Math.max(0, Math.sin(sub.emergencyBeaconPhase + cx * 0.05)) * 0.36;
        this.stampGlow(lctx, this.whiteGlowStamp, cx, cy, 34, pulse);
      }

      if (r.fire > 0.08) {
        const fx = r.fireX;
        const fy = r.rect.y + r.rect.h - 10 + subY;
        const flicker = Math.sin(time * 29 + fx) * 4 + Math.cos(time * 17) * 3;
        const fr = 32 + r.fire * 34 + flicker;
        this.stampGlow(lctx, this.whiteGlowStamp, fx, fy, fr, 0.98);
      }
    }

    // 3. REAL-TIME 2D RAYCASTED CREW HELMET HEADLAMPS (sharper cones + true wall/door shadows!)
    const shadowSegs = sub.getShadowSegments();
    const worldSegs = shadowSegs.map((s) => ({
      x1: s.x1,
      y1: s.y1 + subY,
      x2: s.x2,
      y2: s.y2 + subY,
    }));

    const activeHeadlampCones: Array<{ cone: Array<{ x: number; y: number }>; isPlayer: boolean }> = [];

    for (const c of crew) {
      if (!c.alive) continue;
      const head = c.getHeadPosition();
      const hx = head.x;
      const hy = head.y + subY;

      this.stampGlow(lctx, this.whiteGlowStamp, hx, hy, sub.blackout ? 22 : 14, 0.85);

      if (sub.blackout || c.isPlayer) {
        const range = sub.blackout ? 140 : 88;
        const cone = castLightCone(hx, hy, c.aimAngle, 0.36, range, worldSegs, 32);
        activeHeadlampCones.push({ cone, isPlayer: c.isPlayer });

        // Primary crisp visibility cut-out
        lctx.globalAlpha = sub.blackout ? 0.96 : 0.48;
        lctx.fillStyle = '#ffffff';
        lctx.beginPath();
        for (let i = 0; i < cone.length; i++) {
          if (i === 0) lctx.moveTo(cone[i].x, cone[i].y);
          else lctx.lineTo(cone[i].x, cone[i].y);
        }
        lctx.closePath();
        lctx.fill();
      }

      if (c.isUsingTool && c.tool === 'welder') {
        const wx = hx + Math.cos(c.aimAngle) * 14;
        const wy = hy + Math.sin(c.aimAngle) * 14;
        const wr = 46 + Math.sin(time * 48) * 7;
        this.stampGlow(lctx, this.whiteGlowStamp, wx, wy, wr, 1);
      }
    }

    lctx.globalAlpha = 1;

    // 4. Composite darkness shadow mask over the main canvas
    ctx.drawImage(this.lightCanvas, 0, 0);

    // 5. Additive volumetric headlamp cones & colored atmospheric blooms
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Volumetric pixel headlamp beams (especially dramatic during Blackout!)
    for (const entry of activeHeadlampCones) {
      const alpha = sub.blackout ? (entry.isPlayer ? 0.24 : 0.14) : 0.08;
      ctx.fillStyle = `rgba(224, 242, 254, ${alpha})`;
      ctx.beginPath();
      for (let i = 0; i < entry.cone.length; i++) {
        if (i === 0) ctx.moveTo(entry.cone[i].x, entry.cone[i].y);
        else ctx.lineTo(entry.cone[i].x, entry.cone[i].y);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Bright exterior muzzle flash orange/gold ocean blooms!
    for (const mf of this.muzzleFlashes) {
      const t = mf.life / mf.maxLife;
      this.stampGlow(ctx, this.orangeGlowStamp, mf.x, mf.y, 44 * t + 14, t * 0.9);
      this.stampGlow(ctx, this.whiteGlowStamp, mf.x, mf.y, 14 * t + 4, t * 0.85);
    }

    const reactorSt = sub.getStation('reactor');
    const rx = reactorSt.x + reactorSt.w * 0.5;
    const ry = reactorSt.y + reactorSt.h * 0.5 + subY;
    this.stampGlow(
      ctx,
      sub.reactorHeat > 72 ? this.orangeGlowStamp : this.cyanGlowStamp,
      rx,
      ry,
      36,
      0.58
    );

    for (const id of roomIds) {
      const r = sub.rooms[id];
      const cx = r.rect.x + r.rect.w * 0.5;
      const cy = r.rect.y + 8 + subY;

      if (sub.blackout) {
        const pulse = Math.max(0, Math.sin(sub.emergencyBeaconPhase + cx * 0.05));
        if (pulse > 0.1) {
          this.stampGlow(ctx, this.redGlowStamp, cx, cy, 46, pulse * 0.62);
        }
      }

      if (r.fire > 0.08) {
        const fx = r.fireX;
        const fy = r.rect.y + r.rect.h - 10 + subY;
        const fFlicker = 0.48 + Math.sin(time * 32 + fx) * 0.16;
        this.stampGlow(ctx, this.orangeGlowStamp, fx, fy, 38 + Math.sin(time * 24) * 4, fFlicker * r.fire);
      }
    }

    for (const c of crew) {
      if (c.alive && c.isUsingTool && c.tool === 'welder') {
        const head = c.getHeadPosition();
        const wx = head.x + Math.cos(c.aimAngle) * 14;
        const wy = head.y + subY + Math.sin(c.aimAngle) * 14;
        const flash = 0.72 + Math.sin(time * 55) * 0.22;
        this.stampGlow(ctx, this.cyanGlowStamp, wx, wy, 36, flash);
        this.stampGlow(ctx, this.whiteGlowStamp, wx, wy, 12, flash * 0.85);
      }
    }

    ctx.globalAlpha = 1;
    ctx.restore();
  }
}
