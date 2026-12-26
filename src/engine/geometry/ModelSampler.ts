import * as THREE from 'three';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import type { BuiltInModelId } from '../../types/swarm';

export interface SampledModel {
  name: string;
  points: Float32Array;
  vertexCount: number;
}

/**
 * Sample N surface points across a Three.js Object3D tree, normalizing scale to fit targetRadius.
 */
function sampleObject3D(
  root: THREE.Object3D,
  sampleCount: number,
  targetRadius = 2.15,
): Float32Array {
  root.updateMatrixWorld(true);
  const meshes: Array<{ mesh: THREE.Mesh; areaWeight: number }> = [];
  const box = new THREE.Box3();
  const tri = new THREE.Triangle();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh) || !obj.geometry) return;
    const geom = obj.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute('position');
    if (!posAttr || posAttr.count === 0) return;

    // Estimate surface area in world space for proportional sampling
    let area = 0;
    const index = geom.getIndex();
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(posAttr.count / 3);
    const step = Math.max(1, Math.floor(triCount / 4000));

    for (let i = 0; i < triCount; i += step) {
      const i0 = index ? index.getX(i * 3) : i * 3;
      const i1 = index ? index.getX(i * 3 + 1) : i * 3 + 1;
      const i2 = index ? index.getX(i * 3 + 2) : i * 3 + 2;
      a.fromBufferAttribute(posAttr, i0).applyMatrix4(obj.matrixWorld);
      b.fromBufferAttribute(posAttr, i1).applyMatrix4(obj.matrixWorld);
      c.fromBufferAttribute(posAttr, i2).applyMatrix4(obj.matrixWorld);
      tri.set(a, b, c);
      area += tri.getArea();
    }

    if (area <= 0) area = posAttr.count * 0.001;
    meshes.push({ mesh: obj, areaWeight: area });
    box.expandByObject(obj);
  });

  if (meshes.length === 0) {
    throw new Error('NO MESH GEOMETRY FOUND IN MODEL');
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
  const normScale = (targetRadius * 2) / maxDim;

  const totalArea = meshes.reduce((acc, m) => acc + m.areaWeight, 0);
  const out = new Float32Array(sampleCount * 3);
  const tmpPos = new THREE.Vector3();
  let cursor = 0;

  for (let m = 0; m < meshes.length; m++) {
    const entry = meshes[m];
    const quota =
      m === meshes.length - 1
        ? sampleCount - cursor
        : Math.max(1, Math.round((entry.areaWeight / totalArea) * sampleCount));

    const mesh = entry.mesh;
    const geom = mesh.geometry as THREE.BufferGeometry;
    const posAttr = geom.getAttribute('position');

    let sampledViaSurface = false;
    try {
      const nonIndexed = geom.index ? geom.toNonIndexed() : geom;
      const tempMesh = new THREE.Mesh(nonIndexed);
      const sampler = new MeshSurfaceSampler(tempMesh).build();
      for (let i = 0; i < quota && cursor < sampleCount; i++) {
        sampler.sample(tmpPos);
        tmpPos.applyMatrix4(mesh.matrixWorld);
        const c3 = cursor * 3;
        out[c3] = (tmpPos.x - center.x) * normScale;
        out[c3 + 1] = (tmpPos.y - center.y) * normScale;
        out[c3 + 2] = (tmpPos.z - center.z) * normScale;
        cursor++;
      }
      if (nonIndexed !== geom) nonIndexed.dispose();
      sampledViaSurface = true;
    } catch {
      sampledViaSurface = false;
    }

    if (!sampledViaSurface) {
      for (let i = 0; i < quota && cursor < sampleCount; i++) {
        const vIdx = Math.floor((i / Math.max(1, quota)) * posAttr.count) % posAttr.count;
        tmpPos.fromBufferAttribute(posAttr, vIdx).applyMatrix4(mesh.matrixWorld);
        const c3 = cursor * 3;
        out[c3] = (tmpPos.x - center.x) * normScale;
        out[c3 + 1] = (tmpPos.y - center.y) * normScale;
        out[c3 + 2] = (tmpPos.z - center.z) * normScale;
        cursor++;
      }
    }
  }

  return out;
}

/**
 * Loads a user-provided .OBJ, .GLB, or .GLTF file locally and samples surface points.
 */
export async function loadAndSampleModelFile(
  file: File,
  sampleCount: number,
): Promise<SampledModel> {
  const lower = file.name.toLowerCase();
  const isObj = lower.endsWith('.obj');
  const isGltf = lower.endsWith('.glb') || lower.endsWith('.gltf');

  if (!isObj && !isGltf) {
    throw new Error('UNSUPPORTED FORMAT. USE .OBJ, .GLB, OR .GLTF');
  }

  if (isObj) {
    const text = await file.text();
    const loader = new OBJLoader();
    const group = loader.parse(text);
    const points = sampleObject3D(group, sampleCount);
    return { name: file.name.toUpperCase(), points, vertexCount: sampleCount };
  }

  const buffer = await file.arrayBuffer();
  const loader = new GLTFLoader();
  const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (result) => resolve(result),
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });
  const points = sampleObject3D(gltf.scene, sampleCount);
  return { name: file.name.toUpperCase(), points, vertexCount: sampleCount };
}

/**
 * Built-in procedural reference geometries for instant Object Reconstruction testing.
 */
export function sampleBuiltInModel(
  id: BuiltInModelId,
  sampleCount: number,
): SampledModel {
  let geometry: THREE.BufferGeometry;
  let name: string;

  switch (id) {
    case 'torus_knot':
      geometry = new THREE.TorusKnotGeometry(1.15, 0.34, 180, 28, 2, 3);
      name = 'TORUS KNOT';
      break;
    case 'icosa_shell':
      geometry = new THREE.IcosahedronGeometry(1.6, 2);
      name = 'ICOSAHEDRAL SHELL';
      break;
    case 'mobius_ribbon': {
      // Parametric Mobius strip BufferGeometry
      const uSeg = 120;
      const vSeg = 18;
      const positions: number[] = [];
      const indices: number[] = [];
      const r = 1.45;
      for (let i = 0; i <= uSeg; i++) {
        const u = (i / uSeg) * Math.PI * 2;
        for (let j = 0; j <= vSeg; j++) {
          const v = (j / vSeg - 0.5) * 0.95;
          const halfU = u * 0.5;
          const x = (r + v * Math.cos(halfU)) * Math.cos(u);
          const y = v * Math.sin(halfU);
          const z = (r + v * Math.cos(halfU)) * Math.sin(u);
          positions.push(x, y, z);
        }
      }
      for (let i = 0; i < uSeg; i++) {
        for (let j = 0; j < vSeg; j++) {
          const a = i * (vSeg + 1) + j;
          const b = a + vSeg + 1;
          indices.push(a, b, a + 1);
          indices.push(b, b + 1, a + 1);
        }
      }
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      name = 'MOBIUS RIBBON';
      break;
    }
  }

  const mesh = new THREE.Mesh(geometry);
  const group = new THREE.Group();
  group.add(mesh);
  const points = sampleObject3D(group, sampleCount, 2.05);
  geometry.dispose();
  return { name, points, vertexCount: sampleCount };
}
