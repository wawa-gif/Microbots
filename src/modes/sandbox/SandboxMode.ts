import { ParticleState } from '../../types/particle';
import { sampleOrganicSphere } from '../../engine/geometry/ShapeSamplers';
import type { ParticleBuffer } from '../../engine/particles/ParticleBuffer';
import type { PhysicsEngine, PhysicsStepOptions } from '../../engine/physics/PhysicsEngine';
import type { ModeUpdateContext, SwarmModeController } from '../types';

/**
 * Primary interactive experience: organic breathing particle sphere at idle,
 * full freedom for all 9 gestures, continuous recovery after bursts/dispersals.
 */
export class SandboxMode implements SwarmModeController {
  readonly id = 'sandbox' as const;
  private sphereCache = new Float32Array(0);
  private lastSampleTime = -1;
  private idleTimer = 0;

  onEnter(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    this.assignSphere(buffer, 0);
    this.idleTimer = 0;
  }

  onExit(): void {
    // Nothing persistent to tear down
  }

  reset(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    this.assignSphere(buffer, 0);
    this.idleTimer = 0;
  }

  private assignSphere(buffer: ParticleBuffer, time: number): void {
    const n = buffer.activeCount;
    if (this.sphereCache.length < n * 3) {
      this.sphereCache = new Float32Array(n * 3);
    }
    sampleOrganicSphere(n, 2.05, time, this.sphereCache);
    buffer.assignTargets(this.sphereCache, n, 0, ParticleState.Constructing);
  }

  update(ctx: ModeUpdateContext): PhysicsStepOptions {
    const { buffer, gesture, dt, time } = ctx;

    if (gesture.activeGesture === 'NONE') {
      this.idleTimer += dt;
    } else {
      this.idleTimer = 0;
    }

    // Gently breathe the organic sphere when idle & mostly ungrouped
    if (this.idleTimer > 1.2 && time - this.lastSampleTime > 0.14) {
      this.lastSampleTime = time;
      const n = buffer.activeCount;
      if (this.sphereCache.length < n * 3) {
        this.sphereCache = new Float32Array(n * 3);
      }
      sampleOrganicSphere(n, 2.05, time * 0.85, this.sphereCache);
      const tgt = buffer.targetPositions;
      const has = buffer.hasTarget;
      const grp = buffer.groupId;
      for (let i = 0; i < n; i++) {
        // Preserve manually split or grabbed groups
        if (grp[i] !== 0) continue;
        const i3 = i * 3;
        tgt[i3] = this.sphereCache[i3];
        tgt[i3 + 1] = this.sphereCache[i3 + 1];
        tgt[i3 + 2] = this.sphereCache[i3 + 2];
        has[i] = 1;
      }
    }

    return {
      targetStiffness: this.idleTimer > 1.2 ? 3.8 : 1.15,
      flockingWeight: 1.0,
      boundaryRadius: 7.5,
      preserveTargets: false,
    };
  }
}
