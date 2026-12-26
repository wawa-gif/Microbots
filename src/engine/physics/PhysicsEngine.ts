import { ParticleState, type Vector3Like } from '../../types/particle';
import type { GestureFrame, GestureType } from '../../types/tracking';
import type { PhysicsParams } from '../../types/swarm';
import { ParticleBuffer } from '../particles/ParticleBuffer';
import { SpatialHash } from './SpatialHash';

interface TwoHandAnchor {
  active: boolean;
  midpoint: Vector3Like;
  axis: Vector3Like;
  distance: number;
  baseTargets: Float32Array;
  baseCount: number;
  selectedIndices: Int32Array;
  selectedCount: number;
}

const SIN_LUT_SIZE = 4096;
const SIN_LUT_MASK = SIN_LUT_SIZE - 1;
const SIN_LUT_SCALE = SIN_LUT_SIZE / (Math.PI * 2);
const SIN_LUT = new Float32Array(SIN_LUT_SIZE);
for (let i = 0; i < SIN_LUT_SIZE; i++) {
  SIN_LUT[i] = Math.sin((i / SIN_LUT_SIZE) * Math.PI * 2);
}
const COS_LUT_OFFSET = SIN_LUT_SIZE >> 2;

function fastSin(x: number): number {
  return SIN_LUT[((x * SIN_LUT_SCALE) | 0) & SIN_LUT_MASK];
}

function fastCos(x: number): number {
  return SIN_LUT[(((x * SIN_LUT_SCALE) | 0) + COS_LUT_OFFSET) & SIN_LUT_MASK];
}

/**
 * Analytic divergence-free-inspired 3D turbulence vector field using trig LUT.
 */
function sampleTurbulence(
  x: number,
  y: number,
  z: number,
  t: number,
  out: Vector3Like,
): void {
  const s = 0.65;
  const px = x * s;
  const py = y * s;
  const pz = z * s;
  const t1 = t * 0.55;
  const t2 = t * 0.43;

  out.x = fastSin(py + t1) * fastCos(pz - t2) + 0.5 * fastSin(pz * 1.9 + t2);
  out.y = fastSin(pz + t1) * fastCos(px + t2) + 0.5 * fastCos(px * 1.9 - t1);
  out.z = fastSin(px - t1) * fastCos(py + t2) + 0.5 * fastSin(py * 1.9 + t1);
}

/**
 * Rotates vector v around unit axis k by angle theta (Rodrigues formula).
 */
function rotateAroundAxis(
  vx: number,
  vy: number,
  vz: number,
  kx: number,
  ky: number,
  kz: number,
  angle: number,
  out: Vector3Like,
): void {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dot = kx * vx + ky * vy + kz * vz;
  const cx = ky * vz - kz * vy;
  const cy = kz * vx - kx * vz;
  const cz = kx * vy - ky * vx;
  out.x = vx * c + cx * s + kx * dot * (1 - c);
  out.y = vy * c + cy * s + ky * dot * (1 - c);
  out.z = vz * c + cz * s + kz * dot * (1 - c);
}

export interface PhysicsStepOptions {
  /** Override spring strength toward targets (e.g., tighter in Mirror/Reconstruct mode) */
  targetStiffness?: number;
  /** Disable ambient flocking when tightly locked to a target silhouette */
  flockingWeight?: number;
  /** Override glyph count in current ASCII charset */
  glyphCount?: number;
  /** Soft containment radius */
  boundaryRadius?: number;
  /** Prevent gestures from clearing targets in strict modes */
  preserveTargets?: boolean;
  /** True when user is in boot/startup sequence */
  startupStrength?: number;
}

export class PhysicsEngine {
  readonly spatialHash: SpatialHash;
  private time = 0;
  private frameIndex = 0;
  private lastHashCount = -1;

  // Gesture interaction state
  private prevGesture: GestureType = 'NONE';
  private grabbedIndices: Int32Array;
  private grabbedCount = 0;
  private grabbedGroupId = -1;
  private grabAngularVel = 0;
  private grabCenter: Vector3Like = { x: 0, y: 0, z: 0 };
  private lastGrabCursor: Vector3Like = { x: 0, y: 0, z: 0 };
  private releaseSpinMomentum = 0;
  private releaseSpinTimer = 0;
  private lastPinchActive = false;

  // Two-hand manipulation anchor
  private twoHandAnchor: TwoHandAnchor;

  // Split & swipe cooldowns
  private lastSplitTime = -10;
  private lastSwipeTime = -10;
  private lastBurstTime = -10;
  private nextGroupId = 2;

  // Diagnostics & telemetry
  lastKineticEnergy = 0;
  lastBurstTriggered = false;
  lastBurstIntensity = 0;

