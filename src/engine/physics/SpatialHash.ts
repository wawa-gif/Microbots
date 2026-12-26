/**
 * Zero-allocation chained flat-array spatial hash grid for O(n) neighbor queries.
 */
export class SpatialHash {
  private readonly tableSize: number;
  private readonly tableMask: number;
  private readonly head: Int32Array;
  private readonly next: Int32Array;
  readonly cellSize: number;
  private readonly invCellSize: number;

  constructor(maxParticles: number, cellSize = 0.45, tableSize = 16384) {
    // Ensure power-of-two table size for bitmasking
    let pow2 = 1;
    while (pow2 < tableSize) pow2 <<= 1;
    this.tableSize = pow2;
    this.tableMask = pow2 - 1;
    this.head = new Int32Array(pow2);
    this.next = new Int32Array(maxParticles);
    this.head.fill(-1);
    this.next.fill(-1);
    this.cellSize = cellSize;
    this.invCellSize = 1 / cellSize;
  }

  private hashCell(cx: number, cy: number, cz: number): number {
    // Large primes for spatial hashing with low collision rate
    const h = (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ Math.imul(cz, 83492791)) & this.tableMask;
    return h;
  }

  rebuild(positions: Float32Array, activeCount: number): void {
    this.head.fill(-1);
    const inv = this.invCellSize;
    const n = Math.min(activeCount, this.next.length);

    for (let i = 0; i < n; i++) {
      const i3 = i * 3;
      const cx = Math.floor(positions[i3] * inv);
      const cy = Math.floor(positions[i3 + 1] * inv);
      const cz = Math.floor(positions[i3 + 2] * inv);
      const bucket = this.hashCell(cx, cy, cz);
      this.next[i] = this.head[bucket];
      this.head[bucket] = i;
    }
  }

  /**
   * Visit neighbor particle indices within `radius` around (x, y, z).
   * Caps visited count at `maxNeighbors` for deterministic frame budgets.
   */
  queryNeighbors(
    positions: Float32Array,
    selfIndex: number,
    x: number,
    y: number,
    z: number,
    radius: number,
    visitor: (neighborIndex: number, dx: number, dy: number, dz: number, distSq: number) => void,
    maxNeighbors = 10,
  ): number {
    const inv = this.invCellSize;
    const minX = Math.floor((x - radius) * inv);
    const maxX = Math.floor((x + radius) * inv);
    const minY = Math.floor((y - radius) * inv);
    const maxY = Math.floor((y + radius) * inv);
    const minZ = Math.floor((z - radius) * inv);
    const maxZ = Math.floor((z + radius) * inv);
    const rSq = radius * radius;

    let found = 0;
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          let idx = this.head[this.hashCell(cx, cy, cz)];
          let probes = 0;
          while (idx !== -1 && probes++ < 48) {
            if (idx !== selfIndex) {
              const j3 = idx * 3;
              const dx = positions[j3] - x;
              const dy = positions[j3 + 1] - y;
              const dz = positions[j3 + 2] - z;
              const distSq = dx * dx + dy * dy + dz * dz;
              if (distSq > 1e-8 && distSq <= rSq) {
                visitor(idx, dx, dy, dz, distSq);
                found++;
                if (found >= maxNeighbors) return found;
              }
            }
            idx = this.next[idx];
          }
        }
      }
    }
    return found;
  }

  /**
   * Zero-allocation, zero-closure hot-path flocking accumulator.
   * Probes the particle's own cell plus 6 face-adjacent cells (7 probes instead of 27).
   * Writes [sepX, sepY, sepZ, cohX, cohY, cohZ, aliX, aliY, aliZ, count] into `out`.
   */
  accumulateFlocking(
    positions: Float32Array,
    velocities: Float32Array,
    selfIndex: number,
    x: number,
    y: number,
    z: number,
    radiusSq: number,
    sepRadiusSq: number,
    maxNeighbors: number,
    out: Float32Array,
  ): number {
    const inv = this.invCellSize;
    const cx = Math.floor(x * inv);
    const cy = Math.floor(y * inv);
    const cz = Math.floor(z * inv);
    const head = this.head;
    const next = this.next;
    const mask = this.tableMask;

    let sepX = 0;
    let sepY = 0;
    let sepZ = 0;
    let cohX = 0;
    let cohY = 0;
    let cohZ = 0;
    let aliX = 0;
    let aliY = 0;
    let aliZ = 0;
    let count = 0;

    // 7-cell face-neighbor stencil: center + ±X, ±Y, ±Z
    for (let s = 0; s < 7 && count < maxNeighbors; s++) {
      let ncx = cx;
      let ncy = cy;
      let ncz = cz;
      if (s === 1) ncx = cx + 1;
      else if (s === 2) ncx = cx - 1;
      else if (s === 3) ncy = cy + 1;
      else if (s === 4) ncy = cy - 1;
      else if (s === 5) ncz = cz + 1;
      else if (s === 6) ncz = cz - 1;

      const bucket =
        (Math.imul(ncx, 73856093) ^ Math.imul(ncy, 19349663) ^ Math.imul(ncz, 83492791)) & mask;
      let idx = head[bucket];
      let probes = 0;

      while (idx !== -1 && probes++ < 48) {
        if (idx !== selfIndex) {
          const j3 = idx * 3;
          const dx = positions[j3] - x;
          const dy = positions[j3 + 1] - y;
          const dz = positions[j3 + 2] - z;
          const distSq = dx * dx + dy * dy + dz * dz;
          if (distSq > 1e-8 && distSq <= radiusSq) {
            count++;
            if (distSq < sepRadiusSq) {
              const invDist = 1 / (Math.sqrt(distSq) + 0.04);
              sepX -= dx * invDist;
              sepY -= dy * invDist;
              sepZ -= dz * invDist;
            }
            cohX += dx;
            cohY += dy;
            cohZ += dz;
            aliX += velocities[j3];
            aliY += velocities[j3 + 1];
            aliZ += velocities[j3 + 2];
            if (count >= maxNeighbors) break;
          }
        }
        idx = next[idx];
      }
    }

    out[0] = sepX;
    out[1] = sepY;
    out[2] = sepZ;
    out[3] = cohX;
    out[4] = cohY;
    out[5] = cohZ;
    out[6] = aliX;
    out[7] = aliY;
    out[8] = aliZ;
    out[9] = count;
    return count;
  }

  /** Helper returning count of head slots initialized (for unit verification). */
  getTableSize(): number {
    return this.tableSize;
  }
}
