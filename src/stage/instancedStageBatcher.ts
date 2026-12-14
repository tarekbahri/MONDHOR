import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ConsoleState, VoxelBlock } from '../types/stage';
import {
  generateCrowdSeeds,
  type CrowdHeadwear,
  type CrowdPersonSeed,
  type CrowdPoseMode,
} from './crowdBuilders';
import {
  getBatchKeyForBlock,
  getOrBuildBatchedTemplate,
  isBatchedStaticBlockType,
} from './mergedTemplates';
import {
  createInstancedCadOutlineBatch,
  type InstancedCadOutlineBatch,
} from './cadOutlines';
import {
  SHARED_CROWD_CLOTH_MAT,
  SHARED_CROWD_GLASSES_MAT,
  SHARED_CROWD_HAIR_MAT,
  SHARED_CROWD_PANTS_MAT,
  SHARED_CROWD_PHONE_MAT,
  SHARED_CROWD_SHADOW_MAT,
  SHARED_CROWD_SHOE_MAT,
  SHARED_CROWD_SKIN_MAT,
  SHARED_CROWD_WRISTBAND_MAT,
  updateSharedCrowdRimLight,
} from './sharedMaterials';

interface StaticBatchEntry {
  key: string;
  meshes: THREE.InstancedMesh[];
  outlineBatch: InstancedCadOutlineBatch | null;
  capacity: number;
}

interface WorldCrowdPerson {
  wx: number;
  wy: number;
  wz: number;
  worldYaw: number;
  cosYaw: number;
  sinYaw: number;
  scaleY: number;
  scaleXZ: number;
  phase: number;
  swaySpeed: number;
  poseMode: CrowdPoseMode;
  isRightArm: boolean;
  armPhase: number;
  headwear: CrowdHeadwear;
  hasGlasses: boolean;
  hasBackpack: boolean;
  hasWristband: boolean;
  topColor: number;
  pantsColor: number;
  skinColor: number;
  hairColor: number;
  shoeColor: number;
  wristbandColor: number;
}

interface ArmInstanceMeta {
  personIndex: number;
  sideSign: number; // -1 left, +1 right
  kind: 'down' | 'up' | 'phone' | 'clap';
  hasWristband: boolean;
}

const _mat4 = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3(1, 1, 1);
const _tmpColor = new THREE.Color();

function prepPart(
  geo: THREE.BufferGeometry,
  px = 0,
  py = 0,
  pz = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _pos.set(px, py, pz);
  _scale.set(sx, sy, sz);
  _mat4.compose(_pos, _quat, _scale);
  g.applyMatrix4(_mat4);
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr);
    }
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv && g.attributes.position) {
    const pos = g.attributes.position;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = pos.getX(i) * 0.5 + 0.5;
      uvs[i * 2 + 1] = pos.getY(i) * 0.5 + 0.5;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  geo.dispose();
  return g;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 1) return parts[0];
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (!merged) {
    return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  }
  merged.computeBoundingSphere();
  return merged;
}

function createCurvedCapVisorGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.088, 0.0);
  shape.quadraticCurveTo(0.0, 0.042, 0.088, 0.0);
  shape.bezierCurveTo(0.082, -0.105, 0.046, -0.155, 0.0, -0.158);
  shape.bezierCurveTo(-0.046, -0.155, -0.082, -0.105, -0.088, 0.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 1,
    bevelSize: 0.004,
    bevelThickness: 0.004,
  });
  geo.rotateX(Math.PI * 0.44);
  // Subtle natural arch across visor width
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    pos.setY(i, vy - vx * vx * 1.45);
  }
  geo.computeVertexNormals();
  return geo;
}

function createSculptedTorsoLathe(): THREE.BufferGeometry {
  // Anatomical chest -> waist -> shoulder taper silhouette
  const pts = [
    new THREE.Vector2(0.001, 0.90),
    new THREE.Vector2(0.155, 0.91),
    new THREE.Vector2(0.152, 0.98),
    new THREE.Vector2(0.146, 1.06),
    new THREE.Vector2(0.162, 1.18),
    new THREE.Vector2(0.178, 1.31),
    new THREE.Vector2(0.168, 1.39),
    new THREE.Vector2(0.115, 1.445),
    new THREE.Vector2(0.056, 1.46),
  ];
  return new THREE.LatheGeometry(pts, 14);
}

function createSculptedPantsLegLathe(): THREE.BufferGeometry {
  // Tapered sneaker-cuff -> calf -> knee -> thigh trouser leg
  const pts = [
    new THREE.Vector2(0.054, 0.085),
    new THREE.Vector2(0.058, 0.14),
    new THREE.Vector2(0.068, 0.30),
    new THREE.Vector2(0.072, 0.48),
    new THREE.Vector2(0.081, 0.66),
    new THREE.Vector2(0.088, 0.84),
  ];
  return new THREE.LatheGeometry(pts, 10);
}

function createHandSilhouetteParts(
  parts: THREE.BufferGeometry[],
  px: number,
  py: number,
  pz: number,
  rx = 0,
  ry = 0,
  rz = 0
) {
  // Sculpted palm + thumb mass (tinted via sleeve/skin group subtly without extra draw calls)
  parts.push(
    prepPart(new THREE.SphereGeometry(0.032, 7, 6), px, py, pz, rx, ry, rz, 0.85, 1.22, 0.58),
    prepPart(
      new THREE.CylinderGeometry(0.011, 0.012, 0.042, 6),
      px + 0.022,
      py + 0.008,
      pz - 0.01,
      rx,
      ry,
      rz - 0.52
    )
  );
}

