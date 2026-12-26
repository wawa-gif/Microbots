import type { CalibrationState, TrackedHand } from '../types/tracking';

const REQUIRED_SAMPLES = 24;
const MIN_VALID_PALM_SIZE = 0.05;
const MAX_VALID_PALM_SIZE = 0.45;

/**
 * Calibrates palm-size thresholds and relative depth baseline from the operator's live hand.
 * Uses median filtering to reject single-frame detection outliers.
 */
export class CalibrationController {
  private samples: number[] = [];
  private status: CalibrationState['status'] = 'idle';
  private calibratedPalmSize = 0.14;
  private startTime = 0;

  start(): void {
    this.samples = [];
    this.status = 'calibrating';
    this.startTime = performance.now();
  }

  markFallback(): void {
    this.status = 'fallback';
  }

  markComplete(palmSize?: number): void {
    if (palmSize && palmSize >= MIN_VALID_PALM_SIZE && palmSize <= MAX_VALID_PALM_SIZE) {
      this.calibratedPalmSize = palmSize;
    }
    this.status = 'complete';
  }

  reset(): void {
    this.samples = [];
    this.status = 'idle';
    this.calibratedPalmSize = 0.14;
  }

  update(hands: TrackedHand[], now = performance.now()): CalibrationState {
    if (this.status === 'complete' || this.status === 'fallback') {
      return this.getState();
    }
    if (this.status !== 'calibrating') {
      return this.getState();
    }

    const liveHand = hands.find((h) => !h.isSimulated && h.confidence > 0.45);
    if (liveHand) {
      const ps = liveHand.palmSize;
      if (ps >= MIN_VALID_PALM_SIZE && ps <= MAX_VALID_PALM_SIZE) {
        this.samples.push(ps);
      }
      if (this.samples.length >= REQUIRED_SAMPLES) {
        const sorted = [...this.samples].sort((a, b) => a - b);
        this.calibratedPalmSize = sorted[Math.floor(sorted.length / 2)];
        this.status = 'complete';
        return this.getState();
      }
    }

    const elapsed = now - this.startTime;
    const msg = liveHand
      ? `CALIBRATING PALM GEOMETRY... ${Math.round((this.samples.length / REQUIRED_SAMPLES) * 100)}%`
      : elapsed > 6000
        ? 'NO HAND DETECTED — RAISE HAND OR USE MOUSE'
        : 'DETECTING OPERATOR HANDS...';

    return {
      status: 'calibrating',
      progress: Math.min(1, this.samples.length / REQUIRED_SAMPLES),
      calibratedPalmSize: this.calibratedPalmSize,
      samplesCount: this.samples.length,
      message: msg,
    };
  }

  getCalibratedPalmSize(): number {
    return this.calibratedPalmSize;
  }

  getState(): CalibrationState {
    return {
      status: this.status,
      progress:
        this.status === 'complete'
          ? 1
          : Math.min(1, this.samples.length / REQUIRED_SAMPLES),
      calibratedPalmSize: this.calibratedPalmSize,
      samplesCount: this.samples.length,
      message:
        this.status === 'complete'
          ? 'CALIBRATION COMPLETE'
          : this.status === 'fallback'
            ? 'MANUAL INTERFACE ACTIVE'
            : this.status === 'calibrating'
              ? 'CALIBRATING PALM GEOMETRY...'
              : 'AWAITING OPERATOR INPUT...',
    };
  }
}
