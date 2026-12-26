import { ParticleState } from '../../types/particle';
import { sampleOrganicSphere } from '../geometry/ShapeSamplers';
import type { ParticleBuffer } from '../particles/ParticleBuffer';

/**
 * Orchestrates the cinematic boot sequence:
 * Scattered particles on pure black gradually converge into an unstable pulsing organic sphere.
 */
export class StartupSequence {
  private elapsed = 0;
  private sphereCache = new Float32Array(0);
  private lastSample = -1;

  reset(buffer: ParticleBuffer): void {
    this.elapsed = 0;
    this.lastSample = -1;
    buffer.initializeScattered(10.5);
    this.sampleSphere(buffer, 0);
  }

  private sampleSphere(buffer: ParticleBuffer, time: number): void {
    const n = buffer.activeCount;
    if (this.sphereCache.length < n * 3) {
      this.sphereCache = new Float32Array(n * 3);
    }
    sampleOrganicSphere(n, 1.95, time, this.sphereCache);
    buffer.assignTargets(this.sphereCache, n, 0, ParticleState.Constructing);
  }

  /**
   * Returns current spring strength multiplier (0.0 -> 1.0) so particles start
   * suspended in darkness before smoothly assembling inward.
   */
  update(buffer: ParticleBuffer, dt: number, time: number): number {
    this.elapsed += dt;

    if (time - this.lastSample > 0.14) {
      this.lastSample = time;
      const n = buffer.activeCount;
      if (this.sphereCache.length < n * 3) {
        this.sphereCache = new Float32Array(n * 3);
      }
      sampleOrganicSphere(n, 1.95, time * 1.15, this.sphereCache);
      const tgt = buffer.targetPositions;
      for (let i = 0; i < n * 3; i++) {
        tgt[i] = this.sphereCache[i];
      }
    }

    // Hold faint scattered drift for 0.8s, then ramp inward over 3.2s
    if (this.elapsed < 0.8) {
      return 0.08;
    }
    const ramp = Math.min(1, (this.elapsed - 0.8) / 3.2);
    return 0.12 + ramp * ramp * 0.88;
  }
}