function buildCrowdAnatomyGeometries() {
  // Canonical person height = 1.76m, grounded flush at y = 0, facing -Z (toward stage)
  // 0. Grounded Contact Shadow Disc (anchors every concertgoer onto floor)
  const shadowGeo = prepPart(new THREE.PlaneGeometry(0.62, 0.62), 0, 0.006, 0, -Math.PI / 2, 0, 0);

  // 1. Sculpted Sneakers / Shoes (left & right with contoured outsole + rounded toe cap + ankle collar)
  const shoesGeo = mergeParts([
    // Left sneaker (slight natural outward stance yaw)
    prepPart(new THREE.BoxGeometry(0.098, 0.028, 0.16), -0.098, 0.014, 0.0, 0, 0.07, 0),
    prepPart(
      new THREE.SphereGeometry(0.052, 8, 6),
      -0.094,
      0.032,
      -0.082,
      0,
      0.07,
      0,
      0.95,
      0.66,
      1.32
    ),
    prepPart(new THREE.CylinderGeometry(0.048, 0.052, 0.068, 8), -0.098, 0.062, 0.016, 0, 0.07, 0),
    // Right sneaker
    prepPart(new THREE.BoxGeometry(0.098, 0.028, 0.16), 0.098, 0.014, 0.0, 0, -0.07, 0),
    prepPart(
      new THREE.SphereGeometry(0.052, 8, 6),
      0.094,
      0.032,
      -0.082,
      0,
      -0.07,
      0,
      0.95,
      0.66,
      1.32
    ),
    prepPart(new THREE.CylinderGeometry(0.048, 0.052, 0.068, 8), 0.098, 0.062, 0.016, 0, -0.07, 0),
  ]);

  // 2. Contoured Jeans / Cargo Pants (sculpted thighs/calves + hip pelvis + beltline + side pockets)
  const pantsGeo = mergeParts([
    prepPart(createSculptedPantsLegLathe(), -0.094, 0, 0.008, 0, 0.05, 0, 0.96, 1, 1.05),
    prepPart(createSculptedPantsLegLathe(), 0.094, 0, 0.008, 0, -0.05, 0, 0.96, 1, 1.05),
    // Cargo side pocket relief
    prepPart(new THREE.BoxGeometry(0.03, 0.145, 0.105), -0.164, 0.51, 0.008),
    prepPart(new THREE.BoxGeometry(0.03, 0.145, 0.105), 0.164, 0.51, 0.008),
    // Sculpted hip / pelvis + waistband
    prepPart(new THREE.CylinderGeometry(0.148, 0.16, 0.175, 11), 0, 0.875, 0.008, 0, 0, 0, 1.16, 1, 0.82),
    prepPart(new THREE.TorusGeometry(0.135, 0.02, 6, 12), 0, 0.925, 0.008, Math.PI / 2, 0, 0, 1.18, 0.84, 1),
  ]);

  // 3. Contoured Streetwear Hoodie / Jacket Torso (lathe chest/waist + shoulders + folded hood roll + front pocket)
  const torsoGeo = mergeParts([
    prepPart(createSculptedTorsoLathe(), 0, 0, 0, 0, 0, 0, 1.16, 1, 0.77),
    // Broad anatomical trapezius / shoulder cap
    prepPart(new THREE.SphereGeometry(0.19, 10, 7), 0, 1.385, 0, 0, 0, 0, 1.18, 0.46, 0.7),
    // Folded hoodie hood & collar roll
    prepPart(new THREE.TorusGeometry(0.096, 0.034, 7, 14), 0, 1.445, 0.026, Math.PI * 0.44, 0, 0),
    // Subtle hoodie front kangaroo pocket & hem ribbing
    prepPart(new THREE.BoxGeometry(0.22, 0.13, 0.035), 0, 1.05, -0.118, 0.06, 0, 0),
    prepPart(new THREE.CylinderGeometry(0.162, 0.158, 0.05, 12), 0, 0.92, 0, 0, 0, 0, 1.14, 1, 0.77),
  ]);

  // 4. Anatomical Human Head + Tapered Neck + Cheek/Jawline + Nose Bridge + Ears (facing -Z)
  const headGeo = mergeParts([
    // Tapered muscular neck
    prepPart(new THREE.CylinderGeometry(0.048, 0.062, 0.13, 9), 0, 1.495, 0.005),
    // Sculpted cranium
    prepPart(new THREE.SphereGeometry(0.103, 14, 10), 0, 1.642, -0.002, 0, 0, 0, 0.91, 1.06, 0.98),
    // Contoured jaw & chin (rounded tapered silhouette instead of flat cube)
    prepPart(new THREE.SphereGeometry(0.072, 10, 8), 0, 1.576, -0.028, 0.14, 0, 0, 0.88, 1.05, 0.94),
    // Nose bridge facing -Z stage
    prepPart(new THREE.ConeGeometry(0.018, 0.048, 6), 0, 1.622, -0.105, -Math.PI * 0.56, 0, 0),
    // Left & right ear silhouettes (stand out cleanly under stage rim lighting)
    prepPart(new THREE.SphereGeometry(0.024, 6, 5), -0.095, 1.628, 0.006, 0, 0, 0, 0.48, 1.18, 0.75),
    prepPart(new THREE.SphereGeometry(0.024, 6, 5), 0.095, 1.628, 0.006, 0, 0, 0, 0.48, 1.18, 0.75),
  ]);

  // 5a. Short Layered Hair (full crown + natural nape & sideburn coverage from rear audience view)
  const hairShortGeo = mergeParts([
    prepPart(
      new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.66),
      0,
      1.648,
      0.012,
      0.16,
      0,
      0,
      0.95,
      1.04,
      1.03
    ),
    // Back-of-head / nape hair taper so rear silhouette never looks bald at the neck
    prepPart(new THREE.CylinderGeometry(0.088, 0.068, 0.095, 10), 0, 1.592, 0.042, 0.2, 0, 0, 1.0, 1, 0.78),
    prepPart(new THREE.SphereGeometry(0.074, 8, 6), 0, 1.698, -0.03, 0, 0, 0, 0.98, 0.64, 0.94),
  ]);

  // 5b. Voluminous Curly Hair / Top Bun
  const hairVolGeo = mergeParts([
    prepPart(
      new THREE.SphereGeometry(0.123, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.74),
      0,
      1.652,
      0.018,
      0.12,
      0,
      0,
      1.04,
      1.06,
      1.07
    ),
    prepPart(new THREE.SphereGeometry(0.086, 9, 6), 0, 1.595, 0.056, 0, 0, 0, 1.04, 0.85, 0.78),
    prepPart(new THREE.SphereGeometry(0.054, 8, 6), 0, 1.746, 0.064),
  ]);

  // 5c. Long Layered Hair / Ponytail Flowing Down Upper Back
  const hairLongGeo = mergeParts([
    prepPart(
      new THREE.SphereGeometry(0.112, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.68),
      0,
      1.655,
      0.012,
      -0.14,
      0,
      0,
      0.98,
      1.06,
      1.04
    ),
    // Layered hair fall behind neck & shoulders (+Z)
    prepPart(new THREE.CylinderGeometry(0.088, 0.11, 0.24, 10), 0, 1.54, 0.068, 0.12, 0, 0, 1.02, 1, 0.68),
    prepPart(new THREE.SphereGeometry(0.072, 8, 6), 0, 1.43, 0.095, 0, 0, 0, 1.12, 0.85, 0.65),
  ]);

  // 5d. Baseball Cap (domed crown + top button + authentic curved extruded visor facing -Z)
  const capGeo = mergeParts([
    prepPart(
      new THREE.SphereGeometry(0.111, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.54),
      0,
      1.658,
      0.0,
      0,
      0,
      0,
      0.95,
      0.95,
      1.03
    ),
    prepPart(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 7), 0, 1.766, 0.0),
    prepPart(createCurvedCapVisorGeometry(), 0, 1.662, -0.055),
  ]);

  // 5e. Festival Bucket Hat (crown + sloped 360° brim + stitched band)
  const bucketHatGeo = mergeParts([
    prepPart(new THREE.CylinderGeometry(0.095, 0.112, 0.095, 14), 0, 1.714, 0),
    prepPart(new THREE.TorusGeometry(0.106, 0.01, 6, 14), 0, 1.676, 0, Math.PI / 2, 0, 0),
    prepPart(new THREE.CylinderGeometry(0.112, 0.175, 0.045, 16, 1, true), 0, 1.656, 0),
  ]);

  // 5f. Ribbed Knit Beanie
  const beanieGeo = mergeParts([
    prepPart(
      new THREE.SphereGeometry(0.113, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      0,
      1.662,
      0.005,
      -0.12,
      0,
      0,
      0.96,
      1.16,
      1.03
    ),
    prepPart(new THREE.TorusGeometry(0.104, 0.022, 7, 14), 0, 1.655, 0.002, Math.PI * 0.45, 0, 0, 0.96, 1.03, 1),
  ]);

  // 5g. Festival Rave Sunglasses (mounted relative to head center)
  const glassesGeo = mergeParts([
    prepPart(new THREE.BoxGeometry(0.068, 0.032, 0.012), -0.044, 1.64, -0.098),
    prepPart(new THREE.BoxGeometry(0.068, 0.032, 0.012), 0.044, 1.64, -0.098),
    prepPart(new THREE.BoxGeometry(0.024, 0.009, 0.01), 0, 1.646, -0.099),
    prepPart(new THREE.BoxGeometry(0.008, 0.009, 0.11), -0.088, 1.642, -0.046),
    prepPart(new THREE.BoxGeometry(0.008, 0.009, 0.11), 0.088, 1.642, -0.046),
  ]);

  // 5h. Compact Festival Hydration Backpack + Shoulder Straps (mounted cleanly on torso)
  const backpackGeo = mergeParts([
    prepPart(new THREE.BoxGeometry(0.24, 0.34, 0.11), 0, 1.19, 0.145, 0.05, 0, 0),
    prepPart(new THREE.BoxGeometry(0.2, 0.16, 0.04), 0, 1.14, 0.205, 0.05, 0, 0),
    prepPart(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 8), -0.075, 1.37, 0.135),
    // Left & right woven shoulder straps hugging upper back & trapezius
    prepPart(new THREE.BoxGeometry(0.032, 0.24, 0.095), -0.105, 1.305, 0.065, -0.26, 0, 0),
    prepPart(new THREE.BoxGeometry(0.032, 0.24, 0.095), 0.105, 1.305, 0.065, -0.26, 0, 0),
  ]);

  // 6. Articulated Arms with Full Deltoid Shoulder Caps, Sleeves, Wrist Cuffs & Sculpted Hands (Pivoted at shoulder (0, 0, 0))
  const armDownParts = [
    prepPart(new THREE.SphereGeometry(0.054, 8, 6), 0, -0.008, 0),
    prepPart(new THREE.CylinderGeometry(0.051, 0.043, 0.28, 8), 0, -0.145, 0),
    prepPart(new THREE.CylinderGeometry(0.042, 0.032, 0.26, 8), 0, -0.365, -0.055, 0.38, 0, 0),
    prepPart(new THREE.TorusGeometry(0.033, 0.008, 6, 10), 0, -0.47, -0.098, Math.PI / 2 + 0.38, 0, 0),
  ];
  createHandSilhouetteParts(armDownParts, 0, -0.502, -0.112, 0.38, 0, 0);
  const armDownGeo = mergeParts(armDownParts);

  const armUpParts = [
    prepPart(new THREE.SphereGeometry(0.054, 8, 6), 0, 0.0, 0),
    prepPart(new THREE.CylinderGeometry(0.051, 0.043, 0.27, 8), 0, 0.135, -0.02, -0.15, 0, 0),
    prepPart(new THREE.CylinderGeometry(0.042, 0.032, 0.25, 8), 0, 0.36, -0.04, 0.14, 0, 0),
    prepPart(new THREE.TorusGeometry(0.033, 0.008, 6, 10), 0, 0.462, -0.028, Math.PI / 2 + 0.14, 0, 0),
  ];
  createHandSilhouetteParts(armUpParts, 0, 0.498, -0.022, 0.14, 0, 0);
  const armUpGeo = mergeParts(armUpParts);

  const armPhoneParts = [
    prepPart(new THREE.SphereGeometry(0.054, 8, 6), 0, 0.0, 0),
    prepPart(new THREE.CylinderGeometry(0.05, 0.042, 0.26, 8), 0, 0.07, -0.1, -0.82, 0, 0),
    prepPart(new THREE.CylinderGeometry(0.041, 0.032, 0.24, 8), 0, 0.25, -0.22, -0.28, 0, 0),
    prepPart(new THREE.TorusGeometry(0.033, 0.008, 6, 10), 0, 0.342, -0.242, Math.PI / 2 - 0.28, 0, 0),
  ];
  createHandSilhouetteParts(armPhoneParts, 0, 0.37, -0.245, -0.28, 0, 0);
  const armPhoneGeo = mergeParts(armPhoneParts);

  // Clapping arm angled inward toward center chest
  const armClapParts = [
    prepPart(new THREE.SphereGeometry(0.054, 8, 6), 0, -0.005, 0),
    prepPart(new THREE.CylinderGeometry(0.05, 0.042, 0.24, 8), 0, -0.09, -0.08, -0.68, 0, 0),
    prepPart(new THREE.CylinderGeometry(0.041, 0.031, 0.22, 8), 0, -0.06, -0.22, -1.25, 0, 0),
  ];
  createHandSilhouetteParts(armClapParts, 0, -0.015, -0.325, -1.25, 0, 0);
  const armClapGeo = mergeParts(armClapParts);

  // Illuminated Smartphone held cleanly in palm
  const phoneGeo = prepPart(new THREE.BoxGeometry(0.078, 0.142, 0.012), 0, 0.415, -0.255, -0.16, 0, 0);

  // Glowing LED Festival Wristband positioned on raised forearm cuff
  const wristbandUpGeo = prepPart(new THREE.CylinderGeometry(0.036, 0.034, 0.032, 10), 0, 0.415, -0.032, 0.14, 0, 0);
  const wristbandPhoneGeo = prepPart(new THREE.CylinderGeometry(0.035, 0.033, 0.032, 10), 0, 0.305, -0.232, -0.28, 0, 0);

  return {
    shadowGeo,
    shoesGeo,
    pantsGeo,
    torsoGeo,
    headGeo,
    hairShortGeo,
    hairVolGeo,
    hairLongGeo,
    capGeo,
    bucketHatGeo,
    beanieGeo,
    glassesGeo,
    backpackGeo,
    armDownGeo,
    armUpGeo,
    armPhoneGeo,
    armClapGeo,
    phoneGeo,
    wristbandUpGeo,
    wristbandPhoneGeo,
  };
}

