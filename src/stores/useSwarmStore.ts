import { create } from 'zustand';
import type {
  AsciiCharsetId,
  ParticleCountPreset,
  RenderStyle,
} from '../types/particle';
import type { CalibrationState } from '../types/tracking';
import type {
  AppMode,
  AppPhase,
  ConstructTool,
  PhysicsParams,
  PhysicsPresetId,
  SavedCreation,
  SwarmTelemetry,
  VisualEffectsConfig,
} from '../types/swarm';
import { PHYSICS_PRESETS } from '../engine/physics/PhysicsPresets';

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export interface SwarmStoreState {
  phase: AppPhase;
  mode: AppMode;
  renderStyle: RenderStyle;
  asciiCharset: AsciiCharsetId;
  particleCount: ParticleCountPreset;
  particleSize: number;
  resolutionScale: number;
  adaptivePerformance: boolean;
  physicsParams: PhysicsParams;
  activePhysicsPreset: PhysicsPresetId;
  gestureSensitivity: number;
  handednessPreference: 'right' | 'left';
  mirrorCamera: boolean;
  selectedCameraId: string;
  availableCameras: CameraDeviceInfo[];
  showCameraPreview: boolean;
  showDiagnostics: boolean;
  showSettings: boolean;
  showGuide: boolean;
  showSaveModal: boolean;
  cinematicMode: boolean;
  soundEnabled: boolean;
  effects: VisualEffectsConfig;
  constructTool: ConstructTool;
  telemetry: SwarmTelemetry;
  calibration: CalibrationState;
  savedCreations: SavedCreation[];

  // Actions
  setPhase: (phase: AppPhase) => void;
  setMode: (mode: AppMode) => void;
  setRenderStyle: (style: RenderStyle) => void;
  setAsciiCharset: (id: AsciiCharsetId) => void;
  setParticleCount: (count: ParticleCountPreset) => void;
  setParticleSize: (size: number) => void;
  setResolutionScale: (scale: number) => void;
  setAdaptivePerformance: (enabled: boolean) => void;
  setPhysicsParam: <K extends keyof PhysicsParams>(key: K, value: PhysicsParams[K]) => void;
  applyPhysicsPreset: (preset: PhysicsPresetId) => void;
  setGestureSensitivity: (val: number) => void;
  setHandednessPreference: (pref: 'right' | 'left') => void;
  setMirrorCamera: (mirror: boolean) => void;
  setSelectedCameraId: (id: string) => void;
  setAvailableCameras: (cams: CameraDeviceInfo[]) => void;
  setShowCameraPreview: (show: boolean) => void;
  setShowDiagnostics: (show: boolean) => void;
  setShowSettings: (show: boolean) => void;
  setShowGuide: (show: boolean) => void;
  setShowSaveModal: (show: boolean) => void;
  setCinematicMode: (enabled: boolean) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setEffect: <K extends keyof VisualEffectsConfig>(key: K, value: boolean) => void;
  setConstructTool: (tool: ConstructTool) => void;
  updateTelemetry: (partial: Partial<SwarmTelemetry>) => void;
  setCalibration: (partial: Partial<CalibrationState>) => void;
  setSavedCreations: (list: SavedCreation[]) => void;
}

export const useSwarmStore = create<SwarmStoreState>((set) => ({
  phase: 'boot',
  mode: 'sandbox',
  renderStyle: 'hybrid',
  asciiCharset: 'standard',
  particleCount: 10000,
  particleSize: 1.0,
  resolutionScale: 1.0,
  adaptivePerformance: true,
  physicsParams: { ...PHYSICS_PRESETS.organic_swarm.params },
  activePhysicsPreset: 'organic_swarm',
  gestureSensitivity: 1.0,
  handednessPreference: 'right',
  mirrorCamera: true,
  selectedCameraId: '',
  availableCameras: [],
  showCameraPreview: false,
  showDiagnostics: false,
  showSettings: false,
  showGuide: false,
  showSaveModal: false,
  cinematicMode: false,
  soundEnabled: false,
  effects: {
    filmGrain: true,
    dithering: true,
    trails: true,
    glitch: true,
    boundingBox: true,
    trackingLines: true,
  },
  constructTool: 'draw',
  telemetry: {
    fps: 0,
    activeUnits: 10000,
    trackingStatus: 'OFFLINE',
    leftHandActive: false,
    rightHandActive: false,
    activeGesture: 'NONE',
    confidence: 0,
    coords: { x: 0, y: 0, z: 0 },
    fieldStrength: 0,
    groupCount: 1,
    undoDepth: 0,
    redoDepth: 0,
    reconstructModelName: 'NONE',
    reconstructScale: 1.0,
    reconstructDeform: 0.0,
    reconstructAssembled: true,
    cameraError: null,
    adaptiveNote: null,
  },
  calibration: {
    status: 'idle',
    progress: 0,
    calibratedPalmSize: 0.14,
    samplesCount: 0,
    message: 'AWAITING OPERATOR INPUT...',
  },
  savedCreations: [],

  setPhase: (phase) => set({ phase }),
  setMode: (mode) => set({ mode }),
  setRenderStyle: (renderStyle) => set({ renderStyle }),
  setAsciiCharset: (asciiCharset) => set({ asciiCharset }),
  setParticleCount: (particleCount) => set({ particleCount }),
  setParticleSize: (particleSize) => set({ particleSize }),
  setResolutionScale: (resolutionScale) => set({ resolutionScale }),
  setAdaptivePerformance: (adaptivePerformance) => set({ adaptivePerformance }),
  setPhysicsParam: (key, value) =>
    set((state) => ({
      physicsParams: { ...state.physicsParams, [key]: value },
    })),
  applyPhysicsPreset: (preset) =>
    set({
      activePhysicsPreset: preset,
      physicsParams: { ...PHYSICS_PRESETS[preset].params },
    }),
  setGestureSensitivity: (gestureSensitivity) => set({ gestureSensitivity }),
  setHandednessPreference: (handednessPreference) => set({ handednessPreference }),
  setMirrorCamera: (mirrorCamera) => set({ mirrorCamera }),
  setSelectedCameraId: (selectedCameraId) => set({ selectedCameraId }),
  setAvailableCameras: (availableCameras) => set({ availableCameras }),
  setShowCameraPreview: (showCameraPreview) => set({ showCameraPreview }),
  setShowDiagnostics: (showDiagnostics) => set({ showDiagnostics }),
  setShowSettings: (showSettings) => set({ showSettings }),
  setShowGuide: (showGuide) => set({ showGuide }),
  setShowSaveModal: (showSaveModal) => set({ showSaveModal }),
  setCinematicMode: (cinematicMode) => set({ cinematicMode }),
  setSoundEnabled: (soundEnabled) => set({ soundEnabled }),
  setEffect: (key, value) =>
    set((state) => ({
      effects: { ...state.effects, [key]: value },
    })),
  setConstructTool: (constructTool) => set({ constructTool }),
  updateTelemetry: (partial) =>
    set((state) => ({
      telemetry: { ...state.telemetry, ...partial },
    })),
  setCalibration: (partial) =>
    set((state) => ({
      calibration: { ...state.calibration, ...partial },
    })),
  setSavedCreations: (savedCreations) => set({ savedCreations }),
}));
