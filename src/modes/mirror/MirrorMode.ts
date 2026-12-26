import { ParticleState } from '../../types/particle';
import type { TrackedHand } from '../../types/tracking';
import { sampleHandsGeometry } from '../../engine/geometry/HandGeometrySampler';
import type { ParticleBuffer } from '../../engine/particles/ParticleBuffer';
import type { PhysicsEngine, PhysicsStepOptions } from '../../engine/physics/PhysicsEngine';
import type { ModeUpdateContext, SwarmModeController } from '../types';

/**
 * Mirror Mode: reconstructs a procedural 3D particle hand skeleton/volume from live
 * MediaPipe 21-landmark output (supports 1 or 2 hands, plus animated fallback pose).
 */
export class MirrorMode implements SwarmModeController {
  readonly id = 'mirror' as const;
  private sampleOut = new Float32Array(0);
  private lastSampleTime = -1;

  onEnter(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    this.updateTargets(buffer, [], 0);
  }

  onExit(): void {
    // Nothing persistent
  }

  reset(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    this.updateTargets(buffer, [], 0);
  }

  private updateTargets(buffer: ParticleBuffer, hands: TrackedHand[], time: number): void {
    const n = buffer.activeCount;
    if (this.sampleOut.length < n * 3) {
      this.sampleOut = new Float32Array(n * 3);
    }
    sampleHandsGeometry(hands, n, time, this.sampleOut);
    const tgt = buffer.targetPositions;
    const has = buffer.hasTarget;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      tgt[i3] = this.sampleOut[i3];
      tgt[i3 + 1] = this.sampleOut[i3 + 1];
      tgt[i3 + 2] = this.sampleOut[i3 + 2];
      has[i] = 1;
      buffer.groupId[i] = 1;
      if (buffer.state[i] === ParticleState.Idle) {
        buffer.state[i] = ParticleState.Constructing;
        buffer.stateFloat[i] = ParticleState.Constructing;
      }
    }
  }

  update(ctx: ModeUpdateContext): PhysicsStepOptions {
    const { buffer, gesture, time } = ctx;
    if (time - this.lastSampleTime >= 0.032) {
      this.lastSampleTime = time;
      const hands: TrackedHand[] = [];
      if (gesture.leftHand) hands.push(gesture.leftHand);
      if (gesture.rightHand) hands.push(gesture.rightHand);
      this.updateTargets(buffer, hands, time);
    }

    return {
      targetStiffness: 11.5,
      flockingWeight: 0.14,
      boundaryRadius: 8.5,
      preserveTargets: true,
    };
  }
}