export interface InstancedStageBatcher {
  syncBlocks: (blocks: VoxelBlock[]) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  updateCrowd: (
    wallNow: number,
    consoleState: ConsoleState,
    primaryColor: THREE.Color,
    secondaryColor: THREE.Color,
    audioBass?: number,
    audioBeatPulse?: number
  ) => void;
  dispose: () => void;
}

export function createInstancedStageBatcher(scene: THREE.Scene): InstancedStageBatcher {
  const staticGroup = new THREE.Group();
  staticGroup.name = 'instanced-static-stage-batches';
  scene.add(staticGroup);

  const crowdGroup = new THREE.Group();
  crowdGroup.name = 'instanced-crowd-system';
  scene.add(crowdGroup);

  const staticBatches = new Map<string, StaticBatchEntry>();
  const geos = buildCrowdAnatomyGeometries();

  let shadowInst: THREE.InstancedMesh | null = null;
  let shoesInst: THREE.InstancedMesh | null = null;
  let pantsInst: THREE.InstancedMesh | null = null;
  let torsoInst: THREE.InstancedMesh | null = null;
  let headInst: THREE.InstancedMesh | null = null;

  let hairShortInst: THREE.InstancedMesh | null = null;
  let hairVolInst: THREE.InstancedMesh | null = null;
  let hairLongInst: THREE.InstancedMesh | null = null;
  let capInst: THREE.InstancedMesh | null = null;
  let bucketHatInst: THREE.InstancedMesh | null = null;
  let beanieInst: THREE.InstancedMesh | null = null;
  let glassesInst: THREE.InstancedMesh | null = null;
  let backpackInst: THREE.InstancedMesh | null = null;

  let armDownInst: THREE.InstancedMesh | null = null;
  let armUpInst: THREE.InstancedMesh | null = null;
  let armPhoneInst: THREE.InstancedMesh | null = null;
  let armClapInst: THREE.InstancedMesh | null = null;
  let phoneInst: THREE.InstancedMesh | null = null;
  let wristbandUpInst: THREE.InstancedMesh | null = null;
  let wristbandPhoneInst: THREE.InstancedMesh | null = null;

  let crowdPeople: WorldCrowdPerson[] = [];
  let hairShortIndices: number[] = [];
  let hairVolIndices: number[] = [];
  let hairLongIndices: number[] = [];
  let capIndices: number[] = [];
  let bucketHatIndices: number[] = [];
  let beanieIndices: number[] = [];
  let glassesIndices: number[] = [];
  let backpackIndices: number[] = [];
  let armDownList: ArmInstanceMeta[] = [];
  let armUpList: ArmInstanceMeta[] = [];
  let armPhoneList: ArmInstanceMeta[] = [];
  let armClapList: ArmInstanceMeta[] = [];
  let wristbandUpIndices: number[] = []; // indices into armUpList
  let wristbandPhoneIndices: number[] = []; // indices into armPhoneList

  let crowdSignature = '';
  let shadowsEnabled = false;

  const disposeStaticBatch = (entry: StaticBatchEntry) => {
    for (const m of entry.meshes) {
      staticGroup.remove(m);
      m.dispose();
    }
    if (entry.outlineBatch) {
      staticGroup.remove(entry.outlineBatch.lines);
      entry.outlineBatch.dispose();
    }
  };

  const disposeCrowdMeshes = () => {
    const allInst = [
      shadowInst,
      shoesInst,
      pantsInst,
      torsoInst,
      headInst,
      hairShortInst,
      hairVolInst,
      hairLongInst,
      capInst,
      bucketHatInst,
      beanieInst,
      glassesInst,
      backpackInst,
      armDownInst,
      armUpInst,
      armPhoneInst,
      armClapInst,
      phoneInst,
      wristbandUpInst,
      wristbandPhoneInst,
    ];
    for (const inst of allInst) {
      if (inst) {
        crowdGroup.remove(inst);
        inst.dispose();
      }
    }
    shadowInst = null;
    shoesInst = null;
    pantsInst = null;
    torsoInst = null;
    headInst = null;
    hairShortInst = null;
    hairVolInst = null;
    hairLongInst = null;
    capInst = null;
    bucketHatInst = null;
    beanieInst = null;
    glassesInst = null;
    backpackInst = null;
    armDownInst = null;
    armUpInst = null;
    armPhoneInst = null;
    armClapInst = null;
    phoneInst = null;
    wristbandUpInst = null;
    wristbandPhoneInst = null;
  };

  const syncStaticBlocks = (blocks: VoxelBlock[]) => {
    const grouped = new Map<string, VoxelBlock[]>();

    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (!isBatchedStaticBlockType(b.type)) continue;
      const key = getBatchKeyForBlock(b);
      if (!key) continue;
      let list = grouped.get(key);
      if (!list) {
        list = [];
        grouped.set(key, list);
      }
      list.push(b);
    }

    for (const [key, entry] of staticBatches.entries()) {
      if (!grouped.has(key)) {
        disposeStaticBatch(entry);
        staticBatches.delete(key);
      }
    }

    for (const [key, list] of grouped.entries()) {
      const tmpl = getOrBuildBatchedTemplate(list[0]);
      if (!tmpl || tmpl.layers.length === 0) continue;

      const count = list.length;
      let entry = staticBatches.get(key);

      if (
        !entry ||
        entry.capacity < count ||
        (entry.capacity > 12 && count <= Math.floor(entry.capacity * 0.35))
      ) {
        if (entry) disposeStaticBatch(entry);
        const cap = Math.max(count, 4);
        const meshes: THREE.InstancedMesh[] = [];
        for (let l = 0; l < tmpl.layers.length; l++) {
          const layer = tmpl.layers[l];
          const im = new THREE.InstancedMesh(layer.geometry, layer.material, cap);
          im.frustumCulled = false;
          im.castShadow = shadowsEnabled;
          im.receiveShadow = shadowsEnabled;
          staticGroup.add(im);
          meshes.push(im);
        }
        let outlineBatch: InstancedCadOutlineBatch | null = null;
        if (tmpl.outlineGeometry) {
          outlineBatch = createInstancedCadOutlineBatch(tmpl.outlineGeometry, cap);
          staticGroup.add(outlineBatch.lines);
        }
        entry = { key, meshes, outlineBatch, capacity: cap };
        staticBatches.set(key, entry);
      }

      _scale.set(1, 1, 1);
      for (let i = 0; i < count; i++) {
        const b = list[i];
        _pos.set(b.gx, b.gy, b.gz);
        _euler.set(b.rotX ?? 0, b.rotY, b.rotZ ?? 0, 'YXZ');
        _quat.setFromEuler(_euler);
        _mat4.compose(_pos, _quat, _scale);
        for (let l = 0; l < entry.meshes.length; l++) {
          entry.meshes[l].setMatrixAt(i, _mat4);
        }
        entry.outlineBatch?.setMatrixAt(i, _mat4);
      }

      for (let l = 0; l < entry.meshes.length; l++) {
        const im = entry.meshes[l];
        im.count = count;
        im.instanceMatrix.needsUpdate = true;
      }
      entry.outlineBatch?.setCount(count);
    }
  };

  const makeInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    count: number
  ): THREE.InstancedMesh | null => {
    if (count <= 0) return null;
    const im = new THREE.InstancedMesh(geo, mat, count);
    im.frustumCulled = false;
    crowdGroup.add(im);
    return im;
  };

  const syncCrowdBlocks = (blocks: VoxelBlock[]) => {
    let sig = '';
    const crowdBlocks: VoxelBlock[] = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.type === 'crowd_small' || b.type === 'crowd_row' || b.type === 'crowd_large') {
        crowdBlocks.push(b);
        sig += `${b.id}:${b.gx},${b.gy},${b.gz},${b.rotY};`;
      }
    }
    if (sig === crowdSignature) return;
    crowdSignature = sig;

    disposeCrowdMeshes();
    if (crowdBlocks.length === 0) {
      crowdPeople = [];
      hairShortIndices = [];
      hairVolIndices = [];
      hairLongIndices = [];
      capIndices = [];
      bucketHatIndices = [];
      beanieIndices = [];
      glassesIndices = [];
      backpackIndices = [];
      armDownList = [];
      armUpList = [];
      armPhoneList = [];
      armClapList = [];
      wristbandUpIndices = [];
      wristbandPhoneIndices = [];
      return;
    }

    const nextPeople: WorldCrowdPerson[] = [];
    const nextHairShort: number[] = [];
    const nextHairVol: number[] = [];
    const nextHairLong: number[] = [];
    const nextCap: number[] = [];
    const nextBucket: number[] = [];
    const nextBeanie: number[] = [];
    const nextGlasses: number[] = [];
    const nextBackpack: number[] = [];
    const nextArmDown: ArmInstanceMeta[] = [];
    const nextArmUp: ArmInstanceMeta[] = [];
    const nextArmPhone: ArmInstanceMeta[] = [];
    const nextArmClap: ArmInstanceMeta[] = [];
    const nextWbUp: number[] = [];
    const nextWbPhone: number[] = [];

    for (let bIdx = 0; bIdx < crowdBlocks.length; bIdx++) {
      const b = crowdBlocks[bIdx];
      const variant = b.type as 'crowd_small' | 'crowd_row' | 'crowd_large';
      const seeds: CrowdPersonSeed[] = generateCrowdSeeds(variant, b);
      const cosR = Math.cos(b.rotY);
      const sinR = Math.sin(b.rotY);

      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        const wx = b.gx + s.x * cosR + s.z * sinR;
        const wz = b.gz - s.x * sinR + s.z * cosR;
        const pIdx = nextPeople.length;
        const personYaw = b.rotY + s.yaw;
        const person: WorldCrowdPerson = {
          wx,
          wy: b.gy,
          wz,
          worldYaw: personYaw,
          cosYaw: Math.cos(personYaw),
          sinYaw: Math.sin(personYaw),
          scaleY: s.scaleY,
          scaleXZ: s.scaleXZ,
          phase: s.phase,
          swaySpeed: s.swaySpeed,
          poseMode: s.poseMode,
          isRightArm: s.isRightArm,
          armPhase: s.armPhase,
          headwear: s.headwear,
          hasGlasses: s.hasGlasses,
          hasBackpack: s.hasBackpack,
          hasWristband: s.hasWristband,
          topColor: s.topColor,
          pantsColor: s.pantsColor,
          skinColor: s.skinColor,
          hairColor: s.hairColor,
          shoeColor: s.shoeColor,
          wristbandColor: s.wristbandColor,
        };
        nextPeople.push(person);

        if (s.headwear === 'cap') nextCap.push(pIdx);
        else if (s.headwear === 'bucket_hat') nextBucket.push(pIdx);
        else if (s.headwear === 'beanie') nextBeanie.push(pIdx);
        else if (s.headwear === 'hair_long') nextHairLong.push(pIdx);
        else if (s.headwear === 'hair_vol') nextHairVol.push(pIdx);
        else nextHairShort.push(pIdx);

        if (s.hasGlasses) nextGlasses.push(pIdx);
        if (s.hasBackpack) nextBackpack.push(pIdx);

        // Assign left (-1) and right (+1) arms cleanly
        if (s.poseMode === 'nod') {
          nextArmDown.push({ personIndex: pIdx, sideSign: -1, kind: 'down', hasWristband: false });
          nextArmDown.push({ personIndex: pIdx, sideSign: 1, kind: 'down', hasWristband: false });
        } else if (s.poseMode === 'raise_both' || s.poseMode === 'jump') {
          const idxL = nextArmUp.length;
          nextArmUp.push({ personIndex: pIdx, sideSign: -1, kind: 'up', hasWristband: s.hasWristband });
          const idxR = nextArmUp.length;
          nextArmUp.push({ personIndex: pIdx, sideSign: 1, kind: 'up', hasWristband: s.hasWristband });
          if (s.hasWristband) {
            nextWbUp.push(s.isRightArm ? idxR : idxL);
          }
        } else if (s.poseMode === 'clap') {
          nextArmClap.push({ personIndex: pIdx, sideSign: -1, kind: 'clap', hasWristband: false });
          nextArmClap.push({ personIndex: pIdx, sideSign: 1, kind: 'clap', hasWristband: false });
        } else if (s.poseMode === 'raise_one') {
          const upSide = s.isRightArm ? 1 : -1;
          const idxUp = nextArmUp.length;
          nextArmUp.push({ personIndex: pIdx, sideSign: upSide, kind: 'up', hasWristband: s.hasWristband });
          if (s.hasWristband) nextWbUp.push(idxUp);
          nextArmDown.push({ personIndex: pIdx, sideSign: -upSide, kind: 'down', hasWristband: false });
        } else {
          // 'phone': one hand holds glowing smartphone recording stage, other hand relaxed
          const phoneSide = s.isRightArm ? 1 : -1;
          const idxPh = nextArmPhone.length;
          nextArmPhone.push({ personIndex: pIdx, sideSign: phoneSide, kind: 'phone', hasWristband: s.hasWristband });
          if (s.hasWristband) nextWbPhone.push(idxPh);
          nextArmDown.push({ personIndex: pIdx, sideSign: -phoneSide, kind: 'down', hasWristband: false });
        }
      }
    }

    crowdPeople = nextPeople;
    hairShortIndices = nextHairShort;
    hairVolIndices = nextHairVol;
    hairLongIndices = nextHairLong;
    capIndices = nextCap;
    bucketHatIndices = nextBucket;
    beanieIndices = nextBeanie;
    glassesIndices = nextGlasses;
    backpackIndices = nextBackpack;
    armDownList = nextArmDown;
    armUpList = nextArmUp;
    armPhoneList = nextArmPhone;
    armClapList = nextArmClap;
    wristbandUpIndices = nextWbUp;
    wristbandPhoneIndices = nextWbPhone;

    const total = crowdPeople.length;
    shadowInst = makeInst(geos.shadowGeo, SHARED_CROWD_SHADOW_MAT, total);
    shoesInst = makeInst(geos.shoesGeo, SHARED_CROWD_SHOE_MAT, total);
    pantsInst = makeInst(geos.pantsGeo, SHARED_CROWD_PANTS_MAT, total);
    torsoInst = makeInst(geos.torsoGeo, SHARED_CROWD_CLOTH_MAT, total);
    headInst = makeInst(geos.headGeo, SHARED_CROWD_SKIN_MAT, total);

    hairShortInst = makeInst(geos.hairShortGeo, SHARED_CROWD_HAIR_MAT, hairShortIndices.length);
    hairVolInst = makeInst(geos.hairVolGeo, SHARED_CROWD_HAIR_MAT, hairVolIndices.length);
    hairLongInst = makeInst(geos.hairLongGeo, SHARED_CROWD_HAIR_MAT, hairLongIndices.length);
    capInst = makeInst(geos.capGeo, SHARED_CROWD_HAIR_MAT, capIndices.length);
    bucketHatInst = makeInst(geos.bucketHatGeo, SHARED_CROWD_HAIR_MAT, bucketHatIndices.length);
    beanieInst = makeInst(geos.beanieGeo, SHARED_CROWD_HAIR_MAT, beanieIndices.length);
    glassesInst = makeInst(geos.glassesGeo, SHARED_CROWD_GLASSES_MAT, glassesIndices.length);
    backpackInst = makeInst(geos.backpackGeo, SHARED_CROWD_PANTS_MAT, backpackIndices.length);

    armDownInst = makeInst(geos.armDownGeo, SHARED_CROWD_CLOTH_MAT, armDownList.length);
    armUpInst = makeInst(geos.armUpGeo, SHARED_CROWD_CLOTH_MAT, armUpList.length);
    armPhoneInst = makeInst(geos.armPhoneGeo, SHARED_CROWD_CLOTH_MAT, armPhoneList.length);
    armClapInst = makeInst(geos.armClapGeo, SHARED_CROWD_CLOTH_MAT, armClapList.length);
    phoneInst = makeInst(geos.phoneGeo, SHARED_CROWD_PHONE_MAT, armPhoneList.length);
    wristbandUpInst = makeInst(geos.wristbandUpGeo, SHARED_CROWD_WRISTBAND_MAT, wristbandUpIndices.length);
    wristbandPhoneInst = makeInst(geos.wristbandPhoneGeo, SHARED_CROWD_WRISTBAND_MAT, wristbandPhoneIndices.length);

    // Apply per-instance streetwear, denim, sneaker, skin, headwear tints & static grounded shadows/shoes
    for (let i = 0; i < total; i++) {
      const p = crowdPeople[i];
      shoesInst?.setColorAt(i, _tmpColor.setHex(p.shoeColor));
      pantsInst?.setColorAt(i, _tmpColor.setHex(p.pantsColor));
      torsoInst?.setColorAt(i, _tmpColor.setHex(p.topColor));
      headInst?.setColorAt(i, _tmpColor.setHex(p.skinColor));

      _pos.set(p.wx, p.wy, p.wz);
      _euler.set(0, p.worldYaw, 0);
      _quat.setFromEuler(_euler);
      _scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
      _mat4.compose(_pos, _quat, _scale);
      shoesInst?.setMatrixAt(i, _mat4);
      shadowInst?.setMatrixAt(i, _mat4);
    }
    if (shadowInst) shadowInst.instanceMatrix.needsUpdate = true;
    if (shoesInst) shoesInst.instanceMatrix.needsUpdate = true;
    if (shoesInst?.instanceColor) shoesInst.instanceColor.needsUpdate = true;
    if (pantsInst?.instanceColor) pantsInst.instanceColor.needsUpdate = true;
    if (torsoInst?.instanceColor) torsoInst.instanceColor.needsUpdate = true;
    if (headInst?.instanceColor) headInst.instanceColor.needsUpdate = true;

    const applyHeadColor = (inst: THREE.InstancedMesh | null, indices: number[]) => {
      if (!inst) return;
      for (let k = 0; k < indices.length; k++) {
        inst.setColorAt(k, _tmpColor.setHex(crowdPeople[indices[k]].hairColor));
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    };
    applyHeadColor(hairShortInst, hairShortIndices);
    applyHeadColor(hairVolInst, hairVolIndices);
    applyHeadColor(hairLongInst, hairLongIndices);
    applyHeadColor(capInst, capIndices);
    applyHeadColor(bucketHatInst, bucketHatIndices);
    applyHeadColor(beanieInst, beanieIndices);

    if (backpackInst) {
      for (let k = 0; k < backpackIndices.length; k++) {
        const packHex = k % 3 === 0 ? 0x161b22 : k % 3 === 1 ? 0x2a3126 : 0x3b2824;
        backpackInst.setColorAt(k, _tmpColor.setHex(packHex));
      }
      if (backpackInst.instanceColor) backpackInst.instanceColor.needsUpdate = true;
    }

    const applyArmColor = (inst: THREE.InstancedMesh | null, list: ArmInstanceMeta[]) => {
      if (!inst) return;
      for (let k = 0; k < list.length; k++) {
        inst.setColorAt(k, _tmpColor.setHex(crowdPeople[list[k].personIndex].topColor));
      }
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    };
    applyArmColor(armDownInst, armDownList);
    applyArmColor(armUpInst, armUpList);
    applyArmColor(armPhoneInst, armPhoneList);
    applyArmColor(armClapInst, armClapList);

    if (wristbandUpInst) {
      for (let k = 0; k < wristbandUpIndices.length; k++) {
        const meta = armUpList[wristbandUpIndices[k]];
        wristbandUpInst.setColorAt(k, _tmpColor.setHex(crowdPeople[meta.personIndex].wristbandColor));
      }
      if (wristbandUpInst.instanceColor) wristbandUpInst.instanceColor.needsUpdate = true;
    }
    if (wristbandPhoneInst) {
      for (let k = 0; k < wristbandPhoneIndices.length; k++) {
        const meta = armPhoneList[wristbandPhoneIndices[k]];
        wristbandPhoneInst.setColorAt(k, _tmpColor.setHex(crowdPeople[meta.personIndex].wristbandColor));
      }
      if (wristbandPhoneInst.instanceColor) wristbandPhoneInst.instanceColor.needsUpdate = true;
    }

    crowdNeedsInitialPose = true;
    lastCrowdAnimWall = -1;
    if (swayZBuf.length < total) {
      swayZBuf = new Float32Array(total);
      bobYBuf = new Float32Array(total);
      bassNodBuf = new Float32Array(total);
    }
  };

  let crowdNeedsInitialPose = true;
  let lastCrowdAnimWall = -1;
  let swayZBuf = new Float32Array(0);
  let bobYBuf = new Float32Array(0);
  let bassNodBuf = new Float32Array(0);

  return {
    syncBlocks(blocks: VoxelBlock[]) {
      syncStaticBlocks(blocks);
      syncCrowdBlocks(blocks);
    },
    updateCrowd(
      wallNow: number,
      consoleState: ConsoleState,
      primaryColor: THREE.Color,
      secondaryColor: THREE.Color,
      audioBass = 0,
      audioBeatPulse = 0
    ) {
      const total = crowdPeople.length;
      if (total === 0 || !torsoInst || !headInst || !pantsInst || !shoesInst) return;

      updateSharedCrowdRimLight(consoleState, primaryColor, secondaryColor, wallNow);

      // Throttle crowd skeleton updates cleanly (~30Hz when large crowd, ~12Hz when power OFF after initial pose)
      const isDarkIdle = !consoleState.masterPower || consoleState.momentaryBlackoutHold;
      const minStep = isDarkIdle ? 0.08 : total > 60 ? 0.033 : 0;
      if (!crowdNeedsInitialPose && minStep > 0 && wallNow - lastCrowdAnimWall < minStep) {
        return;
      }
      crowdNeedsInitialPose = false;
      lastCrowdAnimWall = wallNow;

      const beatEnergy = Math.min(1.0, Math.max(0.0, audioBass * 0.65 + audioBeatPulse * 0.55));
      const energyMul = 1.0 + beatEnergy * 0.65;

      // Base body transforms (compute per-person sway/bob/nod once into scratch buffers)
      for (let i = 0; i < total; i++) {
        const p = crowdPeople[i];
        const jumpLift =
          p.poseMode === 'jump'
            ? Math.pow(Math.max(0, Math.sin(wallNow * p.swaySpeed * 2.1 + p.phase)), 3) *
              (0.08 + beatEnergy * 0.11)
            : 0;
        const swayZ = Math.sin(wallNow * p.swaySpeed + p.phase) * 0.044 * energyMul;
        const bobY =
          Math.abs(Math.sin(wallNow * p.swaySpeed * 1.35 + p.phase)) * 0.026 * energyMul + jumpLift;
        const bassNod = Math.sin(wallNow * p.swaySpeed * 2.1 + p.phase) * (0.045 + beatEnergy * 0.055);
        swayZBuf[i] = swayZ;
        bobYBuf[i] = bobY;
        bassNodBuf[i] = bassNod;

        // Legs stay grounded unless jumping; upper body grooves on the beat
        _pos.set(p.wx, p.wy + jumpLift * 0.85, p.wz);
        _euler.set(0, p.worldYaw, swayZ * 0.25);
        _quat.setFromEuler(_euler);
        _scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
        _mat4.compose(_pos, _quat, _scale);
        pantsInst.setMatrixAt(i, _mat4);

        if (jumpLift > 0.002) {
          _pos.set(p.wx, p.wy + jumpLift, p.wz);
          _euler.set(0, p.worldYaw, 0);
          _quat.setFromEuler(_euler);
          _mat4.compose(_pos, _quat, _scale);
          shoesInst.setMatrixAt(i, _mat4);
        }

        _pos.set(p.wx, p.wy + bobY * 0.72, p.wz);
        _euler.set(0.03 * Math.cos(wallNow * 1.15 + p.phase) + bassNod * 0.35, p.worldYaw, swayZ);
        _quat.setFromEuler(_euler);
        _mat4.compose(_pos, _quat, _scale);
        torsoInst.setMatrixAt(i, _mat4);

        // Head nods subtly to the beat
        _euler.set(bassNod, p.worldYaw, swayZ * 0.9);
        _quat.setFromEuler(_euler);
        _mat4.compose(_pos, _quat, _scale);
        headInst.setMatrixAt(i, _mat4);
      }

      const updateHeadAccessory = (inst: THREE.InstancedMesh | null, indices: number[]) => {
        if (!inst) return;
        for (let k = 0; k < indices.length; k++) {
          const pIdx = indices[k];
          const p = crowdPeople[pIdx];
          _pos.set(p.wx, p.wy + bobYBuf[pIdx] * 0.72, p.wz);
          _euler.set(bassNodBuf[pIdx], p.worldYaw, swayZBuf[pIdx] * 0.9);
          _quat.setFromEuler(_euler);
          _scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
          _mat4.compose(_pos, _quat, _scale);
          inst.setMatrixAt(k, _mat4);
        }
        inst.instanceMatrix.needsUpdate = true;
      };
      updateHeadAccessory(hairShortInst, hairShortIndices);
      updateHeadAccessory(hairVolInst, hairVolIndices);
      updateHeadAccessory(hairLongInst, hairLongIndices);
      updateHeadAccessory(capInst, capIndices);
      updateHeadAccessory(bucketHatInst, bucketHatIndices);
      updateHeadAccessory(beanieInst, beanieIndices);
      updateHeadAccessory(glassesInst, glassesIndices);

      if (backpackInst) {
        for (let k = 0; k < backpackIndices.length; k++) {
          const pIdx = backpackIndices[k];
          const p = crowdPeople[pIdx];
          _pos.set(p.wx, p.wy + bobYBuf[pIdx] * 0.72, p.wz);
          _euler.set(0.03 * Math.cos(wallNow * 1.15 + p.phase) + bassNodBuf[pIdx] * 0.35, p.worldYaw, swayZBuf[pIdx]);
          _quat.setFromEuler(_euler);
          _scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
          _mat4.compose(_pos, _quat, _scale);
          backpackInst.setMatrixAt(k, _mat4);
        }
        backpackInst.instanceMatrix.needsUpdate = true;
      }

      const armUpMats: THREE.Matrix4[] = wristbandUpInst ? new Array(armUpList.length) : [];
      const armPhoneMats: THREE.Matrix4[] = wristbandPhoneInst ? new Array(armPhoneList.length) : [];

      const updateArms = (
        inst: THREE.InstancedMesh | null,
        list: ArmInstanceMeta[],
        syncPhones = false,
        cacheBuf?: THREE.Matrix4[]
      ) => {
        if (!inst) return;
        for (let k = 0; k < list.length; k++) {
          const meta = list[k];
          const pIdx = meta.personIndex;
          const p = crowdPeople[pIdx];
          const swayZ = swayZBuf[pIdx];
          const bobY = bobYBuf[pIdx];

          const localSideX = meta.sideSign * 0.196 * p.scaleXZ;
          const localSideZ = -0.01;
          const armWx = p.wx + localSideX * p.cosYaw + localSideZ * p.sinYaw;
          const armWz = p.wz - localSideX * p.sinYaw + localSideZ * p.cosYaw;

          if (meta.kind === 'up') {
            const pump = Math.sin(wallNow * (p.swaySpeed * 1.7) + p.armPhase) * energyMul;
            _pos.set(armWx, p.wy + 1.36 * p.scaleY + bobY + pump * 0.045, armWz);
            _euler.set(
              -0.18 + pump * 0.14,
              p.worldYaw,
              -meta.sideSign * 0.14 + swayZ * 1.25
            );
          } else if (meta.kind === 'clap') {
            const clapSwing = Math.abs(Math.sin(wallNow * (p.swaySpeed * 2.2) + p.phase)) * (0.28 + beatEnergy * 0.16);
            _pos.set(armWx, p.wy + 1.35 * p.scaleY + bobY * 0.72, armWz);
            _euler.set(
              0.08 * Math.sin(wallNow * p.swaySpeed * 2.2 + p.phase),
              p.worldYaw + meta.sideSign * (0.58 - clapSwing),
              -meta.sideSign * 0.12 + swayZ * 0.6
            );
          } else if (meta.kind === 'phone') {
            _pos.set(armWx, p.wy + 1.34 * p.scaleY + bobY * 0.5, armWz);
            _euler.set(
              -0.06 + Math.sin(wallNow * 0.9 + p.phase) * 0.03,
              p.worldYaw - meta.sideSign * 0.18,
              -meta.sideSign * 0.05 + swayZ * 0.4
            );
          } else {
            _pos.set(armWx, p.wy + 1.36 * p.scaleY + bobY * 0.72, armWz);
            _euler.set(
              Math.sin(wallNow * p.swaySpeed + p.armPhase) * 0.1 * energyMul,
              p.worldYaw,
              -meta.sideSign * 0.09 + swayZ
            );
          }
          _quat.setFromEuler(_euler);
          _scale.set(p.scaleXZ, p.scaleY, p.scaleXZ);
          _mat4.compose(_pos, _quat, _scale);
          inst.setMatrixAt(k, _mat4);
          if (syncPhones && phoneInst) {
            phoneInst.setMatrixAt(k, _mat4);
          }
          if (cacheBuf) {
            cacheBuf[k] = _mat4.clone();
          }
        }
        inst.instanceMatrix.needsUpdate = true;
        if (syncPhones && phoneInst) {
          phoneInst.instanceMatrix.needsUpdate = true;
        }
      };

      updateArms(armDownInst, armDownList);
      updateArms(armUpInst, armUpList, false, armUpMats);
      updateArms(armPhoneInst, armPhoneList, true, armPhoneMats);
      updateArms(armClapInst, armClapList);

      if (wristbandUpInst) {
        for (let k = 0; k < wristbandUpIndices.length; k++) {
          const mat = armUpMats[wristbandUpIndices[k]];
          if (mat) wristbandUpInst.setMatrixAt(k, mat);
        }
        wristbandUpInst.instanceMatrix.needsUpdate = true;
      }
      if (wristbandPhoneInst) {
        for (let k = 0; k < wristbandPhoneIndices.length; k++) {
          const mat = armPhoneMats[wristbandPhoneIndices[k]];
          if (mat) wristbandPhoneInst.setMatrixAt(k, mat);
        }
        wristbandPhoneInst.instanceMatrix.needsUpdate = true;
      }

      shoesInst.instanceMatrix.needsUpdate = true;
      pantsInst.instanceMatrix.needsUpdate = true;
      torsoInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
    },
    setShadowsEnabled(enabled: boolean) {
      if (shadowsEnabled === enabled) return;
      shadowsEnabled = enabled;
      for (const entry of staticBatches.values()) {
        for (let i = 0; i < entry.meshes.length; i++) {
          entry.meshes[i].castShadow = enabled;
          entry.meshes[i].receiveShadow = enabled;
        }
      }
    },
    dispose() {
      for (const entry of staticBatches.values()) {
        disposeStaticBatch(entry);
      }
      staticBatches.clear();
      disposeCrowdMeshes();
      for (const g of Object.values(geos)) {
        g.dispose();
      }
      scene.remove(staticGroup);
      scene.remove(crowdGroup);
    },
  };
}
