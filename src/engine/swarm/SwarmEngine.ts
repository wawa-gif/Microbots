import type {
  AppMode,
  BuiltInModelId,
  GeometricPrimitive,
  SavedCreation,
} from '../../types/swarm';
import type { GestureFrame, TrackingStatus } from '../../types/tracking';
import { useSwarmStore } from '../../stores/useSwarmStore';
import { ParticleBuffer } from '../particles/ParticleBuffer';
import { PhysicsEngine } from '../physics/PhysicsEngine';
import { SwarmRenderer } from '../rendering/SwarmRenderer';
import { HandTracker } from '../../tracking/handTracker';
import { GestureStateMachine } from '../../tracking/gestureStateMachine';
import { CalibrationController } from '../../tracking/calibration';
import { MouseFallbackController } from '../../tracking/mouseFallback';
import { SandboxMode } from '../../modes/sandbox/SandboxMode';
import { ConstructionMode } from '../../modes/construction/ConstructionMode';
import { MirrorMode } from '../../modes/mirror/MirrorMode';
import { ReconstructionMode } from '../../modes/reconstruction/ReconstructionMode';
import { PhysicsMode } from '../../modes/physics/PhysicsMode';
import type { SwarmModeController } from '../../modes/types';
import { StartupSequence } from './StartupSequence';
import { PerformanceMonitor } from '../../utilities/performanceMonitor';
import { SoundEngine } from '../../utilities/soundEngine';
import {
  deleteCreationFromDB,
  downloadDataUrl,
  downloadJSON,
  listCreationsFromDB,
  saveCreationToDB,
} from '../../utilities/storage';

const EMPTY_GESTURE: GestureFrame = {
  activeGesture: 'NONE',
  primaryHand: null,
  secondaryHand: null,
  leftHand: null,
  rightHand: null,
  confidence: 0,
  fieldStrength: 0,
  worldCursor: { x: 0, y: 0, z: 0 },
  swipeVector: { x: 0, y: 0, z: 0 },
  angularVelocity: 0,
  twoHandState: null,
  burstOrigin: null,
  isManualFallback: true,
  timestamp: 0,
};

/**
 * Central imperative orchestrator keeping the 60 FPS WebGL/physics/tracking loop
 * completely decoupled from React renders. Pushes throttled (~12 Hz) real telemetry to Zustand.
 */
export class SwarmEngine {
  readonly buffer: ParticleBuffer;
  readonly physics: PhysicsEngine;
  readonly renderer: SwarmRenderer;
  readonly handTracker: HandTracker;
  readonly gestureMachine: GestureStateMachine;
  readonly calibration: CalibrationController;
  readonly mouseFallback: MouseFallbackController;
  readonly perfMonitor: PerformanceMonitor;
  readonly soundEngine: SoundEngine;
  readonly startup: StartupSequence;

  private readonly modes: Record<AppMode, SwarmModeController>;
  private readonly constructMode: ConstructionMode;
  private readonly reconstructMode: ReconstructionMode;
  private activeMode: AppMode = 'sandbox';

  private rafId = 0;
  private lastFrameTime = 0;
  private elapsed = 0;
  private lastTelemetryTime = 0;
  private lastGroupCountTime = 0;
  private cachedGroupCount = 1;
  private lastAdaptiveParticleScale = 1.0;
  private disposed = false;
  private cameraInitializing = false;
  private trackingStatus: TrackingStatus = 'OFFLINE';
  private firstHandReacted = false;

  private readonly onResizeBound: () => void;
  private readonly unsubscribeStore: () => void;
  private lastParticleCount: number;
  private lastRenderStyle: string;
  private lastCharset: string;
  private lastResScale: number;
  private lastMirror: boolean;
  private lastSoundEnabled: boolean;

