import React from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import {
  ASCII_CHARSETS,
  PARTICLE_COUNT_PRESETS,
  type AsciiCharsetId,
  type RenderStyle,
} from '../../types/particle';
import type { VisualEffectsConfig } from '../../types/swarm';
import type { SwarmEngine } from '../../engine/swarm/SwarmEngine';

interface SettingsDrawerProps {
  engine: SwarmEngine | null;
}

const FX_LABELS: Array<{ key: keyof VisualEffectsConfig; label: string }> = [
  { key: 'filmGrain', label: 'FILM GRAIN' },
  { key: 'dithering', label: 'DITHERING' },
  { key: 'trails', label: 'MOTION TRAILS' },
  { key: 'glitch', label: 'GLITCH PULSE' },
  { key: 'boundingBox', label: 'BOUNDING BOX' },
  { key: 'trackingLines', label: 'TRACK LINES' },
];

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({ engine }) => {
  const showSettings = useSwarmStore((s) => s.showSettings);
  const setShowSettings = useSwarmStore((s) => s.setShowSettings);
  const particleCount = useSwarmStore((s) => s.particleCount);
  const setParticleCount = useSwarmStore((s) => s.setParticleCount);
  const renderStyle = useSwarmStore((s) => s.renderStyle);
  const setRenderStyle = useSwarmStore((s) => s.setRenderStyle);
  const asciiCharset = useSwarmStore((s) => s.asciiCharset);
  const setAsciiCharset = useSwarmStore((s) => s.setAsciiCharset);
  const particleSize = useSwarmStore((s) => s.particleSize);
  const setParticleSize = useSwarmStore((s) => s.setParticleSize);
  const resolutionScale = useSwarmStore((s) => s.resolutionScale);
  const setResolutionScale = useSwarmStore((s) => s.setResolutionScale);
  const adaptivePerformance = useSwarmStore((s) => s.adaptivePerformance);
  const setAdaptivePerformance = useSwarmStore((s) => s.setAdaptivePerformance);
  const gestureSensitivity = useSwarmStore((s) => s.gestureSensitivity);
  const setGestureSensitivity = useSwarmStore((s) => s.setGestureSensitivity);
  const handednessPreference = useSwarmStore((s) => s.handednessPreference);
  const setHandednessPreference = useSwarmStore((s) => s.setHandednessPreference);
  const mirrorCamera = useSwarmStore((s) => s.mirrorCamera);
  const setMirrorCamera = useSwarmStore((s) => s.setMirrorCamera);
  const availableCameras = useSwarmStore((s) => s.availableCameras);
  const selectedCameraId = useSwarmStore((s) => s.selectedCameraId);
  const effects = useSwarmStore((s) => s.effects);
  const setEffect = useSwarmStore((s) => s.setEffect);
  const soundEnabled = useSwarmStore((s) => s.soundEnabled);
  const setSoundEnabled = useSwarmStore((s) => s.setSoundEnabled);

  if (!showSettings) return null;

  return (
    <div
      className="swarm-panel"
      style={{
        position: 'fixed',
        top: '152px',
        right: '20px',
        zIndex: 30,
        width: '272px',
        maxHeight: 'calc(100vh - 245px)',
        overflowY: 'auto',
        padding: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ color: '#FFFFFF', fontSize: '10px', letterSpacing: '0.14em' }}>
          SYSTEM SETTINGS
        </span>
        <button
          type="button"
          className="swarm-btn"
          style={{ padding: '2px 6px', fontSize: '9px' }}
          onClick={() => setShowSettings(false)}
        >
          X
        </button>
      </div>

      <div className="swarm-divider" />

      {/* Particle Count */}
      <div>
        <div style={{ fontSize: '9px', color: '#808080', marginBottom: '4px' }}>
          PARTICLE COUNT
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '3px' }}>
          {PARTICLE_COUNT_PRESETS.map((count) => (
            <button
              key={count}
              type="button"
              className={`swarm-btn ${particleCount === count ? 'active' : ''}`}
              onClick={() => setParticleCount(count)}
              style={{ padding: '3px 2px', fontSize: '9px' }}
            >
              {count / 1000}K
            </button>
          ))}
        </div>
      </div>

      {/* Render Style */}
      <div>
        <div style={{ fontSize: '9px', color: '#808080', marginBottom: '4px' }}>
          RENDER STYLE
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '3px' }}>
          {(['hybrid', 'ascii', 'point_cloud'] as RenderStyle[]).map((style) => (
            <button
              key={style}
              type="button"
              className={`swarm-btn ${renderStyle === style ? 'active' : ''}`}
              onClick={() => setRenderStyle(style)}
              style={{ padding: '4px 3px', fontSize: '9px' }}
            >
              {style === 'point_cloud' ? 'POINTS' : style.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* ASCII Charset */}
      <div>
        <div style={{ fontSize: '9px', color: '#808080', marginBottom: '4px' }}>
          ASCII CHARSET
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px' }}>
          {(Object.keys(ASCII_CHARSETS) as AsciiCharsetId[]).map((id) => (
            <button
              key={id}
              type="button"
              className={`swarm-btn ${asciiCharset === id ? 'active' : ''}`}
              onClick={() => setAsciiCharset(id)}
              style={{ padding: '3px 4px', fontSize: '9px' }}
            >
              {ASCII_CHARSETS[id].label}
            </button>
          ))}
        </div>
      </div>

      {/* Sliders */}
      <label style={{ fontSize: '9px', color: '#808080' }}>
        <div className="tabular" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>PARTICLE SIZE</span>
          <span style={{ color: '#FFFFFF' }}>{particleSize.toFixed(2)}</span>
        </div>
        <input
          className="swarm-slider"
          type="range"
          min={0.5}
          max={2.2}
          step={0.05}
          value={particleSize}
          onChange={(e) => setParticleSize(parseFloat(e.target.value))}
        />
      </label>

      <label style={{ fontSize: '9px', color: '#808080' }}>
        <div className="tabular" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>RESOLUTION SCALE</span>
          <span style={{ color: '#FFFFFF' }}>{Math.round(resolutionScale * 100)}%</span>
        </div>
        <input
          className="swarm-slider"
          type="range"
          min={0.5}
          max={1.25}
          step={0.05}
          value={resolutionScale}
          onChange={(e) => setResolutionScale(parseFloat(e.target.value))}
        />
      </label>

      <label style={{ fontSize: '9px', color: '#808080' }}>
        <div className="tabular" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>GESTURE SENSITIVITY</span>
          <span style={{ color: '#FFFFFF' }}>{gestureSensitivity.toFixed(2)}</span>
        </div>
        <input
          className="swarm-slider"
          type="range"
          min={0.5}
          max={1.7}
          step={0.05}
          value={gestureSensitivity}
          onChange={(e) => setGestureSensitivity(parseFloat(e.target.value))}
        />
      </label>

      <div className="swarm-divider" />

      {/* Tracking Controls */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px' }}>
        <button
          type="button"
          className={`swarm-btn ${handednessPreference === 'right' ? 'active' : ''}`}
          onClick={() => setHandednessPreference('right')}
        >
          RIGHT HANDED
        </button>
        <button
          type="button"
          className={`swarm-btn ${handednessPreference === 'left' ? 'active' : ''}`}
          onClick={() => setHandednessPreference('left')}
        >
          LEFT HANDED
        </button>
        <button
          type="button"
          className={`swarm-btn ${mirrorCamera ? 'active' : ''}`}
          onClick={() => setMirrorCamera(!mirrorCamera)}
        >
          MIRROR: {mirrorCamera ? 'ON' : 'OFF'}
        </button>
        <button
          type="button"
          className={`swarm-btn ${adaptivePerformance ? 'active' : ''}`}
          onClick={() => setAdaptivePerformance(!adaptivePerformance)}
        >
          ADAPTIVE: {adaptivePerformance ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Camera Selection / Enable */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {availableCameras.length > 0 && (
          <select
            className="swarm-input"
            value={selectedCameraId}
            onChange={(e) => void engine?.switchCamera(e.target.value)}
            style={{ textTransform: 'uppercase' }}
          >
            {availableCameras.map((c) => (
              <option key={c.deviceId} value={c.deviceId} style={{ background: '#000' }}>
                {c.label}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="swarm-btn accent-active"
          onClick={() => void engine?.initializeSystemWithCamera(selectedCameraId || undefined)}
        >
          ENABLE / RECALIBRATE WEBCAM
        </button>
      </div>

      <div className="swarm-divider" />

      {/* Visual Effects */}
      <div>
        <div style={{ fontSize: '9px', color: '#808080', marginBottom: '4px' }}>
          VISUAL EFFECTS
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '3px' }}>
          {FX_LABELS.map((fx) => (
            <button
              key={fx.key}
              type="button"
              className={`swarm-btn ${effects[fx.key] ? 'active' : ''}`}
              onClick={() => setEffect(fx.key, !effects[fx.key])}
              style={{ padding: '3px 4px', fontSize: '8.5px' }}
            >
              {fx.label}
            </button>
          ))}
        </div>
      </div>

      {/* Optional Ambient Sound */}
      <button
        type="button"
        className={`swarm-btn ${soundEnabled ? 'accent-active' : ''}`}
        onClick={() => setSoundEnabled(!soundEnabled)}
      >
        AMBIENT SOUND: {soundEnabled ? 'ON' : 'OFF'}
      </button>
    </div>
  );
};
