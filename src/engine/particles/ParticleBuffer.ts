import { MAX_PARTICLES, ParticleState, type Microbot } from '../../types/particle';

/**
 * Structure-of-Arrays (SoA) TypedArray container for up to 50,000 microbots.
 * Avoids per-frame GC allocation and allows direct upload to WebGL BufferAttributes.
 */
export class ParticleBuffer {
  readonly capacity: number;
  activeCount: number;

  readonly positions: Float32Array;
  readonly prevPositions: Float32Array;
  readonly velocities: Float32Array;
  readonly accelerations: Float32Array;
  readonly targetPositions: Float32Array;
  readonly grabOffsets: Float32Array;

  /** 1 if particle currently has a structural target position, 0 if free */
  readonly hasTarget: Uint8Array;
  readonly state: Uint8Array;
  /** Persistent group identifier (0 = ambient/ungrouped, 1+ = structure/split group) */
  readonly groupId: Uint16Array;

  readonly mass: Float32Array;
  readonly energy: Float32Array;
  readonly brightness: Float32Array;
  readonly glyphIndex: Float32Array;
  /** 0 = point-cloud dot, 1 = ASCII glyph (used in hybrid render mode) */
  readonly renderKind: Float32Array;
  /** Deterministic per-particle random seed in [0, 1) */
  readonly seed: Float32Array;
  /** Float mirror of state for WebGL shader attribute binding */
  readonly stateFloat: Float32Array;

  constructor(initialCount = 10000, capacity = MAX_PARTICLES) {
    this.capacity = capacity;
    this.activeCount = Math.min(Math.max(100, initialCount), capacity);

    this.positions = new Float32Array(capacity * 3);
    this.prevPositions = new Float32Array(capacity * 3);
    this.velocities = new Float32Array(capacity * 3);
    this.accelerations = new Float32Array(capacity * 3);
    this.targetPositions = new Float32Array(capacity * 3);
    this.grabOffsets = new Float32Array(capacity * 3);

    this.hasTarget = new Uint8Array(capacity);
    this.state = new Uint8Array(capacity);
    this.groupId = new Uint16Array(capacity);

    this.mass = new Float32Array(capacity);
    this.energy = new Float32Array(capacity);
    this.brightness = new Float32Array(capacity);
    this.glyphIndex = new Float32Array(capacity);
    this.renderKind = new Float32Array(capacity);
    this.seed = new Float32Array(capacity);
    this.stateFloat = new Float32Array(capacity);

    // Deterministic seeded PRNG for consistent particle identity
    let s = 0x9e3779b9;
    const rand = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      return ((s >>> 0) % 100000) / 100000;
    };

    for (let i = 0; i < capacity; i++) {
      const r = rand();
      this.seed[i] = r;
      this.mass[i] = 0.75 + rand() * 0.65;
      this.energy[i] = 0.2 + rand() * 0.25;
      this.brightness[i] = 0.35 + rand() * 0.5;
      this.glyphIndex[i] = Math.floor(rand() * 11);
      // Hybrid default: ~52% ASCII glyphs, ~48% crisp micro-dots
      this.renderKind[i] = rand() > 0.48 ? 1.0 : 0.0;
      this.state[i] = ParticleState.Idle;
      this.stateFloat[i] = ParticleState.Idle;
    }

