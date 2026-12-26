import React from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import type { SwarmEngine } from '../../engine/swarm/SwarmEngine';

interface UtilityControlsProps {
  engine: SwarmEngine | null;
}

export const UtilityControls: React.FC<UtilityControlsProps> = ({ engine }) => {
  const showSettings = useSwarmStore((s) => s.showSettings);
  const showGuide = useSwarmStore((s) => s.showGuide);
  const showCameraPreview = useSwarmStore((s) => s.showCameraPreview);
  const showDiagnostics = useSwarmStore((s) => s.showDiagnostics);
  const showSaveModal = useSwarmStore((s) => s.showSaveModal);
  const setShowSettings = useSwarmStore((s) => s.setShowSettings);
  const setShowGuide = useSwarmStore((s) => s.setShowGuide);
  const setShowCameraPreview = useSwarmStore((s) => s.setShowCameraPreview);
  const setShowDiagnostics = useSwarmStore((s) => s.setShowDiagnostics);
  const setShowSaveModal = useSwarmStore((s) => s.setShowSaveModal);
  const setCinematicMode = useSwarmStore((s) => s.setCinematicMode);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.();
    } else {
      void document.exitFullscreen?.();
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '18px',
        right: '20px',
        zIndex: 20,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: '4px',
      }}
    >
      <div style={{ display: 'flex', gap: '4px' }}>
        <button
          type="button"
          className={`swarm-btn ${showDiagnostics ? 'accent-active' : ''}`}
          onClick={() => setShowDiagnostics(!showDiagnostics)}
          title="Toggle tracking diagnostics overlay"
        >
          DIAG
        </button>
        <button
          type="button"
          className={`swarm-btn ${showCameraPreview ? 'accent-active' : ''}`}
          onClick={() => setShowCameraPreview(!showCameraPreview)}
          title="Toggle optional camera preview"
        >
          CAM
        </button>
        <button
          type="button"
          className={`swarm-btn ${showGuide ? 'active' : ''}`}
          onClick={() => {
            setShowGuide(!showGuide);
            setShowSettings(false);
            setShowSaveModal(false);
          }}
          title="Gesture & keyboard guide"
        >
          GUIDE
        </button>
        <button
          type="button"
          className={`swarm-btn ${showSettings ? 'active' : ''}`}
          onClick={() => {
            setShowSettings(!showSettings);
            setShowGuide(false);
            setShowSaveModal(false);
          }}
          title="System settings"
        >
          SETTINGS
        </button>
      </div>

      <div style={{ display: 'flex', gap: '4px' }}>
        <button
          type="button"
          className={`swarm-btn ${showSaveModal ? 'active' : ''}`}
          onClick={() => {
            setShowSaveModal(!showSaveModal);
            setShowSettings(false);
            setShowGuide(false);
          }}
          title="Save / Load / Export"
        >
          SAVE
        </button>
        <button
          type="button"
          className="swarm-btn"
          onClick={() => engine?.resetSwarm()}
          title="Reset swarm (R)"
        >
          RESET
        </button>
        <button
          type="button"
          className="swarm-btn"
          onClick={toggleFullscreen}
          title="Toggle fullscreen"
        >
          FULL
        </button>
        <button
          type="button"
          className="swarm-btn"
          onClick={() => setCinematicMode(true)}
          title="Hide HUD (H)"
        >
          HIDE
        </button>
      </div>
    </div>
  );
};