  constructor(container: HTMLElement) {
    const store = useSwarmStore.getState();

    this.buffer = new ParticleBuffer(store.particleCount);
    this.physics = new PhysicsEngine(this.buffer.capacity);
    this.renderer = new SwarmRenderer(container, this.buffer);
    // Start at a lighter 5,000-unit default on detected software WebGL renderers
    if (store.adaptivePerformance && this.renderer.isSoftwareRenderer() && store.particleCount > 5000) {
      this.buffer.setActiveCount(5000);
      store.setParticleCount(5000);
    }
    this.handTracker = new HandTracker();
    this.gestureMachine = new GestureStateMachine();
    this.calibration = new CalibrationController();
    this.perfMonitor = new PerformanceMonitor();
    this.soundEngine = new SoundEngine();
    this.startup = new StartupSequence();

    this.constructMode = new ConstructionMode();
    this.reconstructMode = new ReconstructionMode();
    this.modes = {
      sandbox: new SandboxMode(),
      construct: this.constructMode,
      mirror: new MirrorMode(),
      reconstruct: this.reconstructMode,
      physics: new PhysicsMode(),
    };

    this.mouseFallback = new MouseFallbackController(container, {
      onOrbitCamera: (dYaw, dPitch) => this.renderer.orbitCamera(dYaw, dPitch),
      onZoomCamera: (d) => this.renderer.zoomCamera(d),
      onModeShortcut: (mode) => this.setMode(mode),
      onToggleCinematic: () => {
        const s = useSwarmStore.getState();
        s.setCinematicMode(!s.cinematicMode);
      },
      onResetSwarm: () => this.resetSwarm(),
      onUndo: () => this.undo(),
      onRedo: () => this.redo(),
    });

    this.lastParticleCount = this.buffer.activeCount;
    this.lastRenderStyle = store.renderStyle;
    this.lastCharset = store.asciiCharset;
    this.lastResScale = store.resolutionScale;
    this.lastMirror = store.mirrorCamera;
    this.lastSoundEnabled = store.soundEnabled;

    this.renderer.setRenderStyle(store.renderStyle);
    this.renderer.setAsciiCharset(store.asciiCharset);
    this.renderer.setResolutionScale(store.resolutionScale);
    this.handTracker.setMirror(store.mirrorCamera);

    // Sync imperative engine settings reactively without causing React re-renders
    this.unsubscribeStore = useSwarmStore.subscribe((next) => {
      if (next.particleCount !== this.lastParticleCount) {
        this.lastParticleCount = next.particleCount;
        this.lastAdaptiveParticleScale = 1.0;
        this.buffer.setActiveCount(next.particleCount);
        if (this.activeMode === 'sandbox') {
          this.modes.sandbox.reset(this.buffer, this.physics);
        }
      }
      if (next.renderStyle !== this.lastRenderStyle) {
        this.lastRenderStyle = next.renderStyle;
        this.renderer.setRenderStyle(next.renderStyle);
      }
      if (next.asciiCharset !== this.lastCharset) {
        this.lastCharset = next.asciiCharset;
        this.renderer.setAsciiCharset(next.asciiCharset);
      }
      if (next.resolutionScale !== this.lastResScale) {
        this.lastResScale = next.resolutionScale;
        this.renderer.setResolutionScale(next.resolutionScale);
      }
      if (next.mirrorCamera !== this.lastMirror) {
        this.lastMirror = next.mirrorCamera;
        this.handTracker.setMirror(next.mirrorCamera);
      }
      if (next.soundEnabled !== this.lastSoundEnabled) {
        this.lastSoundEnabled = next.soundEnabled;
        this.soundEngine.setEnabled(next.soundEnabled);
      }
      this.mouseFallback.setModeContext(next.mode, next.constructTool);
    });

    // Begin cinematic startup assembly
    this.startup.reset(this.buffer);

    // Load saved creations asynchronously from IndexedDB
    void listCreationsFromDB().then((list) => {
      if (!this.disposed) {
        useSwarmStore.getState().setSavedCreations(list);
      }
    });

    this.onResizeBound = () => this.renderer.handleResize();
    window.addEventListener('resize', this.onResizeBound);

    this.lastFrameTime = performance.now();
    this.loop(this.lastFrameTime);
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    this.elapsed += dt;

    const store = useSwarmStore.getState();
    const fps = this.perfMonitor.recordFrame(rawDt > 0 ? rawDt : 0.016);
    const adaptive = this.perfMonitor.getAdaptiveSuggestion(store.adaptivePerformance);

    // Apply adaptive resolution scaling & dynamic hand-tracking throttle
    this.renderer.setAdaptiveResolutionScale(adaptive.resolutionCap);
    this.handTracker.setDetectInterval(fps > 0 && fps < 45 ? 50 : 33);

    // Smoothly cap active units when adaptive performance enters level 2 (min 3,000)
    if (store.adaptivePerformance && adaptive.particleScale !== this.lastAdaptiveParticleScale) {
      this.lastAdaptiveParticleScale = adaptive.particleScale;
      const targetUnits = Math.max(3000, Math.round(store.particleCount * adaptive.particleScale));
      if (this.buffer.activeCount !== targetUnits) {
        this.buffer.setActiveCount(targetUnits);
      }
    } else if (!store.adaptivePerformance && this.lastAdaptiveParticleScale !== 1.0) {
      this.lastAdaptiveParticleScale = 1.0;
      if (this.buffer.activeCount !== store.particleCount) {
        this.buffer.setActiveCount(store.particleCount);
      }
    }

    // 1. Hand Tracking (throttled ~33 Hz inside HandTracker) + Mouse Fallback
    let gesture: GestureFrame = EMPTY_GESTURE;
    const phase = store.phase;

    if (phase === 'boot') {
      // Pure cinematic assembly
      const startupStrength = this.startup.update(this.buffer, dt, this.elapsed);
      this.renderer.setAutoRotate(0.14);
      this.physics.step(this.buffer, store.physicsParams, EMPTY_GESTURE, dt, {
        targetStiffness: 3.4,
        flockingWeight: 0.45,
        glyphCount: this.renderer.getGlyphCount(),
        startupStrength,
      });
    } else {
      const liveHands = this.handTracker.isReady() ? this.handTracker.detect(now) : [];
      const hasLiveHand = liveHands.length > 0;

      if (phase === 'calibrating') {
        const calState = this.calibration.update(liveHands, now);
        store.setCalibration(calState);

        // React visually when user's hand is detected for the first time
        if (hasLiveHand && !this.firstHandReacted) {
          this.firstHandReacted = true;
          this.renderer.triggerGlitch(0.45);
          this.soundEngine.update(4.0, true);
        }

        if (calState.status === 'complete') {
          this.handTracker.setCalibratedPalmSize(calState.calibratedPalmSize);
          this.trackingStatus = 'ONLINE';
          store.setPhase('active');
          this.modes[this.activeMode].onEnter(this.buffer, this.physics);
        }
      }

      if (hasLiveHand) {
        this.trackingStatus = phase === 'calibrating' ? 'CALIBRATING' : 'ONLINE';
        gesture = this.gestureMachine.update(
          liveHands,
          store.gestureSensitivity,
          store.handednessPreference,
          now,
        );
      } else {
        if (this.handTracker.isReady() && phase === 'active') {
          this.trackingStatus = 'ONLINE';
        } else if (phase === 'active') {
          this.trackingStatus = 'MANUAL';
        }
        gesture = this.mouseFallback.sampleFrame(dt, now);
      }

      // Orbit speed is gentle at idle, calmer during precision Construct/Mirror
      const autoRot =
        this.activeMode === 'construct' || this.activeMode === 'mirror'
          ? 0.0
          : gesture.activeGesture === 'NONE'
            ? 0.075
            : 0.015;
      this.renderer.setAutoRotate(autoRot);

      // Update active mode & run physics integration
      const modeOpts = this.modes[this.activeMode].update({
        buffer: this.buffer,
        physics: this.physics,
        gesture,
        dt,
        time: this.elapsed,
      });

      this.physics.step(this.buffer, store.physicsParams, gesture, dt, {
        ...modeOpts,
        glyphCount: this.renderer.getGlyphCount(),
      });

      if (this.physics.lastBurstTriggered) {
        this.renderer.triggerGlitch(0.65);
      }
      this.soundEngine.update(
        this.physics.lastKineticEnergy,
        this.physics.lastBurstTriggered,
      );
    }

    // 2. Render frame
    this.renderer.render(
      this.buffer,
      gesture,
      store.effects,
      store.particleSize,
      store.showDiagnostics,
      store.physicsParams.interactionRadius,
      this.elapsed,
      dt,
      adaptive.trailCap,
    );

    // 3. Throttled real telemetry push (~12 Hz); groupCount scanned every ~400ms
    if (now - this.lastTelemetryTime >= 85) {
      this.lastTelemetryTime = now;
      if (now - this.lastGroupCountTime >= 400) {
        this.lastGroupCountTime = now;
        this.cachedGroupCount = this.buffer.countGroups();
      }
      store.updateTelemetry({
        fps,
        activeUnits: this.buffer.activeCount,
        trackingStatus: this.trackingStatus,
        leftHandActive: Boolean(gesture.leftHand && !gesture.leftHand.isSimulated),
        rightHandActive: Boolean(gesture.rightHand && !gesture.rightHand.isSimulated),
        activeGesture: gesture.activeGesture,
        confidence: Math.round(gesture.confidence * 100),
        coords: {
          x: gesture.worldCursor.x,
          y: gesture.worldCursor.y,
          z: gesture.worldCursor.z,
        },
        fieldStrength: gesture.fieldStrength,
        groupCount: this.cachedGroupCount,
        undoDepth: this.constructMode.getUndoDepth(),
        redoDepth: this.constructMode.getRedoDepth(),
        reconstructModelName: this.reconstructMode.getModelName(),
        reconstructScale: this.reconstructMode.getScale(),
        reconstructDeform: this.reconstructMode.getDeform(),
        reconstructAssembled: this.reconstructMode.isAssembled(),
        adaptiveNote: adaptive.note,
      });
    }
  };

