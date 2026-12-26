import type { AppMode } from '../types/swarm';
import type { GestureFrame } from '../types/tracking';
import type { ParticleBuffer } from '../engine/particles/ParticleBuffer';
import type { PhysicsEngine, PhysicsStepOptions } from '../engine/physics/PhysicsEngine';

export interface ModeUpdateContext {
  buffer: ParticleBuffer;
  physics: PhysicsEngine;
  gesture: GestureFrame;
  dt: number;
  time: number;
}

export interface SwarmModeController {
  readonly id: AppMode;
  onEnter(buffer: ParticleBuffer, physics: PhysicsEngine): void;
  onExit(): void;
  update(ctx: ModeUpdateContext): PhysicsStepOptions;
  reset(buffer: ParticleBuffer, physics: PhysicsEngine): void;
}
