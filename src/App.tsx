import React, { useEffect, useRef } from 'react';
import { useSwarmEngine } from './hooks/useSwarmEngine';
import { useSwarmStore } from './stores/useSwarmStore';
import { StartupOverlay } from './components/calibration/StartupOverlay';
import { SystemStatus } from './components/interface/SystemStatus';
import { HandTrackingStatus } from './components/interface/HandTrackingStatus';
import { SpatialInfo } from './components/interface/SpatialInfo';
import { ModeNav } from './components/interface/ModeNav';
import { UtilityControls } from './components/interface/UtilityControls';
import { ModeControlsBar } from './components/controls/ModeControlsBar';
import { SettingsDrawer } from './components/controls/SettingsDrawer';
import { SaveLoadModal } from './components/controls/SaveLoadModal';
import { AtmosphereOverlay } from './components/overlays/AtmosphereOverlay';
import { CameraPreview } from './components/overlays/CameraPreview';
import { GestureGuideModal } from './components/overlays/GestureGuideModal';

export const App: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engine = useSwarmEngine(containerRef);
  const phase = useSwarmStore((s) => s.phase);
  const cinematicMode = useSwarmStore((s) => s.cinematicMode);
  const setCinematicMode = useSwarmStore((s) => s.setCinematicMode);

  // ESC exits cinematic mode cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && cinematicMode) {
        setCinematicMode(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cinematicMode, setCinematicMode]);

  const showHud = phase === 'active' && !cinematicMode;

  return (
    <div style={{ position: 'relative', width: '100vw', height: '100vh', background: '#000000' }}>
      {/* Fullscreen WebGL Three.js Canvas */}
      <div
        ref={containerRef}
        style={{
          position: 'fixed',
          inset: 0,
          width: '100%',
          height: '100%',
          zIndex: 1,
          cursor: phase === 'active' ? 'crosshair' : 'default',
        }}
      />

      {/* Subtle Monochrome Film Grain */}
      <AtmosphereOverlay />

      {/* Cinematic Startup & Calibration Overlay */}
      <StartupOverlay engine={engine} />

      {/* Active Minimalist Terminal HUD */}
      {showHud && (
        <>
          <SystemStatus />
          <HandTrackingStatus />
          <SpatialInfo />
          <ModeNav engine={engine} />
          <UtilityControls engine={engine} />
          <ModeControlsBar engine={engine} />
          <SettingsDrawer engine={engine} />
          <SaveLoadModal engine={engine} />
          <GestureGuideModal />
          <CameraPreview engine={engine} />
        </>
      )}

      {/* Subtle exit hint when HUD is hidden in Cinematic Mode */}
      {phase === 'active' && cinematicMode && (
        <button
          type="button"
          onClick={() => setCinematicMode(false)}
          style={{
            position: 'fixed',
            bottom: '16px',
            right: '20px',
            zIndex: 30,
            fontSize: '9px',
            letterSpacing: '0.14em',
            color: 'rgba(160, 160, 160, 0.35)',
          }}
        >
          [ H / ESC ] SHOW HUD
        </button>
      )}
    </div>
  );
};

export default App;
