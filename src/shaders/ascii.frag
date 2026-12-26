precision highp float;

uniform sampler2D uGlyphAtlas;
uniform float uGlyphCount;
uniform float uRenderMode; // 1 = ascii, 2 = hybrid
uniform float uDitherEnabled;
uniform float uAccentEnabled;

varying float vEnergy;
varying float vBrightness;
varying float vGlyphIndex;
varying float vRenderKind;
varying float vState;
varying float vDepthAlpha;
varying float vSeed;

float ditherThreshold(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  float alpha = 0.0;
  float lum = mix(0.26, 1.0, clamp(vBrightness * 0.92 + vEnergy * 0.25, 0.0, 1.0));

  bool drawAsDot = (uRenderMode >= 1.5 && vRenderKind < 0.5);

  if (drawAsDot) {
    // Crisp point-cloud micro-dot for hybrid depth balance
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p);
    if (r > 0.5) discard;
    alpha = smoothstep(0.5, 0.12, r) * vDepthAlpha * (0.38 + vBrightness * 0.62);
  } else {
    // Sample single glyph cell from horizontal atlas
    float gCount = max(1.0, uGlyphCount);
    float u = (vGlyphIndex + gl_PointCoord.x) / gCount;
    float v = 1.0 - gl_PointCoord.y;
    vec4 tex = texture2D(uGlyphAtlas, vec2(u, v));
    alpha = tex.a * vDepthAlpha * (0.48 + vBrightness * 0.62);
    if (alpha < 0.06) discard;
  }

  if (uDitherEnabled > 0.5 && alpha < 0.36) {
    if (alpha * 1.35 < ditherThreshold(gl_FragCoord.xy)) discard;
  }

  vec3 color = vec3(lum);

  // Restraint: occasional #355CFF accent only for actively grabbed microbots
  bool isGrabbed = (vState > 2.5 && vState < 3.5);
  if (uAccentEnabled > 0.5 && isGrabbed && vSeed > 0.72) {
    color = mix(color, vec3(0.208, 0.361, 1.0), 0.82);
  }

  gl_FragColor = vec4(color, alpha);
}
