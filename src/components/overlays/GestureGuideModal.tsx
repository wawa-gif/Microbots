import React from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';

const GESTURES = [
  { gesture: 'OPEN PALM', action: 'SUMMON / ATTRACT SWARM' },
  { gesture: 'CLOSED FIST', action: 'COMPRESS INTO DENSE CORE' },
  { gesture: 'PINCH (THUMB + INDEX)', action: 'GRAB & DRAG MATTER' },
  { gesture: 'INDEX FINGER', action: 'CONSTRUCT / DRAW TRAJECTORY' },
  { gesture: 'TWO HANDS', action: 'STRETCH, COMPRESS & ROTATE' },
  { gesture: 'TWO FINGERS', action: 'SPLIT INTO TWO GROUPS' },
  { gesture: 'FAST SWIPE', action: 'DISPERSE DIRECTIONALLY' },
  { gesture: 'WRIST ROTATE', action: 'SPIN HELD STRUCTURE' },
  { gesture: 'RAPID FIST RELEASE', action: 'RADIAL BURST EXPLOSION' },
];

const FALLBACK = [
  { key: 'LEFT DRAG', action: 'PINCH / DRAW (IN CONSTRUCT)' },
  { key: 'HOLD A', action: 'OPEN PALM (ATTRACT)' },
  { key: 'HOLD C / RELEASE', action: 'COMPRESS / BURST' },
  { key: 'HOLD T + DRAG', action: 'TWO-HAND STRETCH / ROTATE' },
  { key: 'Q / E', action: 'WRIST ROTATE' },
  { key: 'S / D', action: 'SPLIT / SWIPE DISPERSE' },
  { key: 'RIGHT DRAG', action: 'ORBIT CAMERA' },
  { key: 'SCROLL / SHIFT+SCROLL', action: 'CURSOR DEPTH / ZOOM' },
  { key: '1–5 / H / R', action: 'MODE / CINEMATIC / RESET' },
  { key: 'CTRL+Z / CTRL+Y', action: 'UNDO / REDO (CONSTRUCT)' },
];

export const GestureGuideModal: React.FC = () => {
  const showGuide = useSwarmStore((s) => s.showGuide);
  const setShowGuide = useSwarmStore((s) => s.setShowGuide);

  if (!showGuide) return null;

  return (
    <div
      className="swarm-panel"
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 45,
        width: '440px',
        maxWidth: '94vw',
        maxHeight: '84vh',
        overflowY: 'auto',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ color: '#FFFFFF', fontSize: '10px', letterSpacing: '0.14em' }}>
          CONTROL INTERFACE REFERENCE
        </span>
        <button
          type="button"
          className="swarm-btn"
          style={{ padding: '2px 6px', fontSize: '9px' }}
          onClick={() => setShowGuide(false)}
        >
          X
        </button>
      </div>

      <div className="swarm-divider" />
      <div style={{ fontSize: '9px', color: '#355CFF', letterSpacing: '0.12em' }}>
        HAND GESTURES (LOCAL MEDIAPIPE)
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {GESTURES.map((g) => (
          <div
            key={g.gesture}
            style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', gap: '12px' }}
          >
            <span style={{ color: '#FFFFFF' }}>{g.gesture}</span>
            <span style={{ color: '#808080', textAlign: 'right' }}>{g.action}</span>
          </div>
        ))}
      </div>

      <div className="swarm-divider" />
      <div style={{ fontSize: '9px', color: '#A0A0A0', letterSpacing: '0.12em' }}>
        MOUSE & KEYBOARD FALLBACK
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
        {FALLBACK.map((f) => (
          <div
            key={f.key}
            style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', gap: '12px' }}
          >
            <span style={{ color: '#FFFFFF' }}>{f.key}</span>
            <span style={{ color: '#808080', textAlign: 'right' }}>{f.action}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