    this.initializeScattered();
  }

  /**
   * Scatter particles across a wide volume for the cinematic startup sequence.
   */
  initializeScattered(spread = 9.5): void {
    for (let i = 0; i < this.capacity; i++) {
      const i3 = i * 3;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const radius = 2.6 + Math.pow(Math.random(), 0.7) * spread;
      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.sin(phi) * Math.sin(theta);
      const z = radius * Math.cos(phi);

      this.positions[i3] = x;
      this.positions[i3 + 1] = y;
      this.positions[i3 + 2] = z;
      this.prevPositions[i3] = x;
      this.prevPositions[i3 + 1] = y;
      this.prevPositions[i3 + 2] = z;

      this.velocities[i3] = (Math.random() - 0.5) * 0.12;
      this.velocities[i3 + 1] = (Math.random() - 0.5) * 0.12;
      this.velocities[i3 + 2] = (Math.random() - 0.5) * 0.12;

      this.accelerations[i3] = 0;
      this.accelerations[i3 + 1] = 0;
      this.accelerations[i3 + 2] = 0;

      this.hasTarget[i] = 0;
      this.groupId[i] = 0;
      this.state[i] = ParticleState.Idle;
      this.stateFloat[i] = ParticleState.Idle;
      this.brightness[i] = 0.18 + this.seed[i] * 0.45;
      this.energy[i] = 0.15;
    }
  }

  /**
   * Assign a target point cloud to the first `count` active particles smoothly (no teleport).
   */
  assignTargets(
    targets: Float32Array,
    targetCount?: number,
    group = 0,
    state: ParticleState = ParticleState.Constructing,
  ): void {
    const n = Math.min(targetCount ?? this.activeCount, this.activeCount);
    const availableTargets = Math.floor(targets.length / 3);
    if (availableTargets === 0) return;

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const tIdx = (i % availableTargets) * 3;
      this.targetPositions[i3] = targets[tIdx];
      this.targetPositions[i3 + 1] = targets[tIdx + 1];
      this.targetPositions[i3 + 2] = targets[tIdx + 2];
      this.hasTarget[i] = 1;
      this.groupId[i] = group;
      this.state[i] = state;
      this.stateFloat[i] = state;
    }
  }

  /**
   * Release all targets so microbots return to free organic physics.
   */
  clearTargets(onlyGroup?: number): void {
    for (let i = 0; i < this.activeCount; i++) {
      if (onlyGroup !== undefined && this.groupId[i] !== onlyGroup) continue;
      this.hasTarget[i] = 0;
      this.state[i] = ParticleState.Idle;
      this.stateFloat[i] = ParticleState.Idle;
    }
  }

  /**
   * Resize active microbot count smoothly without reallocating WebGL buffers.
   */
  setActiveCount(nextCount: number): number {
    const clamped = Math.min(Math.max(500, Math.round(nextCount)), this.capacity);
    if (clamped > this.activeCount) {
      // Newly activated microbots gently emerge from existing active particle locations
      const sourceCount = Math.max(1, this.activeCount);
      for (let i = this.activeCount; i < clamped; i++) {
        const src = (i % sourceCount) * 3;
        const i3 = i * 3;
        const jitter = 0.12;
        this.positions[i3] = this.positions[src] + (Math.random() - 0.5) * jitter;
        this.positions[i3 + 1] = this.positions[src + 1] + (Math.random() - 0.5) * jitter;
        this.positions[i3 + 2] = this.positions[src + 2] + (Math.random() - 0.5) * jitter;
        this.prevPositions[i3] = this.positions[i3];
        this.prevPositions[i3 + 1] = this.positions[i3 + 1];
        this.prevPositions[i3 + 2] = this.positions[i3 + 2];
        this.velocities[i3] = this.velocities[src] * 0.5;
        this.velocities[i3 + 1] = this.velocities[src + 1] * 0.5;
        this.velocities[i3 + 2] = this.velocities[src + 2] * 0.5;
        this.targetPositions[i3] = this.targetPositions[src];
        this.targetPositions[i3 + 1] = this.targetPositions[src + 1];
        this.targetPositions[i3 + 2] = this.targetPositions[src + 2];
        this.hasTarget[i] = this.hasTarget[i % sourceCount];
        this.groupId[i] = this.groupId[i % sourceCount];
        this.state[i] = ParticleState.Idle;
        this.stateFloat[i] = ParticleState.Idle;
        this.energy[i] = 0.35;
      }
    }
    this.activeCount = clamped;
    return clamped;
  }

  /**
   * Snapshot a single particle into the ergonomic Microbot object structure.
   */
  getMicrobot(id: number): Microbot {
    const i = Math.min(Math.max(0, id), this.activeCount - 1);
    const i3 = i * 3;
    return {
      id: i,
      position: {
        x: this.positions[i3],
        y: this.positions[i3 + 1],
        z: this.positions[i3 + 2],
      },
      velocity: {
        x: this.velocities[i3],
        y: this.velocities[i3 + 1],
        z: this.velocities[i3 + 2],
      },
      acceleration: {
        x: this.accelerations[i3],
        y: this.accelerations[i3 + 1],
        z: this.accelerations[i3 + 2],
      },
      targetPosition: {
        x: this.targetPositions[i3],
        y: this.targetPositions[i3 + 1],
        z: this.targetPositions[i3 + 2],
      },
      mass: this.mass[i],
      energy: this.energy[i],
      brightness: this.brightness[i],
      groupId: this.groupId[i],
      state: this.state[i] as ParticleState,
    };
  }

  /**
   * Export active positions and group IDs as compact plain arrays for IndexedDB / JSON.
   */
  snapshot(maxPoints = 25000): { positions: number[]; groupIds: number[]; count: number } {
    const stride = this.activeCount > maxPoints ? Math.ceil(this.activeCount / maxPoints) : 1;
    const positions: number[] = [];
    const groupIds: number[] = [];
    for (let i = 0; i < this.activeCount; i += stride) {
      const i3 = i * 3;
      positions.push(
        Math.round(this.positions[i3] * 1000) / 1000,
        Math.round(this.positions[i3 + 1] * 1000) / 1000,
        Math.round(this.positions[i3 + 2] * 1000) / 1000,
      );
      groupIds.push(this.groupId[i]);
    }
    return { positions, groupIds, count: groupIds.length };
  }

  /**
   * Load a saved snapshot smoothly into target positions (no jarring teleport).
   */
  loadSnapshot(positions: number[], groupIds?: number[]): void {
    const count = Math.floor(positions.length / 3);
    if (count === 0) return;
    for (let i = 0; i < this.activeCount; i++) {
      const srcIdx = i % count;
      const s3 = srcIdx * 3;
      const i3 = i * 3;
      this.targetPositions[i3] = positions[s3];
      this.targetPositions[i3 + 1] = positions[s3 + 1];
      this.targetPositions[i3 + 2] = positions[s3 + 2];
      this.hasTarget[i] = 1;
      this.groupId[i] = groupIds && groupIds[srcIdx] !== undefined ? groupIds[srcIdx] : 1;
      this.state[i] = ParticleState.Constructing;
      this.stateFloat[i] = ParticleState.Constructing;
    }
  }

  /**
   * Count distinct active group IDs (excluding 0).
   */
  countGroups(): number {
    const seen = new Set<number>();
    for (let i = 0; i < this.activeCount; i++) {
      const g = this.groupId[i];
      if (g > 0) seen.add(g);
    }
    return Math.max(1, seen.size);
  }

  /**
   * Compute bounding box and centroid of active swarm.
   */
  computeBounds(): {
    minX: number;
    minY: number;
    minZ: number;
    maxX: number;
    maxY: number;
    maxZ: number;
    cx: number;
    cy: number;
    cz: number;
  } {
    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;
    let sx = 0;
    let sy = 0;
    let sz = 0;

    // Stride to keep bounds check fast on 50k particles
    const stride = this.activeCount > 15000 ? 4 : 1;
    let count = 0;

    for (let i = 0; i < this.activeCount; i += stride) {
      const i3 = i * 3;
      const x = this.positions[i3];
      const y = this.positions[i3 + 1];
      const z = this.positions[i3 + 2];
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
      sx += x;
      sy += y;
      sz += z;
      count++;
    }

    if (count === 0) {
      return { minX: -1, minY: -1, minZ: -1, maxX: 1, maxY: 1, maxZ: 1, cx: 0, cy: 0, cz: 0 };
    }

    return {
      minX,
      minY,
      minZ,
      maxX,
      maxY,
      maxZ,
      cx: sx / count,
      cy: sy / count,
      cz: sz / count,
    };
  }
}
