/**
 * Optional ambient WebAudio sound engine (disabled by default).
 * Generates subtle atmospheric drone + micro-mechanical resonance modulated by swarm energy.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneOscA: OscillatorNode | null = null;
  private droneOscB: OscillatorNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private enabled = false;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.ensureContext();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.08, this.ctx.currentTime, 0.35);
      }
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.25);
    }
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    filter.Q.value = 2.4;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 54;

    const oscB = ctx.createOscillator();
    oscB.type = 'triangle';
    oscB.frequency.value = 108.5;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.25;

    oscA.connect(filter);
    oscB.connect(subGain);
    subGain.connect(filter);
    filter.connect(masterGain);
    masterGain.connect(ctx.destination);

    oscA.start();
    oscB.start();

    this.ctx = ctx;
    this.filter = filter;
    this.masterGain = masterGain;
    this.droneOscA = oscA;
    this.droneOscB = oscB;
  }

  update(kineticEnergy: number, burstTriggered: boolean): void {
    if (!this.enabled || !this.ctx || !this.filter || !this.droneOscA || !this.droneOscB) return;
    const now = this.ctx.currentTime;
    const energy = Math.min(1, kineticEnergy / 5.0);
    this.filter.frequency.setTargetAtTime(180 + energy * 720, now, 0.18);
    this.droneOscA.frequency.setTargetAtTime(52 + energy * 18, now, 0.2);
    this.droneOscB.frequency.setTargetAtTime(104 + energy * 42, now, 0.2);

    if (burstTriggered && this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.18, now, 0.03);
      this.masterGain.gain.setTargetAtTime(0.08, now + 0.18, 0.45);
    }
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.droneOscA = null;
      this.droneOscB = null;
      this.filter = null;
    }
  }
}
