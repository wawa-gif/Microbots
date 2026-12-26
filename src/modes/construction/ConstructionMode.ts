import { ParticleState, type Vector3Like } from '../../types/particle';
import type { GeometricPrimitive } from '../../types/swarm';
import { samplePrimitive } from '../../engine/geometry/ShapeSamplers';
import type { ParticleBuffer } from '../../engine/particles/ParticleBuffer';
import type { PhysicsEngine, PhysicsStepOptions } from '../../engine/physics/PhysicsEngine';
import type { ModeUpdateContext, SwarmModeController } from '../types';

interface ConstructSnapshot {
  targets: Float32Array;
  hasTarget: Uint8Array;
  groupId: Uint16Array;
  activeCount: number;
  drawCursor: number;
  nextGroupId: number;
  groupCenters: Array<{ groupId: number; center: Vector3Like }>;
}

const MAX_HISTORY = 30;

/**
 * Freeform Construction Mode:
 * - Index-finger / mouse drawing deposits persistent microbot trajectories
 * - Spawns any of the 8 geometric building blocks as independent groups
 * - Connects the two most recent structures with a particle bridge
 * - Full Undo / Redo snapshot stack
 */
export class ConstructionMode implements SwarmModeController {
  readonly id = 'construct' as const;

  private undoStack: ConstructSnapshot[] = [];
  private redoStack: ConstructSnapshot[] = [];
  private drawCursor = 0;
  private isDrawing = false;
  private activeStrokeGroup = 1;
  private lastDrawPoint: Vector3Like | null = null;
  private groupCenters: Array<{ groupId: number; center: Vector3Like }> = [];

  onEnter(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    physics.resetInteractionState();
    this.undoStack = [];
    this.redoStack = [];
    this.drawCursor = 0;
    this.isDrawing = false;
    this.lastDrawPoint = null;
    this.groupCenters = [];
    // Softly gather free particles into a faint ready plane/sphere so user can sculpt cleanly
    const sphere = samplePrimitive('sphere', buffer.activeCount, 2.2);
    buffer.assignTargets(sphere, buffer.activeCount, 0, ParticleState.Idle);
    this.pushSnapshot(buffer, physics);
  }

  onExit(): void {
    this.isDrawing = false;
    this.lastDrawPoint = null;
  }

  reset(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    this.pushSnapshot(buffer, physics);
    this.drawCursor = 0;
    this.groupCenters = [];
    const sphere = samplePrimitive('sphere', buffer.activeCount, 2.2);
    buffer.assignTargets(sphere, buffer.activeCount, 0, ParticleState.Idle);
  }

  private captureSnapshot(buffer: ParticleBuffer, physics: PhysicsEngine): ConstructSnapshot {
    const n = buffer.activeCount;
    return {
      targets: buffer.targetPositions.slice(0, n * 3),
      hasTarget: buffer.hasTarget.slice(0, n),
      groupId: buffer.groupId.slice(0, n),
      activeCount: n,
      drawCursor: this.drawCursor,
      nextGroupId: physics.getNextGroupId(),
      groupCenters: this.groupCenters.map((g) => ({
        groupId: g.groupId,
        center: { ...g.center },
      })),
    };
  }

