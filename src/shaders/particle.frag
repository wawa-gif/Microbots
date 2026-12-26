precision highp float;

uniform float uDitherEnabled;
uniform float uAccentEnabled;

varying float vEnergy;
varying float vBrightness;
varying float vState;
varying float vDepthAlpha;
varying float vSeed;

// Branchless interleaved gradient noise dither for computational aesthetics
float ditherThreshold(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float r = length(uv);
  if (r > 0.5) discard;

  float core = smoothstep(0.5, 0.14, r);
  float alpha = core * vDepthAlpha * (0.35 + vBrightness * 0.65);

  if (uDitherEnabled > 0.5 && alpha < 0.48) {
    if (alpha * 1.15 < ditherThreshold(gl_FragCoord.xy)) discard;
  }

  // Strictly monochrome ramp: #404040 -> #A0A0A0 -> #FFFFFF
  float lum = mix(0.25, 1.0, clamp(vBrightness * 0.92 + vEnergy * 0.25, 0.0, 1.0));
  vec3 color = vec3(lum);

  // Subtle #355CFF accent ONLY for actively grabbed particles when enabled
  bool isGrabbed = (vState > 2.5 && vState < 3.5);
  if (uAccentEnabled > 0.5 && isGrabbed && vSeed > 0.72) {
    color = mix(color, vec3(0.208, 0.361, 1.0), 0.78);
  }

  gl_FragColor = vec4(color, alpha);
}
