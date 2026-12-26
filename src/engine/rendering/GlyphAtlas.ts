import * as THREE from 'three';

export interface GlyphAtlasResult {
  texture: THREE.CanvasTexture;
  glyphCount: number;
  dispose: () => void;
}

/**
 * Renders a crisp high-resolution horizontal ASCII glyph atlas into a CanvasTexture.
 * Zero HTML DOM elements per particle — every glyph is sampled in a single GPU draw call.
 */
export function createGlyphAtlas(chars: string, cellSize = 64): GlyphAtlasResult {
  const safeChars = chars.length > 0 ? chars : '.:;+*xo#@01';
  const glyphCount = safeChars.length;
  const width = glyphCount * cellSize;
  const height = cellSize;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${Math.floor(cellSize * 0.78)}px "IBM Plex Mono", "JetBrains Mono", monospace`;

    for (let i = 0; i < glyphCount; i++) {
      const ch = safeChars[i];
      const cx = i * cellSize + cellSize * 0.5;
      const cy = height * 0.53;
      ctx.fillText(ch, cx, cy);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return {
    texture,
    glyphCount,
    dispose: () => {
      texture.dispose();
    },
  };
}