  // Scratch vectors (zero GC)
  private readonly turb: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly rotTmp: Vector3Like = { x: 0, y: 0, z: 0 };
  private readonly flockOut = new Float32Array(10);

  constructor(maxParticles: number) {
    this.spatialHash = new SpatialHash(maxParticles, 0.48, 16384);
    this.grabbedIndices = new Int32Array(maxParticles);
    this.twoHandAnchor = {
      active: false,
      midpoint: { x: 0, y: 0, z: 0 },
      axis: { x: 1, y: 0, z: 0 },
      distance: 1,
      baseTargets: new Float32Array(maxParticles * 3),
      baseCount: 0,
      selectedIndices: new Int32Array(maxParticles),
      selectedCount: 0,
    };
  }

  resetInteractionState(): void {
    this.prevGesture = 'NONE';
    this.grabbedCount = 0;
    this.grabbedGroupId = -1;
    this.grabAngularVel = 0;
    this.releaseSpinMomentum = 0;
    this.releaseSpinTimer = 0;
    this.lastPinchActive = false;
    this.twoHandAnchor.active = false;
    this.nextGroupId = 2;
  }

  getNextGroupId(): number {
    return this.nextGroupId++;
  }

  step(
    buffer: ParticleBuffer,
    params: PhysicsParams,
    gesture: GestureFrame,
    rawDt: number,
    options: PhysicsStepOptions = {},
  ): void {
    const dt = Math.min(Math.max(rawDt, 0.001), 0.033);
    this.time += dt;
    this.frameIndex++;
    this.lastBurstTriggered = false;
    this.lastBurstIntensity = Math.max(0, this.lastBurstIntensity - dt * 2.5);

    const n = buffer.activeCount;
    const pos = buffer.positions;
    const prevPos = buffer.prevPositions;
    const vel = buffer.velocities;
    const acc = buffer.accelerations;
    const tgt = buffer.targetPositions;
    const hasTarget = buffer.hasTarget;
    const state = buffer.state;
    const stateFloat = buffer.stateFloat;
    const mass = buffer.mass;
    const energy = buffer.energy;
    const brightness = buffer.brightness;
    const glyphIndex = buffer.glyphIndex;
    const grabOffsets = buffer.grabOffsets;
    const seed = buffer.seed;

    const glyphCount = options.glyphCount ?? 11;
    const targetStiffness = options.targetStiffness ?? 5.6;
    const flockingWeight = options.flockingWeight ?? 1.0;
    const boundaryRadius = options.boundaryRadius ?? 7.5;
    const preserveTargets = options.preserveTargets ?? false;
    const startupStrength = options.startupStrength ?? 1.0;

    // 1. Rebuild spatial hash for O(n) boids & density estimation
    // Always rebuild on frame 1 or after activeCount resize; every 3rd frame for >= 4k particles
    const rebuildHash =
      this.frameIndex === 1 ||
      this.lastHashCount !== n ||
      n < 4000 ||
      this.frameIndex % 3 === 0;
    if (rebuildHash && flockingWeight > 0.02) {
      this.spatialHash.rebuild(pos, n);
      this.lastHashCount = n;
    }

    // 2. Manage discrete gesture state transitions (grab capture, release, two-hand anchor, burst, split, swipe)
    const activeGesture = gesture.activeGesture;
    const handPos = gesture.primaryHand
      ? gesture.primaryHand.worldPosition
      : gesture.worldCursor;
    const pinchPos = gesture.primaryHand
      ? gesture.primaryHand.pinchPosition
      : gesture.worldCursor;

    const isPinching =
      activeGesture === 'PINCH' || activeGesture === 'WRIST_ROTATE';

    if (isPinching && !this.lastPinchActive) {
      this.captureGrabSelection(buffer, pinchPos, params.interactionRadius);
      this.lastGrabCursor.x = pinchPos.x;
      this.lastGrabCursor.y = pinchPos.y;
      this.lastGrabCursor.z = pinchPos.z;
    } else if (!isPinching && this.lastPinchActive) {
      // Impart residual release momentum & angular momentum
      const rx = (pinchPos.x - this.lastGrabCursor.x) / Math.max(dt, 0.008);
      const ry = (pinchPos.y - this.lastGrabCursor.y) / Math.max(dt, 0.008);
      const rz = (pinchPos.z - this.lastGrabCursor.z) / Math.max(dt, 0.008);
      const clampedScale = Math.min(1, 5 / Math.max(0.01, Math.hypot(rx, ry, rz)));
      for (let g = 0; g < this.grabbedCount; g++) {
        const idx = this.grabbedIndices[g];
        const i3 = idx * 3;
        vel[i3] += rx * clampedScale * 0.45;
        vel[i3 + 1] += ry * clampedScale * 0.45;
        vel[i3 + 2] += rz * clampedScale * 0.45;
        state[idx] = hasTarget[idx] ? ParticleState.Constructing : ParticleState.Idle;
      }
      this.releaseSpinMomentum = this.grabAngularVel;
      this.releaseSpinTimer = 1.6;
      this.grabbedCount = 0;
      this.grabbedGroupId = -1;
    }
    this.lastPinchActive = isPinching;

    // Two-hand manipulation anchor
    if (activeGesture === 'TWO_HAND_MANIPULATE' && gesture.twoHandState) {
      if (!this.twoHandAnchor.active) {
        this.captureTwoHandAnchor(buffer, gesture);
      }
    } else if (this.twoHandAnchor.active) {
      this.twoHandAnchor.active = false;
    }

    // Fist Release Burst (immediate radial shockwave)
    if (
      activeGesture === 'FIST_RELEASE_BURST' &&
      gesture.burstOrigin &&
      this.time - this.lastBurstTime > 0.35
    ) {
      this.applyBurstImpulse(buffer, gesture.burstOrigin, params.interactionRadius * 1.45);
      this.lastBurstTime = this.time;
      this.lastBurstTriggered = true;
      this.lastBurstIntensity = 1.0;
    }

    // Swipe disperse impulse
    if (activeGesture === 'SWIPE' && this.time - this.lastSwipeTime > 0.25) {
      this.applySwipeImpulse(
        buffer,
        handPos,
        gesture.swipeVector,
        params.interactionRadius * 1.35,
      );
      this.lastSwipeTime = this.time;
      this.lastBurstIntensity = Math.max(this.lastBurstIntensity, 0.55);
    }

    // Two-finger split
    if (activeGesture === 'TWO_FINGERS' && this.time - this.lastSplitTime > 0.65) {
      this.applyTwoFingerSplit(buffer, handPos, params.interactionRadius * 1.6);
      this.lastSplitTime = this.time;
    }

    // 3. Apply active continuous grab tracking & wrist rotation
    if (isPinching && this.grabbedCount > 0) {
      const omega =
        activeGesture === 'WRIST_ROTATE'
          ? gesture.angularVelocity * 1.8
          : gesture.angularVelocity * 0.6;
      this.grabAngularVel = this.grabAngularVel * 0.72 + omega * 0.28;
      const dAngle = this.grabAngularVel * dt;
      const cosA = Math.cos(dAngle);
      const sinA = Math.sin(dAngle);

      this.grabCenter.x = pinchPos.x;
      this.grabCenter.y = pinchPos.y;
      this.grabCenter.z = pinchPos.z;

      for (let g = 0; g < this.grabbedCount; g++) {
        const idx = this.grabbedIndices[g];
        const i3 = idx * 3;
        // Rotate stored offset in XY/XZ plane from wrist roll
        const ox = grabOffsets[i3];
        const oy = grabOffsets[i3 + 1];
        const oz = grabOffsets[i3 + 2];
        const rox = ox * cosA - oy * sinA;
        const roy = ox * sinA + oy * cosA;
        grabOffsets[i3] = rox;
        grabOffsets[i3 + 1] = roy;

        const tx = pinchPos.x + rox;
        const ty = pinchPos.y + roy;
        const tz = pinchPos.z + oz;

        // Smooth strong spring to grab position
        const fx = (tx - pos[i3]) * 26.0;
        const fy = (ty - pos[i3 + 1]) * 26.0;
        const fz = (tz - pos[i3 + 2]) * 26.0;
        vel[i3] = (vel[i3] + fx * dt) * 0.84;
        vel[i3 + 1] = (vel[i3 + 1] + fy * dt) * 0.84;
        vel[i3 + 2] = (vel[i3 + 2] + fz * dt) * 0.84;

        if (!preserveTargets) {
          tgt[i3] = tx;
          tgt[i3 + 1] = ty;
          tgt[i3 + 2] = tz;
        }
        state[idx] = ParticleState.Grabbed;
        energy[idx] = Math.min(1.0, energy[idx] + dt * 3.0);
      }

      this.lastGrabCursor.x = pinchPos.x;
      this.lastGrabCursor.y = pinchPos.y;
      this.lastGrabCursor.z = pinchPos.z;
    }

    // 4. Residual angular momentum after wrist-rotate release
    if (this.releaseSpinTimer > 0 && Math.abs(this.releaseSpinMomentum) > 0.05) {
      this.releaseSpinTimer -= dt;
      const spin = this.releaseSpinMomentum * (this.releaseSpinTimer / 1.6) * dt;
      const cosS = Math.cos(spin);
      const sinS = Math.sin(spin);
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const rx = pos[i3] - this.grabCenter.x;
        const ry = pos[i3 + 1] - this.grabCenter.y;
        const nrx = rx * cosS - ry * sinS;
        const nry = rx * sinS + ry * cosS;
        vel[i3] += (nrx - rx) * 1.4;
        vel[i3 + 1] += (nry - ry) * 1.4;
      }
    }