  private pushSnapshot(buffer: ParticleBuffer, physics: PhysicsEngine): void {
    this.undoStack.push(this.captureSnapshot(buffer, physics));
    if (this.undoStack.length > MAX_HISTORY) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  private applySnapshot(snap: ConstructSnapshot, buffer: ParticleBuffer): void {
    const n = Math.min(snap.activeCount, buffer.activeCount);
    buffer.targetPositions.set(snap.targets.subarray(0, n * 3), 0);
    buffer.hasTarget.set(snap.hasTarget.subarray(0, n), 0);
    buffer.groupId.set(snap.groupId.subarray(0, n), 0);
    for (let i = 0; i < n; i++) {
      buffer.state[i] = ParticleState.Constructing;
      buffer.stateFloat[i] = ParticleState.Constructing;
    }
    this.drawCursor = snap.drawCursor;
    this.groupCenters = snap.groupCenters.map((g) => ({
      groupId: g.groupId,
      center: { ...g.center },
    }));
  }

  undo(buffer: ParticleBuffer, physics: PhysicsEngine): boolean {
    if (this.undoStack.length <= 1) return false;
    const current = this.captureSnapshot(buffer, physics);
    this.redoStack.push(current);
    const prev = this.undoStack.pop()!;
    this.applySnapshot(prev, buffer);
    return true;
  }

  redo(buffer: ParticleBuffer, physics: PhysicsEngine): boolean {
    if (this.redoStack.length === 0) return false;
    this.undoStack.push(this.captureSnapshot(buffer, physics));
    const next = this.redoStack.pop()!;
    this.applySnapshot(next, buffer);
    return true;
  }

  getUndoDepth(): number {
    return Math.max(0, this.undoStack.length - 1);
  }

  getRedoDepth(): number {
    return this.redoStack.length;
  }

  spawnPrimitive(
    shape: GeometricPrimitive,
    buffer: ParticleBuffer,
    physics: PhysicsEngine,
  ): void {
    this.pushSnapshot(buffer, physics);
    const n = buffer.activeCount;
    const groupId = physics.getNextGroupId();

    // Offset subsequent structures slightly so users can assemble multi-part compositions
    const existing = this.groupCenters.length;
    const offset =
      existing === 0
        ? { x: 0, y: 0, z: 0 }
        : {
            x: ((existing % 3) - 1) * 1.9,
            y: (Math.floor(existing / 3) % 2 === 0 ? 0.35 : -0.45),
            z: ((existing % 2) - 0.5) * 0.6,
          };

    const quota = Math.max(1200, Math.min(n, Math.floor(n * (existing === 0 ? 0.72 : 0.34))));
    const startIdx = existing === 0 ? 0 : this.drawCursor % n;
    const scale = existing === 0 ? 1.65 : 1.05;
    const pts = samplePrimitive(shape, quota, scale, offset);

    for (let i = 0; i < quota; i++) {
      const pIdx = (startIdx + i) % n;
      const i3 = pIdx * 3;
      const s3 = i * 3;
      buffer.targetPositions[i3] = pts[s3];
      buffer.targetPositions[i3 + 1] = pts[s3 + 1];
      buffer.targetPositions[i3 + 2] = pts[s3 + 2];
      buffer.hasTarget[pIdx] = 1;
      buffer.groupId[pIdx] = groupId;
      buffer.state[pIdx] = ParticleState.Constructing;
      buffer.stateFloat[pIdx] = ParticleState.Constructing;
    }

    this.drawCursor = (startIdx + quota) % n;
    this.groupCenters.push({ groupId, center: offset });
    if (this.groupCenters.length > 10) {
      this.groupCenters.shift();
    }
  }

  connectLastStructures(buffer: ParticleBuffer, physics: PhysicsEngine): boolean {
    if (this.groupCenters.length < 2) return false;
    this.pushSnapshot(buffer, physics);

    const a = this.groupCenters[this.groupCenters.length - 2].center;
    const b = this.groupCenters[this.groupCenters.length - 1].center;
    const bridgeGroup = physics.getNextGroupId();
    const n = buffer.activeCount;
    const bridgeCount = Math.min(700, Math.max(250, Math.floor(n * 0.08)));

    for (let i = 0; i < bridgeCount; i++) {
      const t = i / Math.max(1, bridgeCount - 1);
      const pIdx = (this.drawCursor + i) % n;
      const i3 = pIdx * 3;
      const angle = t * Math.PI * 10;
      const r = 0.08 + 0.06 * Math.sin(t * Math.PI);
      buffer.targetPositions[i3] = a.x + (b.x - a.x) * t + Math.cos(angle) * r;
      buffer.targetPositions[i3 + 1] = a.y + (b.y - a.y) * t + Math.sin(angle) * r;
      buffer.targetPositions[i3 + 2] = a.z + (b.z - a.z) * t + Math.sin(angle * 0.5) * r;
      buffer.hasTarget[pIdx] = 1;
      buffer.groupId[pIdx] = bridgeGroup;
      buffer.state[pIdx] = ParticleState.Constructing;
      buffer.stateFloat[pIdx] = ParticleState.Constructing;
    }

    this.drawCursor = (this.drawCursor + bridgeCount) % n;
    return true;
  }

  update(ctx: ModeUpdateContext): PhysicsStepOptions {
    const { buffer, physics, gesture } = ctx;
    const drawingNow = gesture.activeGesture === 'INDEX_CONSTRUCT';

    if (drawingNow) {
      const tip = gesture.primaryHand
        ? gesture.primaryHand.indexTipPosition
        : gesture.worldCursor;

      if (!this.isDrawing) {
        this.pushSnapshot(buffer, physics);
        this.isDrawing = true;
        this.activeStrokeGroup = physics.getNextGroupId();
        this.lastDrawPoint = { ...tip };
        this.groupCenters.push({ groupId: this.activeStrokeGroup, center: { ...tip } });
        if (this.groupCenters.length > 10) this.groupCenters.shift();
      } else if (this.lastDrawPoint) {
        const dx = tip.x - this.lastDrawPoint.x;
        const dy = tip.y - this.lastDrawPoint.y;
        const dz = tip.z - this.lastDrawPoint.z;
        const dist = Math.hypot(dx, dy, dz);

        if (dist >= 0.04) {
          const steps = Math.max(1, Math.min(18, Math.ceil(dist / 0.055)));
          const ptsPerStep = 14;
          const n = buffer.activeCount;
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const bx = this.lastDrawPoint.x + dx * t;
            const by = this.lastDrawPoint.y + dy * t;
            const bz = this.lastDrawPoint.z + dz * t;
            for (let p = 0; p < ptsPerStep; p++) {
              const pIdx = this.drawCursor % n;
              const i3 = pIdx * 3;
              const jx = (Math.random() - 0.5) * 0.14;
              const jy = (Math.random() - 0.5) * 0.14;
              const jz = (Math.random() - 0.5) * 0.14;
              buffer.targetPositions[i3] = bx + jx;
              buffer.targetPositions[i3 + 1] = by + jy;
              buffer.targetPositions[i3 + 2] = bz + jz;
              buffer.hasTarget[pIdx] = 1;
              buffer.groupId[pIdx] = this.activeStrokeGroup;
              buffer.state[pIdx] = ParticleState.Constructing;
              buffer.stateFloat[pIdx] = ParticleState.Constructing;
              buffer.energy[pIdx] = 0.9;
              this.drawCursor++;
            }
          }
          this.lastDrawPoint = { ...tip };
        }
      }
    } else if (this.isDrawing) {
      this.isDrawing = false;
      this.lastDrawPoint = null;
    }

    return {
      targetStiffness: 6.4,
      flockingWeight: 0.35,
      boundaryRadius: 8.5,
      preserveTargets: false,
    };
  }
}