  async initializeSystemWithCamera(deviceId?: string): Promise<void> {
    if (this.cameraInitializing) return;
    this.cameraInitializing = true;
    const store = useSwarmStore.getState();

    this.trackingStatus = 'INITIALIZING';
    store.setPhase('calibrating');
    store.updateTelemetry({ cameraError: null, trackingStatus: 'INITIALIZING' });
    this.calibration.start();
    store.setCalibration(this.calibration.getState());

    try {
      const cams = await this.handTracker.initialize(deviceId || store.selectedCameraId || undefined);
      if (this.disposed) return;
      store.setAvailableCameras(cams);
      if (!store.selectedCameraId && cams.length > 0) {
        store.setSelectedCameraId(cams[0].deviceId);
      }
      this.trackingStatus = 'CALIBRATING';
      store.updateTelemetry({ trackingStatus: 'CALIBRATING', cameraError: null });
    } catch (err) {
      if (this.disposed) return;
      const msg = err instanceof Error ? err.message : 'WEBCAM ACCESS UNAVAILABLE';
      store.updateTelemetry({ cameraError: msg, trackingStatus: 'MANUAL' });
      this.enterManualMode();
    } finally {
      this.cameraInitializing = false;
    }
  }

  enterManualMode(): void {
    const store = useSwarmStore.getState();
    this.calibration.markFallback();
    this.trackingStatus = 'MANUAL';
    store.setCalibration(this.calibration.getState());
    store.updateTelemetry({ trackingStatus: 'MANUAL' });
    store.setPhase('active');
    this.modes[this.activeMode].onEnter(this.buffer, this.physics);
  }