    // 5. Two-hand stretch / compress / rotate / asymmetric shear
    if (this.twoHandAnchor.active && gesture.twoHandState) {
      this.applyTwoHandTransform(buffer, gesture, dt, preserveTargets);
    }

    // 6. Per-particle force accumulation & integration
    const interR = params.interactionRadius;
    const interRSq = interR * interR;
    const dampPow = Math.pow(params.damping, dt * 60);
    const maxV = params.maxVelocity;
    const maxVSq = maxV * maxV;
    const baseMass = Math.max(0.25, params.particleMass);
    const turbStrength = params.turbulence * startupStrength;
    const grav = params.gravity;
    const vortex = params.vortexStrength;
    const attrStrength = params.attractionStrength;
    const repStrength = params.repulsionStrength;
    const cohesionW = params.cohesion * flockingWeight;
    const sepRadius = 0.28 + 0.14 / Math.max(0.35, params.particleDensity);
    const flockRadius = 0.44;
    const flockRadiusSq = flockRadius * flockRadius;
    const sepRSq = sepRadius * sepRadius;
    const flockStride = n > 20000 ? 8 : n > 6000 ? 4 : 2;
    const flockBucket = this.frameIndex % flockStride;
    const flockOut = this.flockOut;
    const invEnergyNormSq = 1 / Math.max(1, maxV * 0.65 * (maxV * 0.65));

