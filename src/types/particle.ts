export enum ParticleState {
  Idle = 0,
  Attracted = 1,
  Repelled = 2,
  Grabbed = 3,
  Constructing = 4,
  Assembled = 5,
  Dispersed = 6,
}

export interface Vector3Like {
  x: number;
  y: number;
  z: number;
}

export interface Microbot {
  id: number;
  position: Vector3Like;
  velocity: Vector3Like;
  acceleration: Vector3Like;
  targetPosition: Vector3Like;
  mass: number;
  energy: number;
  brightness: number;
  groupId: number;
  state: ParticleState;
}

export type RenderStyle = 'hybrid' | 'ascii' | 'point_cloud';

export type AsciiCharsetId = 'standard' | 'binary' | 'dense' | 'technical';

export const ASCII_CHARSETS: Record<AsciiCharsetId, { label: string; chars: string }> = {
  standard: { label: 'STANDARD', chars: '.:;+*xo#@01' },
  binary: { label: 'BINARY', chars: '.:01' },
  dense: { label: 'DENSE', chars: '.,:;!i+*xo%#MW@' },
  technical: { label: 'TECH', chars: '.-:/\\|+x*#01[]' },
};

export type ParticleCountPreset = 2000 | 5000 | 10000 | 25000 | 50000;

export const PARTICLE_COUNT_PRESETS: ParticleCountPreset[] = [
  2000, 5000, 10000, 25000, 50000,
];

export const MAX_PARTICLES = 50000;
