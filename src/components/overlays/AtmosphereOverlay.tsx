import React, { useMemo } from 'react';
import { useSwarmStore } from '../../stores/useSwarmStore';

/**
 * Generates a single 128x128 monochrome noise tile once so film grain runs
 * purely on the GPU compositor with zero per-frame JS/putImageData/blend-mode stalls.
 */
function createNoiseTileDataUrl(): string {
  if (typeof document === 'undefined') return '';
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const img = ctx.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const v = (Math.random() * 255) | 0;
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
    d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

export const AtmosphereOverlay: React.FC = () => {
  const filmGrain = useSwarmStore((s) => s.effects.filmGrain);
  const noiseUrl = useMemo(() => (filmGrain ? createNoiseTileDataUrl() : ''), [filmGrain]);

  if (!filmGrain || !noiseUrl) return null;

  return (
    <div
      className="swarm-grain-overlay"
      style={{
        backgroundImage: `url(${noiseUrl})`,
      }}
    />
  );
};
