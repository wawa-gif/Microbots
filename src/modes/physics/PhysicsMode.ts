import { ParticleState } from '../../types/particle';
import type { ParticleBuffer } from '../../engine/particles/ParticleBuffer';
import type { PhysicsEngine, PhysicsStepOptions } from '../../engine/physics/PhysicsEngine';
import type { SwarmModeController } from '../types';

/**
 * Physics Mode: releases particles from rigid targets so the user can experiment directly
 * with gravity, attraction/repulsion, mass, damping, turbulence, cohesion, vortex, and presets.
 */
export class PhysicsMode implements SwarmModeController {
  readonly id = 'physics' as const;

  onEnter(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    buffer.clearTargets();
    // Seed gentle orbital motion so fluid/vortex presets look alive immediately
    const n = buffer.activeCount;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const x = buffer.positions[i3];
      const z = buffer.positions[i3 + 2];
      buffer.velocities[i3] += -z * 0.32;
      buffer.velocities[i3 + 2] += x * 0.32;
      buffer.state[i] = ParticleState.Idle;
      buffer.stateFloat[i] = ParticleState.Idle;
    }
  }

  onExit(): void {
    // Nothing persistent
  }

  reset(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    const n = buffer.activeCount;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const theta = buffer.seed[i] * Math.PI * 2;
      const phi = Math.acos(2 * (((i * 37) % 1000) / 1000) - 1);
      const r = 0.8 + (i % 7) * 0.25;
      buffer.positions[i3] = Math.sin(phi) * Math.cos(theta) * r;
      buffer.positions[i3 + 1] = Math.cos(phi) * r;
      buffer.positions[i3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
      buffer.velocities[i3] = -Math.sin(theta) * 0.8;
      buffer.velocities[i3 + 1] = 0;
      buffer.velocities[i3 + 2] = Math.cos(theta) * 0.8;
      buffer.hasTarget[i] = 0;
      buffer.groupId[i] = 0;
    }
  }

  update(): PhysicsStepOptions {
    return {
      targetStiffness: 0.0,
      flockingWeight: 1.25,
      boundaryRadius: 6.8,
      preserveTargets: false,
    };
  }
}