    let totalSpeedSq = 0;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const px = pos[i3];
      const py = pos[i3 + 1];
      const pz = pos[i3 + 2];

      prevPos[i3] = px;
      prevPos[i3 + 1] = py;
      prevPos[i3 + 2] = pz;

      // Skip grabbed particles (already tightly integrated above)
      if (state[i] === ParticleState.Grabbed && isPinching) {
        pos[i3] = px + vel[i3] * dt;
        pos[i3 + 1] = py + vel[i3 + 1] * dt;
        pos[i3 + 2] = pz + vel[i3 + 2] * dt;
        stateFloat[i] = ParticleState.Grabbed;
        brightness[i] = 0.92 + 0.08 * seed[i];
        glyphIndex[i] = Math.min(glyphCount - 1, Math.floor(energy[i] * glyphCount));
        continue;
      }

      let fx = 0;
      let fy = grav;
      let fz = 0;
      let localDensity = 0;
      let handInfluence = 0;
      let targetState = state[i] as ParticleState;

      // Target spring force (smooth continuous travel, never teleporting)
      if (hasTarget[i] === 1) {
        const dx = tgt[i3] - px;
        const dy = tgt[i3 + 1] - py;
        const dz = tgt[i3 + 2] - pz;
        const distSq = dx * dx + dy * dy + dz * dz;
        const k = targetStiffness * startupStrength;
        fx += dx * k;
        fy += dy * k;
        fz += dz * k;

        if (distSq < 0.015) {
          targetState = ParticleState.Assembled;
        } else if (targetState !== ParticleState.Dispersed) {
          targetState = ParticleState.Constructing;
        }
      }

      // Curl-like turbulence
      if (turbStrength > 0.005) {
        sampleTurbulence(px, py, pz, this.time, this.turb);
        const mod = 0.72 + 0.56 * seed[i];
        fx += this.turb.x * turbStrength * mod;
        fy += this.turb.y * turbStrength * mod;
        fz += this.turb.z * turbStrength * mod;
      }

      // Vortex swirl force around Y axis
      if (Math.abs(vortex) > 0.01) {
        const rXZ = Math.hypot(px, pz) + 0.08;
        const tx = -pz / rXZ;
        const tz = px / rXZ;
        const radialPull = Math.min(1.5, rXZ) * 0.45 * Math.abs(vortex);
        fx += tx * vortex * 2.2 - (px / rXZ) * radialPull;
        fz += tz * vortex * 2.2 - (pz / rXZ) * radialPull;
      }