  skipCalibration(): void {
    const store = useSwarmStore.getState();
    this.calibration.markComplete();
    store.setCalibration(this.calibration.getState());
    this.trackingStatus = this.handTracker.isReady() ? 'ONLINE' : 'MANUAL';
    store.setPhase('active');
    this.modes[this.activeMode].onEnter(this.buffer, this.physics);
  }

  async switchCamera(deviceId: string): Promise<void> {
    const store = useSwarmStore.getState();
    store.setSelectedCameraId(deviceId);
    if (this.handTracker.isReady() || store.phase === 'active') {
      await this.initializeSystemWithCamera(deviceId);
    }
  }

  setMode(mode: AppMode): void {
    if (mode === this.activeMode) return;
    this.modes[this.activeMode].onExit();
    this.activeMode = mode;
    useSwarmStore.getState().setMode(mode);
    if (useSwarmStore.getState().phase === 'active') {
      this.modes[mode].onEnter(this.buffer, this.physics);
    }
    this.renderer.triggerGlitch(0.28);
  }

  resetSwarm(): void {
    this.renderer.resetCamera();
    this.gestureMachine.reset();
    this.modes[this.activeMode].reset(this.buffer, this.physics);
    this.renderer.triggerGlitch(0.4);
  }

  spawnPrimitive(shape: GeometricPrimitive): void {
    if (this.activeMode !== 'construct') {
      this.setMode('construct');
    }
    this.constructMode.spawnPrimitive(shape, this.buffer, this.physics);
  }

