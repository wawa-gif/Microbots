/**
 * Real measured FPS tracker with EWMA smoothing and bidirectional adaptive scaling.
 */
export class PerformanceMonitor {
  private frames = 0;
  private accumTime = 0;
  private fps = 0;
  private lowFpsDuration = 0;
  private highFpsDuration = 0;
  private adaptiveLevel = 0; // 0 = full, 1 = balanced, 2 = performance

  recordFrame(dt: number): number {
    this.frames++;
    this.accumTime += dt;
    if (this.accumTime >= 0.4) {
      const instant = this.frames / this.accumTime;
      this.fps = this.fps === 0 ? instant : this.fps * 0.45 + instant * 0.55;
      this.frames = 0;
      this.accumTime = 0;

      if (this.fps < 38 && this.fps > 1) {
        this.lowFpsDuration += 0.4;
        this.highFpsDuration = 0;
      } else if (this.fps > 52) {
        this.highFpsDuration += 0.4;
        this.lowFpsDuration = Math.max(0, this.lowFpsDuration - 0.4);
      } else {
        this.lowFpsDuration = Math.max(0, this.lowFpsDuration - 0.2);
        this.highFpsDuration = Math.max(0, this.highFpsDuration - 0.2);
      }
    }
    return Math.round(this.fps);
  }

  getFps(): number {
    return Math.round(this.fps);
  }

  getAdaptiveSuggestion(enabled: boolean): {
    trailCap: number;
    resolutionCap: number;
    particleScale: number;
    note: string | null;
  } {
    if (!enabled) {
      this.adaptiveLevel = 0;
      this.lowFpsDuration = 0;
      this.highFpsDuration = 0;
      return { trailCap: 1200, resolutionCap: 1.0, particleScale: 1.0, note: null };
    }

    if (this.lowFpsDuration > 4.0 && this.adaptiveLevel < 2) {
      this.adaptiveLevel = 2;
      this.lowFpsDuration = 0;
    } else if (this.lowFpsDuration > 2.0 && this.adaptiveLevel < 1) {
      this.adaptiveLevel = 1;
      this.lowFpsDuration = 0;
    } else if (this.highFpsDuration > 4.0 && this.adaptiveLevel > 0) {
      this.adaptiveLevel--;
      this.highFpsDuration = 0;
    }

    if (this.adaptiveLevel === 2) {
      return {
        trailCap: 200,
        resolutionCap: 0.72,
        particleScale: 0.65,
        note: 'ADAPTIVE: PERFORMANCE',
      };
    }
    if (this.adaptiveLevel === 1) {
      return {
        trailCap: 600,
        resolutionCap: 0.85,
        particleScale: 1.0,
        note: 'ADAPTIVE: BALANCED',
      };
    }
    return { trailCap: 1200, resolutionCap: 1.0, particleScale: 1.0, note: null };
  }
}
