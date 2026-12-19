import { Segment, Vec2, VerletNode } from './types';

export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return dx * dx + dy * dy;
}

export function normalize(x: number, y: number): Vec2 {
  const len = Math.hypot(x, y);
  if (len < 1e-6) return { x: 1, y: 0 };
  return { x: x / len, y: y / len };
}

export function angleBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.atan2(by - ay, bx - ax);
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function easeOutCubic(t: number): number {
  const inv = 1 - clamp(t, 0, 1);
  return 1 - inv * inv * inv;
}

export function easeInOutQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

/**
 * Analytical 2-bone Inverse Kinematics solver.
 * Given root (shoulder/hip), target (hand/foot), bone lengths l1, l2, and bendDirection (+1 or -1),
 * returns exact joint (elbow/knee) and end-effector positions.
 */
export function solveTwoBoneIK(
  root: Vec2,
  target: Vec2,
  l1: number,
  l2: number,
  bendDir: 1 | -1
): { joint: Vec2; end: Vec2 } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(l1 - l2) + 0.001;
  const maxDist = l1 + l2 - 0.001;
  const d = clamp(rawDist, minDist, maxDist);

  const baseAngle = Math.atan2(dy, dx);
  const cosAngle = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
  const offsetAngle = Math.acos(cosAngle) * bendDir;
  const jointAngle = baseAngle + offsetAngle;

  const joint: Vec2 = {
    x: root.x + Math.cos(jointAngle) * l1,
    y: root.y + Math.sin(jointAngle) * l1,
  };

  const end: Vec2 =
    rawDist > maxDist
      ? {
          x: root.x + Math.cos(baseAngle) * maxDist,
          y: root.y + Math.sin(baseAngle) * maxDist,
        }
      : { x: target.x, y: target.y };

  return { joint, end };
}

/**
 * Create a Verlet rope/cable/hose chain.
 */
export function createVerletChain(
  startX: number,
  startY: number,
  nodeCount: number,
  segLength: number,
  pinFirst = true,
  pinLast = false,
  endX?: number,
  endY?: number
): VerletNode[] {
  const nodes: VerletNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const t = nodeCount > 1 ? i / (nodeCount - 1) : 0;
    const x = endX !== undefined ? lerp(startX, endX, t) : startX;
    const y = endY !== undefined ? lerp(startY, endY, t) : startY + i * segLength;
    nodes.push({
      x,
      y,
      ox: x,
      oy: y,
      pinned: (pinFirst && i === 0) || (pinLast && i === nodeCount - 1),
    });
  }
  return nodes;
}

/**
 * Step a Verlet chain with gravity, drag, optional external impulse, and distance constraints.
 */
export function stepVerletChain(
  nodes: VerletNode[],
  segLength: number,
  dt: number,
  gravityY: number,
  drag: number,
  iterations = 4,
  swayX = 0
): void {
  const dtSq = dt * dt;
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    if (n.pinned) continue;
    const vx = (n.x - n.ox) * drag;
    const vy = (n.y - n.oy) * drag;
    n.ox = n.x;
    n.oy = n.y;
    n.x += vx + swayX * dtSq;
    n.y += vy + gravityY * dtSq;
  }

  for (let iter = 0; iter < iterations; iter++) {
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 0.0001;
      const diff = (d - segLength) / d;

      if (a.pinned && !b.pinned) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else if (!a.pinned && b.pinned) {
        a.x += dx * diff;
        a.y += dy * diff;
      } else if (!a.pinned && !b.pinned) {
        a.x += dx * diff * 0.5;
        a.y += dy * diff * 0.5;
        b.x -= dx * diff * 0.5;
        b.y -= dy * diff * 0.5;
      }
    }
  }
}

/**
 * 2D Ray vs Line-Segment intersection.
 * Returns parametric distance t along ray (origin + dir * t) if hit within [0, maxDist], else null.
 */
export function intersectRaySegment(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  seg: Segment,
  maxDist: number
): number | null {
  const sx = seg.x2 - seg.x1;
  const sy = seg.y2 - seg.y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-7) return null;

  const qpx = seg.x1 - ox;
  const qpy = seg.y1 - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * dy - qpy * dx) / denom;

  if (t >= 0 && t <= maxDist && u >= 0 && u <= 1) {
    return t;
  }
  return null;
}

/**
 * Cast a cone of rays from (ox, oy) aimed at centerAngle with halfSpread and rayCount,
 * returning the polygon points blocked by solid segments.
 */
export function castLightCone(
  ox: number,
  oy: number,
  centerAngle: number,
  halfSpread: number,
  maxDist: number,
  segments: Segment[],
  rayCount = 28
): Vec2[] {
  const points: Vec2[] = [{ x: ox, y: oy }];
  for (let i = 0; i <= rayCount; i++) {
    const t = i / rayCount;
    const angle = centerAngle - halfSpread + t * halfSpread * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let closest = maxDist;
    for (let s = 0; s < segments.length; s++) {
      const hit = intersectRaySegment(ox, oy, dx, dy, segments[s], closest);
      if (hit !== null && hit < closest) {
        closest = hit;
      }
    }
    points.push({
      x: ox + dx * closest,
      y: oy + dy * closest,
    });
  }
  return points;
}
