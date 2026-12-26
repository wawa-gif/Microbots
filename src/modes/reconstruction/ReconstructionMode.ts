import { ParticleState } from '../../types/particle';
import type { BuiltInModelId } from '../../types/swarm';
import {
  loadAndSampleModelFile,
  sampleBuiltInModel,
  type SampledModel,
} from '../../engine/geometry/ModelSampler';
import type { ParticleBuffer } from '../../engine/particles/ParticleBuffer';
import type { PhysicsEngine, PhysicsStepOptions } from '../../engine/physics/PhysicsEngine';
import type { ModeUpdateContext, SwarmModeController } from '../types';

/**
 * Object Reconstruction Mode:
 * - Supports .OBJ, .GLB, .GLTF uploads via Three.js loaders + MeshSurfaceSampler
 * - Ships with 3 built-in sampled meshes so it works immediately
 * - Interactive rotate, resize, deform, disassemble, and reconstruct controls
 */
export class ReconstructionMode implements SwarmModeController {
  readonly id = 'reconstruct' as const;

  private basePoints: Float32Array<ArrayBufferLike> = new Float32Array(0);
  private modelName = 'TORUS KNOT';
  private scale = 1.0;
  private deform = 0.0;
  private rotY = 0;
  private assembled = true;
  private dirty = true;

  onEnter(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    if (this.basePoints.length === 0) {
      this.loadBuiltIn('torus_knot', buffer);
    } else {
      this.assembled = true;
      this.dirty = true;
      this.applyTransform(buffer, 0);
    }
  }

  onExit(): void {
    // Keep last loaded model cached for instant re-entry
  }

  reset(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    this.scale = 1.0;
    this.deform = 0.0;
    this.rotY = 0;
    this.assembled = true;
    this.dirty = true;
    this.applyTransform(buffer, 0);
  }

  loadBuiltIn(id: BuiltInModelId, buffer: ParticleBuffer): SampledModel {
    const model = sampleBuiltInModel(id, Math.max(buffer.activeCount, 12000));
    this.basePoints = model.points;
    this.modelName = model.name;
    this.assembled = true;
    this.scale = 1.0;
    this.deform = 0.0;
    this.dirty = true;
    this.applyTransform(buffer, 0);
    return model;
  }

  async loadFile(file: File, buffer: ParticleBuffer): Promise<SampledModel> {
    const model = await loadAndSampleModelFile(file, Math.max(buffer.activeCount, 15000));
    this.basePoints = model.points;
    this.modelName = model.name;
    this.assembled = true;
    this.scale = 1.0;
    this.deform = 0.0;
    this.dirty = true;
    this.applyTransform(buffer, 0);
    return model;
  }

  setScale(scale: number): void {
    this.scale = Math.max(0.4, Math.min(2.2, scale));
    this.dirty = true;
  }

  setDeform(deform: number): void {
    this.deform = Math.max(0, Math.min(1.5, deform));
    this.dirty = true;
  }

  disassemble(buffer: ParticleBuffer): void {
    this.assembled = false;
    const n = buffer.activeCount;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const x = buffer.positions[i3];
      const y = buffer.positions[i3 + 1];
      const z = buffer.positions[i3 + 2];
      const len = Math.hypot(x, y, z) + 0.05;
      const kick = 2.8 + buffer.seed[i] * 4.5;
      buffer.velocities[i3] += (x / len) * kick;
      buffer.velocities[i3 + 1] += (y / len) * kick;
      buffer.velocities[i3 + 2] += (z / len) * kick;
      buffer.hasTarget[i] = 0;
      buffer.state[i] = ParticleState.Dispersed;
      buffer.stateFloat[i] = ParticleState.Dispersed;
      buffer.energy[i] = 0.95;
    }
  }

  reconstruct(buffer: ParticleBuffer): void {
    this.assembled = true;
    this.dirty = true;
    this.applyTransform(buffer, 0);
  }

  getModelName(): string {
    return this.modelName;
  }

  getScale(): number {
    return this.scale;
  }

  getDeform(): number {
    return this.deform;
  }

  isAssembled(): boolean {
    return this.assembled;
  }

  private applyTransform(buffer: ParticleBuffer, time: number): void {
    const baseCount = Math.floor(this.basePoints.length / 3);
    if (baseCount === 0) return;

    const n = buffer.activeCount;
    const cosY = Math.cos(this.rotY);
    const sinY = Math.sin(this.rotY);
    const s = this.scale;
    const d = this.deform;

    for (let i = 0; i < n; i++) {
      const bIdx = (i % baseCount) * 3;
      const i3 = i * 3;
      let bx = this.basePoints[bIdx] * s;
      let by = this.basePoints[bIdx + 1] * s;
      let bz = this.basePoints[bIdx + 2] * s;

      if (d > 0.005) {
        const wave = Math.sin(by * 2.4 + time * 2.2) * d * 0.42;
        const twist = by * d * 0.55;
        const ct = Math.cos(twist);
        const st = Math.sin(twist);
        const tx = bx * ct - bz * st + wave;
        const tz = bx * st + bz * ct;
        bx = tx;
        bz = tz;
      }

      const rx = bx * cosY - bz * sinY;
      const rz = bx * sinY + bz * cosY;

      buffer.targetPositions[i3] = rx;
      buffer.targetPositions[i3 + 1] = by;
      buffer.targetPositions[i3 + 2] = rz;
      buffer.hasTarget[i] = this.assembled ? 1 : 0;
      buffer.groupId[i] = 1;
      if (this.assembled) {
        buffer.state[i] = ParticleState.Constructing;
        buffer.stateFloat[i] = ParticleState.Constructing;
      }
    }
  }

  update(ctx: ModeUpdateContext): PhysicsStepOptions {
    const { buffer, gesture, dt, time } = ctx;

    // Gentle rotation when assembled & not actively grabbed
    if (this.assembled && gesture.activeGesture !== 'PINCH' && gesture.activeGesture !== 'TWO_HAND_MANIPULATE') {
      this.rotY += dt * 0.22;
      this.dirty = true;
    }

    if (this.assembled && gesture.activeGesture === 'WRIST_ROTATE') {
      this.rotY += gesture.angularVelocity * dt * 1.4;
      this.dirty = true;
    }

    if (this.assembled && (this.dirty || this.deform > 0.005)) {
      this.dirty = false;
      this.applyTransform(buffer, time);
    }

    return {
      targetStiffness: this.assembled ? 8.2 : 0.0,
      flockingWeight: this.assembled ? 0.2 : 0.65,
      boundaryRadius: 8.5,
      preserveTargets: true,
    };
  }
}