      // O(n) zero-allocation spatial-hash boids: separation, cohesion, alignment
      if (flockingWeight > 0.02 && i % flockStride === flockBucket) {
        const count = this.spatialHash.accumulateFlocking(
          pos,
          vel,
          i,
          px,
          py,
          pz,
          flockRadiusSq,
          sepRSq,
          6,
          flockOut,
        );

        if (count > 0) {
          localDensity = count / 6;
          const invC = 1 / count;
          const boost = flockStride;
          fx += flockOut[0] * repStrength * 0.42 * boost;
          fy += flockOut[1] * repStrength * 0.42 * boost;
          fz += flockOut[2] * repStrength * 0.42 * boost;

          fx += flockOut[3] * invC * cohesionW * 0.72 * boost;
          fy += flockOut[4] * invC * cohesionW * 0.72 * boost;
          fz += flockOut[5] * invC * cohesionW * 0.72 * boost;

          fx += (flockOut[6] * invC - vel[i3]) * 0.25 * flockingWeight * boost;
          fy += (flockOut[7] * invC - vel[i3 + 1]) * 0.25 * flockingWeight * boost;
          fz += (flockOut[8] * invC - vel[i3 + 2]) * 0.25 * flockingWeight * boost;
        }
      }

      // Active gesture field forces (Open Palm Summon / Closed Fist Compress)
      if (activeGesture === 'OPEN_PALM' && gesture.fieldStrength > 0.01) {
        const dx = handPos.x - px;
        const dy = handPos.y - py;
        const dz = handPos.z - pz;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < interRSq * 2.2) {
          const dist = Math.sqrt(distSq) + 0.06;
          const falloff = Math.max(0.08, 1 - dist / (interR * 1.55));
          const f = attrStrength * falloff * 2.6;
          handInfluence = falloff;
          // Organic floating shell rather than hard point collapse
          const desiredR = 0.65 + seed[i] * 0.55;
          const shellPush = (dist - desiredR) * 1.8;
          fx += (dx / dist) * (f + shellPush * falloff) - (dz / dist) * 0.75 * falloff;
          fy += (dy / dist) * (f + shellPush * falloff) + Math.sin(this.time * 2 + seed[i] * 6) * 0.35 * falloff;
          fz += (dz / dist) * (f + shellPush * falloff) + (dx / dist) * 0.75 * falloff;
          targetState = ParticleState.Attracted;
        }
      } else if (activeGesture === 'CLOSED_FIST' && gesture.fieldStrength > 0.01) {
        const dx = handPos.x - px;
        const dy = handPos.y - py;
        const dz = handPos.z - pz;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < interRSq * 4.5) {
          const dist = Math.sqrt(distSq) + 0.05;
          const falloff = Math.max(0.25, 1 - dist / (interR * 2.2));
          const f = attrStrength * falloff * 6.8;
          handInfluence = Math.min(1, falloff * 1.25);
          fx += (dx / dist) * f;
          fy += (dy / dist) * f;
          fz += (dz / dist) * f;
          // Slight inner pressure keeps core vibrant instead of single pixel
          if (dist < 0.22) {
            const p = (0.22 - dist) * repStrength * 7.5;
            fx -= (dx / dist) * p;
            fy -= (dy / dist) * p;
            fz -= (dz / dist) * p;
          }
          targetState = ParticleState.Attracted;
        }
      } else if (activeGesture === 'INDEX_CONSTRUCT' && !preserveTargets) {
        const tip = gesture.primaryHand
          ? gesture.primaryHand.indexTipPosition
          : gesture.worldCursor;
        const dx = tip.x - px;
        const dy = tip.y - py;
        const dz = tip.z - pz;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq < 1.1) {
          handInfluence = Math.max(0, 1 - Math.sqrt(distSq));
        }
      }

      // Soft spherical boundary containment
      const rSq = px * px + py * py + pz * pz;
      if (rSq > boundaryRadius * boundaryRadius) {
        const r = Math.sqrt(rSq);
        const pull = (r - boundaryRadius) * 2.2;
        fx -= (px / r) * pull;
        fy -= (py / r) * pull;
        fz -= (pz / r) * pull;
      }

      // Semi-implicit Euler integration
      const invMass = 1 / (mass[i] * baseMass);
      const ax = fx * invMass;
      const ay = fy * invMass;
      const az = fz * invMass;
      acc[i3] = ax;
      acc[i3 + 1] = ay;
      acc[i3 + 2] = az;

      let vx = (vel[i3] + ax * dt) * dampPow;
      let vy = (vel[i3 + 1] + ay * dt) * dampPow;
      let vz = (vel[i3 + 2] + az * dt) * dampPow;

      const vSq = vx * vx + vy * vy + vz * vz;
      if (vSq > maxVSq) {
        const s = maxV / Math.sqrt(vSq);
        vx *= s;
        vy *= s;
        vz *= s;
      }

      vel[i3] = vx;
      vel[i3 + 1] = vy;
      vel[i3 + 2] = vz;

      pos[i3] = px + vx * dt;
      pos[i3 + 1] = py + vy * dt;
      pos[i3 + 2] = pz + vz * dt;

      totalSpeedSq += Math.min(vSq, maxVSq);

      // Update energy & dynamic monochrome brightness (sqrt-free speed metric, shimmer moved to vertex shader)
      const speedNorm = Math.min(1, vSq * invEnergyNormSq);
      const targetEnergy = Math.min(
        1,
        0.14 +
          speedNorm * 0.55 +
          localDensity * 0.22 +
          handInfluence * 0.5 +
          (activeGesture === 'CLOSED_FIST' ? 0.16 * handInfluence : 0),
      );
      const e = energy[i] + (targetEnergy - energy[i]) * Math.min(1, dt * 8);
      energy[i] = e;

      // Gradually settle Dispersed particles back to Idle/Constructing
      if (targetState === ParticleState.Dispersed && speedNorm < 0.08) {
        targetState = hasTarget[i] ? ParticleState.Constructing : ParticleState.Idle;
      }
      if (targetState === ParticleState.Attracted && activeGesture !== 'OPEN_PALM' && activeGesture !== 'CLOSED_FIST') {
        targetState = hasTarget[i] ? ParticleState.Constructing : ParticleState.Idle;
      }
      if (targetState === ParticleState.Grabbed && !isPinching) {
        targetState = hasTarget[i] ? ParticleState.Constructing : ParticleState.Idle;
      }

      state[i] = targetState;
      stateFloat[i] = targetState;

      // Dynamic brightness from energy & activity (subtle shimmer runs in particle.vert)
      const baseBright =
        targetState === ParticleState.Idle ? 0.34 + seed[i] * 0.28 : 0.48 + seed[i] * 0.3;
      const fistBoost = activeGesture === 'CLOSED_FIST' ? handInfluence * 0.28 : 0;
      const b = Math.min(1.0, baseBright + e * 0.46 + fistBoost);
      brightness[i] = b;

      // Map activity/brightness to glyph index (.:;+*xo#@01)
      const gVal = Math.min(0.999, e * 0.65 + seed[i] * 0.35);
      glyphIndex[i] = Math.floor(gVal * glyphCount);
    }

    this.lastKineticEnergy = n > 0 ? Math.sqrt(totalSpeedSq / n) : 0;
    this.prevGesture = activeGesture;
  }

  private captureGrabSelection(
    buffer: ParticleBuffer,
    pinchPos: Vector3Like,
    interactionRadius: number,
  ): void {
    const n = buffer.activeCount;
    const pos = buffer.positions;
    const groupId = buffer.groupId;
    const grabOffsets = buffer.grabOffsets;
    const r = interactionRadius * 0.9;
    const rSq = r * r;

    // First find nearest particle with a non-zero groupId within radius
    let nearestGroup = -1;
    let nearestDistSq = rSq;
    for (let i = 0; i < n; i++) {
      const g = groupId[i];
      if (g === 0) continue;
      const i3 = i * 3;
      const dx = pos[i3] - pinchPos.x;
      const dy = pos[i3 + 1] - pinchPos.y;
      const dz = pos[i3 + 2] - pinchPos.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearestGroup = g;
      }
    }

    let count = 0;
    if (nearestGroup > 0) {
      this.grabbedGroupId = nearestGroup;
      for (let i = 0; i < n; i++) {
        if (groupId[i] !== nearestGroup) continue;
        const i3 = i * 3;
        this.grabbedIndices[count++] = i;
        grabOffsets[i3] = pos[i3] - pinchPos.x;
        grabOffsets[i3 + 1] = pos[i3 + 1] - pinchPos.y;
        grabOffsets[i3 + 2] = pos[i3 + 2] - pinchPos.z;
      }
    } else {
      // Grab local cluster around pinch position
      this.grabbedGroupId = -1;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const dx = pos[i3] - pinchPos.x;
        const dy = pos[i3 + 1] - pinchPos.y;
        const dz = pos[i3 + 2] - pinchPos.z;
        if (dx * dx + dy * dy + dz * dz <= rSq) {
          this.grabbedIndices[count++] = i;
          grabOffsets[i3] = dx;
          grabOffsets[i3 + 1] = dy;
          grabOffsets[i3 + 2] = dz;
        }
      }
    }

    // Fallback: if nothing strictly inside radius, pick nearest 1200 units so grab always feels responsive
    if (count === 0) {
      const fallbackR = r * 2.2;
      const fallbackRSq = fallbackR * fallbackR;
      for (let i = 0; i < n && count < 1800; i++) {
        const i3 = i * 3;
        const dx = pos[i3] - pinchPos.x;
        const dy = pos[i3 + 1] - pinchPos.y;
        const dz = pos[i3 + 2] - pinchPos.z;
        if (dx * dx + dy * dy + dz * dz <= fallbackRSq) {
          this.grabbedIndices[count++] = i;
          grabOffsets[i3] = dx;
          grabOffsets[i3 + 1] = dy;
          grabOffsets[i3 + 2] = dz;
        }
      }
    }

    this.grabbedCount = count;
    this.grabAngularVel = 0;
  }

  private captureTwoHandAnchor(buffer: ParticleBuffer, gesture: GestureFrame): void {
    const th = gesture.twoHandState!;
    this.twoHandAnchor.active = true;
    this.twoHandAnchor.midpoint.x = th.midpoint.x;
    this.twoHandAnchor.midpoint.y = th.midpoint.y;
    this.twoHandAnchor.midpoint.z = th.midpoint.z;
    this.twoHandAnchor.axis.x = th.axis.x;
    this.twoHandAnchor.axis.y = th.axis.y;
    this.twoHandAnchor.axis.z = th.axis.z;
    this.twoHandAnchor.distance = Math.max(0.25, th.distance);

    const n = buffer.activeCount;
    const pos = buffer.positions;
    const tgt = buffer.targetPositions;
    const hasTarget = buffer.hasTarget;
    let count = 0;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      this.twoHandAnchor.selectedIndices[count] = i;
      // Save anchor relative to midpoint
      const bx = (hasTarget[i] ? tgt[i3] : pos[i3]) - th.midpoint.x;
      const by = (hasTarget[i] ? tgt[i3 + 1] : pos[i3 + 1]) - th.midpoint.y;
      const bz = (hasTarget[i] ? tgt[i3 + 2] : pos[i3 + 2]) - th.midpoint.z;
      this.twoHandAnchor.baseTargets[count * 3] = bx;
      this.twoHandAnchor.baseTargets[count * 3 + 1] = by;
      this.twoHandAnchor.baseTargets[count * 3 + 2] = bz;
      count++;
    }
    this.twoHandAnchor.selectedCount = count;
    this.twoHandAnchor.baseCount = count;
  }

  private applyTwoHandTransform(
    buffer: ParticleBuffer,
    gesture: GestureFrame,
    dt: number,
    preserveTargets: boolean,
  ): void {
    const th = gesture.twoHandState!;
    const a = this.twoHandAnchor;
    const scaleRatio = Math.min(2.8, Math.max(0.32, th.distance / a.distance));

    // Compute shortest-arc rotation axis & angle between initial axis and current axis
    const ax0 = a.axis.x;
    const ay0 = a.axis.y;
    const az0 = a.axis.z;
    const ax1 = th.axis.x;
    const ay1 = th.axis.y;
    const az1 = th.axis.z;
    let rx = ay0 * az1 - az0 * ay1;
    let ry = az0 * ax1 - ax0 * az1;
    let rz = ax0 * ay1 - ay0 * ax1;
    const rLen = Math.hypot(rx, ry, rz);
    const dot = Math.max(-1, Math.min(1, ax0 * ax1 + ay0 * ay1 + az0 * az1));
    const angle = Math.acos(dot);
    if (rLen > 1e-5) {
      rx /= rLen;
      ry /= rLen;
      rz /= rLen;
    }

    // Asymmetric shear bias from hand vertical difference
    const shear = (th.rightPosition.y - th.leftPosition.y) * 0.22;

    const pos = buffer.positions;
    const vel = buffer.velocities;
    const tgt = buffer.targetPositions;
    const hasTarget = buffer.hasTarget;
    const state = buffer.state;
    const energy = buffer.energy;

    // Stretch slightly stronger along active axis, slightly compress perpendicular (volume feel)
    const perpScale = Math.pow(scaleRatio, -0.25);

    for (let k = 0; k < a.selectedCount; k++) {
      const idx = a.selectedIndices[k];
      const i3 = idx * 3;
      const k3 = k * 3;
      let bx = a.baseTargets[k3];
      let by = a.baseTargets[k3 + 1];
      let bz = a.baseTargets[k3 + 2];

      // Project along initial axis for directional stretch + perpendicular squash
      const proj = bx * ax0 + by * ay0 + bz * az0;
      const px = bx - ax0 * proj;
      const py = by - ay0 * proj;
      const pz = bz - az0 * proj;

      bx = ax0 * proj * scaleRatio + px * perpScale;
      by = ay0 * proj * scaleRatio + py * perpScale + proj * shear;
      bz = az0 * proj * scaleRatio + pz * perpScale;

      if (rLen > 1e-5 && angle > 0.001) {
        rotateAroundAxis(bx, by, bz, rx, ry, rz, angle, this.rotTmp);
        bx = this.rotTmp.x;
        by = this.rotTmp.y;
        bz = this.rotTmp.z;
      }

      const tx = th.midpoint.x + bx;
      const ty = th.midpoint.y + by;
      const tz = th.midpoint.z + bz;

      if (!preserveTargets) {
        tgt[i3] = tx;
        tgt[i3 + 1] = ty;
        tgt[i3 + 2] = tz;
        hasTarget[idx] = 1;
      }

      vel[i3] += (tx - pos[i3]) * 14.0 * dt;
      vel[i3 + 1] += (ty - pos[i3 + 1]) * 14.0 * dt;
      vel[i3 + 2] += (tz - pos[i3 + 2]) * 14.0 * dt;
      state[idx] = ParticleState.Grabbed;
      energy[idx] = Math.min(1, energy[idx] + dt * 1.4);
    }
  }

  private applyBurstImpulse(
    buffer: ParticleBuffer,
    origin: Vector3Like,
    radius: number,
  ): void {
    const n = buffer.activeCount;
    const pos = buffer.positions;
    const vel = buffer.velocities;
    const state = buffer.state;
    const energy = buffer.energy;
    const seed = buffer.seed;
    const rSq = radius * radius * 1.6;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const dx = pos[i3] - origin.x;
      const dy = pos[i3 + 1] - origin.y;
      const dz = pos[i3 + 2] - origin.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSq) continue;

      const dist = Math.sqrt(dSq) + 0.08;
      const falloff = Math.max(0.25, 1 - dist / (radius * 1.3));
      const power = (5.8 + seed[i] * 4.2) * falloff;
      vel[i3] += (dx / dist) * power;
      vel[i3 + 1] += (dy / dist) * power;
      vel[i3 + 2] += (dz / dist) * power;
      state[i] = ParticleState.Dispersed;
      energy[i] = 1.0;
    }
  }

  private applySwipeImpulse(
    buffer: ParticleBuffer,
    origin: Vector3Like,
    swipeVec: Vector3Like,
    radius: number,
  ): void {
    const sLen = Math.hypot(swipeVec.x, swipeVec.y, swipeVec.z);
    if (sLen < 0.01) return;
    const nx = swipeVec.x / sLen;
    const ny = swipeVec.y / sLen;
    const nz = swipeVec.z / sLen;
    const force = Math.min(12.0, Math.max(4.0, sLen * 1.3));

    const n = buffer.activeCount;
    const pos = buffer.positions;
    const vel = buffer.velocities;
    const state = buffer.state;
    const energy = buffer.energy;
    const seed = buffer.seed;
    const rSq = radius * radius * 1.6;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const dx = pos[i3] - origin.x;
      const dy = pos[i3 + 1] - origin.y;
      const dz = pos[i3 + 2] - origin.z;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq > rSq) continue;

      const dist = Math.sqrt(dSq);
      const falloff = Math.max(0.2, 1 - dist / (radius * 1.3));
      const scatter = (seed[i] - 0.5) * 2.2;
      vel[i3] += (nx * force + scatter) * falloff;
      vel[i3 + 1] += (ny * force + scatter * 0.6) * falloff;
      vel[i3 + 2] += (nz * force + (0.5 - seed[i]) * 1.5) * falloff;
      state[i] = ParticleState.Dispersed;
      energy[i] = Math.min(1, energy[i] + 0.65 * falloff);
    }
  }

  private applyTwoFingerSplit(
    buffer: ParticleBuffer,
    origin: Vector3Like,
    radius: number,
  ): void {
    const n = buffer.activeCount;
    const pos = buffer.positions;
    const vel = buffer.velocities;
    const tgt = buffer.targetPositions;
    const hasTarget = buffer.hasTarget;
    const groupId = buffer.groupId;
    const energy = buffer.energy;
    const rSq = radius * radius * 2.0;

    const groupA = this.nextGroupId++;
    const groupB = this.nextGroupId++;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const dx = pos[i3] - origin.x;
      const dy = pos[i3 + 1] - origin.y;
      const dz = pos[i3 + 2] - origin.z;
      if (dx * dx + dy * dy + dz * dz > rSq) continue;

      if (dx >= 0) {
        groupId[i] = groupA;
        vel[i3] += 2.6;
        if (hasTarget[i]) tgt[i3] += 0.95;
      } else {
        groupId[i] = groupB;
        vel[i3] -= 2.6;
        if (hasTarget[i]) tgt[i3] -= 0.95;
      }
      energy[i] = Math.min(1, energy[i] + 0.45);
    }
  }

  getGrabbedGroupId(): number {
    return this.grabbedGroupId;
  }

  getPrevGesture(): GestureType {
    return this.prevGesture;
  }
}