  connectStructures(): void {
    this.constructMode.connectLastStructures(this.buffer, this.physics);
  }

  undo(): void {
    if (this.activeMode === 'construct') {
      this.constructMode.undo(this.buffer, this.physics);
    }
  }

  redo(): void {
    if (this.activeMode === 'construct') {
      this.constructMode.redo(this.buffer, this.physics);
    }
  }

  loadBuiltInModel(id: BuiltInModelId): void {
    if (this.activeMode !== 'reconstruct') {
      this.setMode('reconstruct');
    }
    this.reconstructMode.loadBuiltIn(id, this.buffer);
  }

  async loadModelFile(file: File): Promise<string> {
    if (this.activeMode !== 'reconstruct') {
      this.setMode('reconstruct');
    }
    const model = await this.reconstructMode.loadFile(file, this.buffer);
    return model.name;
  }

  setReconstructScale(scale: number): void {
    this.reconstructMode.setScale(scale);
  }

  setReconstructDeform(deform: number): void {
    this.reconstructMode.setDeform(deform);
  }

  disassembleModel(): void {
    this.reconstructMode.disassemble(this.buffer);
    this.renderer.triggerGlitch(0.55);
  }

  reconstructModel(): void {
    this.reconstructMode.reconstruct(this.buffer);
  }

  captureScreenshot(): void {
    const dataUrl = this.renderer.capturePNG();
    downloadDataUrl(dataUrl, `swarm-${Date.now()}.png`);
  }

  exportPositionsJSON(): void {
    const snap = this.buffer.snapshot(25000);
    downloadJSON(
      {
        application: 'SWARM',
        exportedAt: new Date().toISOString(),
        mode: this.activeMode,
        particleCount: snap.count,
        positions: snap.positions,
        groupIds: snap.groupIds,
      },
      `swarm-positions-${Date.now()}.json`,
    );
  }

  async saveCurrentCreation(name: string): Promise<void> {
    const snap = this.buffer.snapshot(15000);
    const creation: SavedCreation = {
      id: `swarm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: (name.trim() || `CREATION ${new Date().toLocaleTimeString()}`).toUpperCase(),
      createdAt: Date.now(),
      mode: this.activeMode,
      particleCount: snap.count,
      positions: snap.positions,
      groupIds: snap.groupIds,
    };
    await saveCreationToDB(creation);
    const list = await listCreationsFromDB();
    useSwarmStore.getState().setSavedCreations(list);
  }

  loadCreation(creation: SavedCreation): void {
    this.buffer.loadSnapshot(creation.positions, creation.groupIds);
    useSwarmStore.getState().setShowSaveModal(false);
    this.renderer.triggerGlitch(0.35);
  }

  async deleteCreation(id: string): Promise<void> {
    await deleteCreationFromDB(id);
    const list = await listCreationsFromDB();
    useSwarmStore.getState().setSavedCreations(list);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.onResizeBound);
    this.unsubscribeStore();
    this.mouseFallback.dispose();
    this.handTracker.dispose();
    this.soundEngine.dispose();
    this.renderer.dispose();
  }
}
