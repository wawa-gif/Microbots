attribute float aEnergy;
attribute float aBrightness;
attribute float aGlyphIndex;
attribute float aRenderKind;
attribute float aState;
attribute float aSeed;

uniform float uBaseSize;
uniform float uPixelRatio;
uniform float uTime;
uniform float uGlitchStrength;
uniform float uRenderMode; // 0 = point_cloud, 1 = ascii, 2 = hybrid
uniform float uGlyphCount;

varying float vEnergy;
varying float vBrightness;
varying float vGlyphIndex;
varying float vRenderKind;
varying float vState;
varying float vDepthAlpha;
varying float vSeed;

void main() {
  vec3 pos = position;

  // Occasional subtle horizontal monochrome glitch displacement
  if (uGlitchStrength > 0.001) {
    float band = floor(pos.y * 5.0 + uTime * 3.0);
    float bandNoise = fract(sin(band * 12.9898 + floor(uTime * 18.0) * 78.233) * 43758.5453);
    if (bandNoise > 0.92) {
      pos.x += (bandNoise - 0.96) * 2.4 * uGlitchStrength;
    }
  }

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  float dist = max(0.8, -mvPosition.z);

  // Depth-based falloff (closer microbots are sharper and brighter)
  float depthFade = clamp(1.42 - dist * 0.088, 0.2, 1.0);
  vDepthAlpha = depthFade;

  vEnergy = aEnergy;
  float shimmer = 0.93 + 0.07 * sin(uTime * 2.4 + aSeed * 31.4159);
  vBrightness = aBrightness * shimmer * (0.45 + 0.55 * depthFade);
  vGlyphIndex = clamp(floor(aGlyphIndex), 0.0, max(0.0, uGlyphCount - 1.0));
  vRenderKind = aRenderKind;
  vState = aState;
  vSeed = aSeed;

  // Dynamic size boost for active/high-energy/ASCII particles
  float activeBoost = 1.0 + aEnergy * 0.42;
  float glyphScale = 1.0;
  if (uRenderMode > 0.5 && uRenderMode < 1.5) {
    glyphScale = 2.15;
  } else if (uRenderMode >= 1.5) {
    // Hybrid: crisp fine ASCII glyphs mixed with micro-dots for sculptural density
    glyphScale = (aRenderKind >= 0.5) ? 1.85 : 0.9;
  }

  float rawSize = uBaseSize * activeBoost * glyphScale * uPixelRatio * (18.0 / dist);
  gl_PointSize = clamp(rawSize, 1.25 * uPixelRatio, 26.0 * uPixelRatio);
}
