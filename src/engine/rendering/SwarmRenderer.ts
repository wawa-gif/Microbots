import * as THREE from 'three';
import vertexShader from '../../shaders/particle.vert?raw';
import pointFragmentShader from '../../shaders/particle.frag?raw';
import asciiFragmentShader from '../../shaders/ascii.frag?raw';
import { ASCII_CHARSETS, type AsciiCharsetId, type RenderStyle } from '../../types/particle';
import type { VisualEffectsConfig } from '../../types/swarm';
import type { GestureFrame } from '../../types/tracking';
import { ParticleBuffer } from '../particles/ParticleBuffer';
import { createGlyphAtlas, type GlyphAtlasResult } from './GlyphAtlas';
import { TrailRenderer } from './TrailRenderer';
import { SpatialOverlays } from './SpatialOverlays';

export class SwarmRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;

  private readonly points: THREE.Points;
  private readonly geometry: THREE.BufferGeometry;
  private readonly pointMaterial: THREE.ShaderMaterial;
  private readonly asciiMaterial: THREE.ShaderMaterial;
  private glyphAtlas: GlyphAtlasResult;
  private readonly trailRenderer: TrailRenderer;
  private readonly overlays: SpatialOverlays;

  private readonly posAttr: THREE.BufferAttribute;
  private readonly energyAttr: THREE.BufferAttribute;
  private readonly brightAttr: THREE.BufferAttribute;
  private readonly glyphAttr: THREE.BufferAttribute;
  private readonly kindAttr: THREE.BufferAttribute;
  private readonly stateAttr: THREE.BufferAttribute;
  private readonly seedAttr: THREE.BufferAttribute;

  // Inertial camera orbit state
  private orbitYaw = 0.0;
  private orbitPitch = 0.12;
  private targetYaw = 0.0;
  private targetPitch = 0.12;
  private cameraRadius = 7.4;
  private targetRadius = 7.4;
  private autoRotateSpeed = 0.06;

  private currentCharset: AsciiCharsetId = 'standard';
  private renderStyle: RenderStyle = 'hybrid';
  private resolutionScale = 1.0;
  private adaptiveResolutionScale = 1.0;
  private frameCounter = 0;
  private glitchImpulse = 0;
  private container: HTMLElement;

  constructor(container: HTMLElement, buffer: ParticleBuffer) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x000000);

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(48, aspect, 0.1, 100);
    this.camera.position.set(0, 0.6, this.cameraRadius);
    this.camera.lookAt(0, 0, 0);

    // Geometry bound directly to SoA TypedArrays
    this.geometry = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(buffer.positions, 3);
    this.energyAttr = new THREE.BufferAttribute(buffer.energy, 1);
    this.brightAttr = new THREE.BufferAttribute(buffer.brightness, 1);
    this.glyphAttr = new THREE.BufferAttribute(buffer.glyphIndex, 1);
    this.kindAttr = new THREE.BufferAttribute(buffer.renderKind, 1);
    this.stateAttr = new THREE.BufferAttribute(buffer.stateFloat, 1);
    this.seedAttr = new THREE.BufferAttribute(buffer.seed, 1);

    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.energyAttr.setUsage(THREE.DynamicDrawUsage);
    this.brightAttr.setUsage(THREE.DynamicDrawUsage);
    this.glyphAttr.setUsage(THREE.DynamicDrawUsage);
    this.stateAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry.setAttribute('position', this.posAttr);
    this.geometry.setAttribute('aEnergy', this.energyAttr);
    this.geometry.setAttribute('aBrightness', this.brightAttr);
    this.geometry.setAttribute('aGlyphIndex', this.glyphAttr);
    this.geometry.setAttribute('aRenderKind', this.kindAttr);
    this.geometry.setAttribute('aState', this.stateAttr);
    this.geometry.setAttribute('aSeed', this.seedAttr);
    this.geometry.setDrawRange(0, buffer.activeCount);

    // Glyph Atlas
    this.glyphAtlas = createGlyphAtlas(ASCII_CHARSETS.standard.chars);

    const dpr = this.renderer.getPixelRatio();
    this.pointMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: pointFragmentShader,
      uniforms: {
        uBaseSize: { value: 2.8 },
        uPixelRatio: { value: dpr },
        uTime: { value: 0 },
        uGlitchStrength: { value: 0 },
        uRenderMode: { value: 0 },
        uGlyphCount: { value: this.glyphAtlas.glyphCount },
        uDitherEnabled: { value: 1 },
        uAccentEnabled: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.asciiMaterial = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: asciiFragmentShader,
      uniforms: {
        uGlyphAtlas: { value: this.glyphAtlas.texture },
        uGlyphCount: { value: this.glyphAtlas.glyphCount },
        uBaseSize: { value: 2.8 },
        uPixelRatio: { value: dpr },
        uTime: { value: 0 },
        uGlitchStrength: { value: 0 },
        uRenderMode: { value: 2 }, // default hybrid
        uDitherEnabled: { value: 1 },
        uAccentEnabled: { value: 1 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.points = new THREE.Points(this.geometry, this.asciiMaterial);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    this.trailRenderer = new TrailRenderer();
    this.scene.add(this.trailRenderer.lines);

    this.overlays = new SpatialOverlays();
    this.scene.add(this.overlays.group);
  }

  getGlyphCount(): number {
    return this.glyphAtlas.glyphCount;
  }

  setRenderStyle(style: RenderStyle): void {
    this.renderStyle = style;
    if (style === 'point_cloud') {
      this.points.material = this.pointMaterial;
      this.pointMaterial.uniforms.uRenderMode.value = 0;
    } else if (style === 'ascii') {
      this.points.material = this.asciiMaterial;
      this.asciiMaterial.uniforms.uRenderMode.value = 1;
    } else {
      this.points.material = this.asciiMaterial;
      this.asciiMaterial.uniforms.uRenderMode.value = 2;
    }
  }

  setAsciiCharset(id: AsciiCharsetId): void {
    if (this.currentCharset === id) return;
    this.currentCharset = id;
    const prev = this.glyphAtlas;
    this.glyphAtlas = createGlyphAtlas(ASCII_CHARSETS[id].chars);
    this.asciiMaterial.uniforms.uGlyphAtlas.value = this.glyphAtlas.texture;
    this.asciiMaterial.uniforms.uGlyphCount.value = this.glyphAtlas.glyphCount;
    this.pointMaterial.uniforms.uGlyphCount.value = this.glyphAtlas.glyphCount;
    prev.dispose();
  }

  setResolutionScale(scale: number): void {
    const clamped = Math.min(1.5, Math.max(0.5, scale));
    if (Math.abs(this.resolutionScale - clamped) < 0.01) return;
    this.resolutionScale = clamped;
    this.handleResize();
  }

  setAdaptiveResolutionScale(scale: number): void {
    const clamped = Math.min(1.0, Math.max(0.5, scale));
    if (Math.abs(this.adaptiveResolutionScale - clamped) < 0.04) return;
    this.adaptiveResolutionScale = clamped;
    this.handleResize();
  }

  isSoftwareRenderer(): boolean {
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (!ext) return false;
      const rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
      return /swiftshader|llvmpipe|software|mesa offscreen/i.test(rendererStr);
    } catch {
      return false;
    }
  }

  orbitCamera(deltaYaw: number, deltaPitch: number): void {
    this.targetYaw += deltaYaw;
    this.targetPitch = Math.max(-1.25, Math.min(1.25, this.targetPitch + deltaPitch));
  }

  zoomCamera(delta: number): void {
    this.targetRadius = Math.max(3.2, Math.min(15.0, this.targetRadius + delta));
  }

  resetCamera(): void {
    this.targetYaw = 0;
    this.targetPitch = 0.12;
    this.targetRadius = 7.4;
  }

  setAutoRotate(speed: number): void {
    this.autoRotateSpeed = speed;
  }

  triggerGlitch(intensity = 0.8): void {
    this.glitchImpulse = Math.max(this.glitchImpulse, intensity);
  }

  handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const baseDpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const dpr = Math.min(1.5, Math.max(0.5, baseDpr * this.resolutionScale * this.adaptiveResolutionScale));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h);
    this.pointMaterial.uniforms.uPixelRatio.value = dpr;
    this.asciiMaterial.uniforms.uPixelRatio.value = dpr;
  }

  render(
    buffer: ParticleBuffer,
    gesture: GestureFrame,
    effects: VisualEffectsConfig,
    particleSize: number,
    showDiagnostics: boolean,
    interactionRadius: number,
    time: number,
    dt: number,
    adaptiveTrailCap = 1800,
  ): void {
    // Gentle inertial camera orbit
    this.targetYaw += this.autoRotateSpeed * dt;
    const camSmooth = Math.min(1, dt * 6.5);
    this.orbitYaw += (this.targetYaw - this.orbitYaw) * camSmooth;
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * camSmooth;
    this.cameraRadius += (this.targetRadius - this.cameraRadius) * camSmooth;

    const cp = Math.cos(this.orbitPitch);
    this.camera.position.set(
      Math.sin(this.orbitYaw) * cp * this.cameraRadius,
      Math.sin(this.orbitPitch) * this.cameraRadius,
      Math.cos(this.orbitYaw) * cp * this.cameraRadius,
    );
    this.camera.lookAt(0, 0, 0);

    // Partial GPU uploads: only upload active slice instead of full 50k capacity
    const activeCount = buffer.activeCount;
    this.geometry.setDrawRange(0, activeCount);
    const markActive = (attr: THREE.BufferAttribute, count: number) => {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * attr.itemSize);
      attr.needsUpdate = true;
    };

    markActive(this.posAttr, activeCount);
    markActive(this.brightAttr, activeCount);

    // Upload secondary metadata attributes every 2nd frame (~30 Hz) to cut transfer bandwidth
    this.frameCounter++;
    if (this.frameCounter % 2 === 0 || this.frameCounter === 1) {
      markActive(this.energyAttr, activeCount);
      markActive(this.glyphAttr, activeCount);
      markActive(this.stateAttr, activeCount);
    }

    // Occasional micro glitch pulses
    this.glitchImpulse = Math.max(0, this.glitchImpulse - dt * 2.4);
    let glitchVal = this.glitchImpulse;
    if (effects.glitch && Math.sin(time * 7.3) * Math.sin(time * 2.1) > 0.965) {
      glitchVal = Math.max(glitchVal, 0.25);
    }

    const baseSize = 2.65 * particleSize;
    const ditherVal = effects.dithering ? 1.0 : 0.0;

    this.pointMaterial.uniforms.uBaseSize.value = baseSize;
    this.pointMaterial.uniforms.uTime.value = time;
    this.pointMaterial.uniforms.uGlitchStrength.value = effects.glitch ? glitchVal : 0;
    this.pointMaterial.uniforms.uDitherEnabled.value = ditherVal;

    this.asciiMaterial.uniforms.uBaseSize.value = baseSize;
    this.asciiMaterial.uniforms.uTime.value = time;
    this.asciiMaterial.uniforms.uGlitchStrength.value = effects.glitch ? glitchVal : 0;
    this.asciiMaterial.uniforms.uDitherEnabled.value = ditherVal;

    // Subtle motion trails
    this.trailRenderer.update(buffer, effects.trails, adaptiveTrailCap);

    // Spatial wireframes, tracking lines & optional diagnostics
    this.overlays.update(
      buffer,
      gesture,
      effects.boundingBox,
      effects.trackingLines,
      showDiagnostics,
      interactionRadius,
    );

    this.renderer.render(this.scene, this.camera);
  }

  capturePNG(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  getRenderStyle(): RenderStyle {
    return this.renderStyle;
  }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  dispose(): void {
    this.geometry.dispose();
    this.pointMaterial.dispose();
    this.asciiMaterial.dispose();
    this.glyphAtlas.dispose();
    this.trailRenderer.dispose();
    this.overlays.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
