import React, { useState } from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';
import type { SwarmEngine } from '../../engine/swarm/SwarmEngine';

interface SaveLoadModalProps {
  engine: SwarmEngine | null;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({ engine }) => {
  const showSaveModal = useSwarmStore((s) => s.showSaveModal);
  const setShowSaveModal = useSwarmStore((s) => s.setShowSaveModal);
  const savedCreations = useSwarmStore((s) => s.savedCreations);
  const [name, setName] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  if (!showSaveModal) return null;

  const handleSave = async () => {
    if (!engine) return;
    try {
      await engine.saveCurrentCreation(name);
      setName('');
      setStatus('SAVED TO LOCAL INDEXEDDB');
      window.setTimeout(() => setStatus(null), 2200);
    } catch {
      setStatus('SAVE FAILED');
    }
  };

  return (
    <div
      className="swarm-panel"
      style={{
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 45,
        width: '360px',
        maxWidth: '92vw',
        maxHeight: '80vh',
        overflowY: 'auto',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ color: '#FFFFFF', fontSize: '10px', letterSpacing: '0.14em' }}>
          ARCHIVE & EXPORT
        </span>
        <button
          type="button"
          className="swarm-btn"
          style={{ padding: '2px 6px', fontSize: '9px' }}
          onClick={() => setShowSaveModal(false)}
        >
          X
        </button>
      </div>

      <div className="swarm-divider" />

      {/* Save new */}
      <div style={{ display: 'flex', gap: '6px' }}>
        <input
          className="swarm-input"
          placeholder="CREATION NAME..."
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSave();
          }}
        />
        <button type="button" className="swarm-btn accent-active" onClick={() => void handleSave()}>
          SAVE
        </button>
      </div>

      {status && <div style={{ fontSize: '9px', color: '#FFFFFF' }}>{status}</div>}

      {/* Direct Exports */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
        <button
          type="button"
          className="swarm-btn"
          onClick={() => engine?.captureScreenshot()}
        >
          EXPORT PNG
        </button>
        <button
          type="button"
          className="swarm-btn"
          onClick={() => engine?.exportPositionsJSON()}
        >
          EXPORT JSON
        </button>
      </div>

      <div className="swarm-divider" />

      <div style={{ fontSize: '9px', color: '#808080' }}>
        SAVED CREATIONS ({savedCreations.length})
      </div>

      {savedCreations.length === 0 ? (
        <div style={{ fontSize: '9px', color: '#404040', padding: '10px 0' }}>
          NO SAVED STRUCTURES YET
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {savedCreations.map((item) => (
            <div
              key={item.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 8px',
                border: '1px solid #252525',
                gap: '8px',
              }}
            >
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '10px',
                    color: '#FFFFFF',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {item.name}
                </div>
                <div style={{ fontSize: '8.5px', color: '#808080' }}>
                  {item.mode.toUpperCase()} / {item.particleCount.toLocaleString()} PTS
                </div>
              </div>
              <div style={{ display: 'flex', gap: '4px' }}>
                <button
                  type="button"
                  className="swarm-btn"
                  style={{ padding: '2px 6px', fontSize: '9px' }}
                  onClick={() => engine?.loadCreation(item)}
                >
                  LOAD
                </button>
                <button
                  type="button"
                  className="swarm-btn"
                  style={{ padding: '2px 6px', fontSize: '9px' }}
                  onClick={() => void engine?.deleteCreation(item.id)}
                >
                  DEL
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
