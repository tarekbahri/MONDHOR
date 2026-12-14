import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { CrowdBlockType, VoxelBlock } from '../types/stage';
import type { VoxelBlockInstance } from './fixtureBuilders';
import { getOrBuildBatchedTemplate } from './mergedTemplates';
import {
  SHARED_ALUMINUM_TRUSS_MAT,
  SHARED_ANODIZED_BLACK_MAT,
  SHARED_BODY_MAT,
  SHARED_BRASS_MAT,
  SHARED_BRUSHED_ALU_MAT,
  SHARED_CANOPY_DARK_MAT,
  SHARED_DARK_MAT,
  SHARED_DIAMOND_TREAD_MAT,
  SHARED_POWDER_COAT_MAT,
  SHARED_STAGE_DECK_MAT,
  SHARED_STEEL_MAT,
  SHARED_UNIT_BOX_GEO,
  SHARED_UNIT_WIRE_GEO,
} from './sharedMaterials';
import { createBeveledChassisGeometry } from './hardwareReplicas';
import { createControlConsoleUiTexture } from './stageTextures';

function attachBoxHitbox(
  root: THREE.Group,
  id: string,
  w: number,
  h: number,
  d: number,
  cy?: number
) {
  const centerY = cy ?? h / 2;
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitBox = new THREE.Mesh(SHARED_UNIT_BOX_GEO, hitMat);
  hitBox.scale.set(w, h, d);
  hitBox.position.set(0, centerY, 0);
  hitBox.userData.blockId = id;
  hitBox.userData.isCollider = true;
  hitBox.userData.excludeFromBounds = true;
  root.add(hitBox);

  const wireMat = new THREE.LineBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.92,
  });
  const highlightWire = new THREE.LineSegments(SHARED_UNIT_WIRE_GEO, wireMat);
  highlightWire.scale.set(w + 0.04, h + 0.04, d + 0.04);
  highlightWire.position.set(0, centerY, 0);
  highlightWire.visible = false;
  highlightWire.userData.excludeFromBounds = true;
  root.add(highlightWire);
  return { hitBox, highlightWire, hitMat, wireMat };
}

// 1. Mojo-Style Folding Aluminum Crowd Barrier (Rendered globally via InstancedStageBatcher)
function buildMojoBarrier(data: VoxelBlock): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const tmpl = getOrBuildBatchedTemplate(data);
  if (tmpl) {
    root.userData.localSolidBox = tmpl.localBox;
  }

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(
    root,
    data.id,
    1.0,
    1.14,
    1.08,
    0.57
  );

  return {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 1.0,
    boxH: 1.14,
    boxD: 1.08,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update() {},
    dispose() {
      hitMat.dispose();
      wireMat.dispose();
    },
  };
}

export type CrowdPoseMode = 'nod' | 'raise_one' | 'raise_both' | 'phone' | 'clap' | 'jump';
export type CrowdHeadwear = 'hair_short' | 'hair_vol' | 'hair_long' | 'cap' | 'bucket_hat' | 'beanie';

export interface CrowdPersonSeed {
  x: number;
  z: number;
  yaw: number;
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

const STREETWEAR_TOPS = [
  0x151921, // Jet black hoodie
  0x252a34, // Charcoal tee
  0x2e3829, // Dark olive utility
  0x19253a, // Midnight navy
  0x332c2f, // Washed dark plum
  0x3a2427, // Deep burgundy jacket
  0x1c2b28, // Forest pine
  0x4a4e57, // Heather graphite
  0x3b3329, // Espresso sand
  0xc7cdd6, // Off-white streetwear tee
];

const STREETWEAR_PANTS = [
  0x12151b, // Black cargo
  0x233145, // Washed blue denim
  0x1e222b, // Dark charcoal jeans
  0x2c3227, // Olive cargo
  0x172133, // Deep indigo denim
  0x30353d, // Slate stone denim
];

const SKIN_TONES = [
  0xeac1a2, // Fair warm
  0xd8a37e, // Light-medium olive
  0xc2875e, // Golden tan
  0x9e6643, // Medium brown
  0x7a492f, // Deep chestnut
  0x593421, // Rich dark
];

const HAIR_AND_CAP_COLORS = [
  0x141110, // Jet black
  0x2c1f17, // Dark espresso
  0x4b3423, // Chestnut brown
  0x6b5038, // Warm ash brown
  0x1d242e, // Charcoal cap/beanie
  0x2c3428, // Olive hat
  0x192436, // Navy hat
  0x57242a, // Maroon beanie/cap
];

const SHOE_COLORS = [
  0x181b22, // Black sneaker
  0x2e323c, // Charcoal sneaker
  0xdce2eb, // Crisp white street sneaker
  0x4a433c, // Stone suede
];

const WRISTBAND_COLORS = [
  0x22d3ee, // Cyan LED band
  0xf43f5e, // Magenta LED band
  0x34d399, // Emerald LED band
  0xfbbf24, // Amber LED band
  0xa855f7, // Violet LED band
];

export function getCrowdDims(variant: CrowdBlockType): { w: number; h: number; d: number } {
  if (variant === 'crowd_small') return { w: 1.6, h: 1.9, d: 1.6 };
  if (variant === 'crowd_row') return { w: 3.6, h: 1.9, d: 1.4 };
  return { w: 4.6, h: 1.9, d: 4.6 };
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function buildPersonSeed(
  x: number,
  z: number,
  seedBase: number,
  forcePhoneOrRaise = false
): CrowdPersonSeed {
  const r1 = seededRand(seedBase + 1);
  const r2 = seededRand(seedBase + 2);
  const r3 = seededRand(seedBase + 3);
  const r4 = seededRand(seedBase + 4);
  const r5 = seededRand(seedBase + 5);
  const r6 = seededRand(seedBase + 6);
  const r7 = seededRand(seedBase + 7);
  const r8 = seededRand(seedBase + 8);
  const r9 = seededRand(seedBase + 9);

  // Height randomized cleanly across 1.59m - 1.93m (canonical figure = 1.76m)
  const heightMeters = 1.59 + r4 * 0.34;
  const scaleY = heightMeters / 1.76;

  let poseMode: CrowdPoseMode = 'nod';
  if (forcePhoneOrRaise) {
    poseMode = r5 > 0.52 ? 'phone' : r5 > 0.25 ? 'jump' : 'raise_one';
  } else if (r5 > 0.85) {
    poseMode = 'phone';
  } else if (r5 > 0.72) {
    poseMode = 'jump';
  } else if (r5 > 0.59) {
    poseMode = 'raise_both';
  } else if (r5 > 0.44) {
    poseMode = 'clap';
  } else if (r5 > 0.27) {
    poseMode = 'raise_one';
  }

  let headwear: CrowdHeadwear = 'hair_short';
  if (r6 > 0.84) headwear = 'cap';
  else if (r6 > 0.72) headwear = 'bucket_hat';
  else if (r6 > 0.61) headwear = 'beanie';
  else if (r6 > 0.42) headwear = 'hair_long';
  else if (r6 > 0.22) headwear = 'hair_vol';

  return {
    x,
    z,
    yaw: (r3 - 0.5) * 0.48,
    scaleY,
    scaleXZ: 0.87 + r1 * 0.23,
    phase: r2 * Math.PI * 2,
    swaySpeed: 1.45 + r3 * 0.95,
    poseMode,
    isRightArm: r7 > 0.45,
    armPhase: r3 * Math.PI * 2,
    headwear,
    hasGlasses: r8 > 0.72,
    hasBackpack: r9 > 0.81,
    hasWristband: poseMode !== 'nod' && r8 > 0.35,
    topColor: STREETWEAR_TOPS[Math.floor(r5 * STREETWEAR_TOPS.length) % STREETWEAR_TOPS.length],
    pantsColor: STREETWEAR_PANTS[Math.floor(r6 * STREETWEAR_PANTS.length) % STREETWEAR_PANTS.length],
    skinColor: SKIN_TONES[Math.floor(r7 * SKIN_TONES.length) % SKIN_TONES.length],
    hairColor:
      HAIR_AND_CAP_COLORS[Math.floor(r2 * HAIR_AND_CAP_COLORS.length) % HAIR_AND_CAP_COLORS.length],
    shoeColor: SHOE_COLORS[Math.floor(r1 * SHOE_COLORS.length) % SHOE_COLORS.length],
    wristbandColor:
      WRISTBAND_COLORS[Math.floor(r8 * WRISTBAND_COLORS.length) % WRISTBAND_COLORS.length],
  };
}

export function generateCrowdSeeds(
  variant: CrowdBlockType,
  data: VoxelBlock
): CrowdPersonSeed[] {
  const seeds: CrowdPersonSeed[] = [];
  const baseSeed = Math.round(data.gx * 31 + data.gz * 17) + 101;

  if (variant === 'crowd_small') {
    const offsets: Array<[number, number]> = [
      [0, 0],
      [-0.52, -0.35],
      [0.48, -0.38],
      [-0.58, 0.34],
      [0.54, 0.32],
      [-0.08, -0.62],
      [0.12, 0.62],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const r1 = seededRand(baseSeed + i * 19 + 11);
      const r2 = seededRand(baseSeed + i * 19 + 12);
      seeds.push(
        buildPersonSeed(
          offsets[i][0] + (r1 - 0.5) * 0.16,
          offsets[i][1] + (r2 - 0.5) * 0.16,
          baseSeed + i * 19
        )
      );
    }
    return seeds;
  }

  if (variant === 'crowd_row') {
    const cols = 7;
    const width = 3.35;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < cols; col++) {
        const i = row * cols + col;
        const r1 = seededRand(baseSeed + i * 23 + 11);
        const r2 = seededRand(baseSeed + i * 23 + 12);
        const baseX = -width / 2 + (col / (cols - 1)) * width + (row === 1 ? 0.22 : 0);
        const baseZ = row === 0 ? -0.3 : 0.34;
        seeds.push(
          buildPersonSeed(
            Math.max(-1.72, Math.min(1.72, baseX + (r1 - 0.5) * 0.14)),
            baseZ + (r2 - 0.5) * 0.12,
            baseSeed + i * 23
          )
        );
      }
    }
    return seeds;
  }

  // 'crowd_large': 32 concertgoers across 4.4m x 4.4m
  const cols = 6;
  const rows = 5;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      const r1 = seededRand(baseSeed + i * 29 + 11);
      const r2 = seededRand(baseSeed + i * 29 + 12);
      const bx = -2.0 + (col / (cols - 1)) * 4.0 + (row % 2 === 1 ? 0.24 : -0.1);
      const bz = -1.9 + (row / (rows - 1)) * 3.8;
      seeds.push(
        buildPersonSeed(
          Math.max(-2.15, Math.min(2.15, bx + (r1 - 0.5) * 0.34)),
          Math.max(-2.15, Math.min(2.15, bz + (r2 - 0.5) * 0.34)),
          baseSeed + i * 29
        )
      );
    }
  }
  for (let extra = 0; extra < 2; extra++) {
    const r1 = seededRand(baseSeed + 500 + extra);
    const r2 = seededRand(baseSeed + 600 + extra);
    seeds.push(
      buildPersonSeed(
        (r1 - 0.5) * 2.4,
        (r2 - 0.5) * 2.4,
        baseSeed + 700 + extra * 31,
        true
      )
    );
  }
  return seeds;
}

// 2. Stylized Light-Reactive Concert Crowd Cluster (Rendered globally via CrowdInstancedSystem)
function buildCrowdCluster(data: VoxelBlock, variant: CrowdBlockType): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const dims = getCrowdDims(variant);
  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-dims.w / 2, 0, -dims.d / 2),
    new THREE.Vector3(dims.w / 2, dims.h, dims.d / 2)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(
    root,
    data.id,
    dims.w,
    dims.h,
    dims.d,
    dims.h / 2
  );

  return {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: dims.w,
    boxH: dims.h,
    boxD: dims.d,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update() {
      // Rendered and animated globally in 4 draw calls by InstancedStageBatcher
    },
    dispose() {
      hitMat.dispose();
      wireMat.dispose();
    },
  };
}

const _fohMat4 = new THREE.Matrix4();
const _fohEuler = new THREE.Euler();
const _fohQuat = new THREE.Quaternion();
const _fohPos = new THREE.Vector3();
const _fohScale = new THREE.Vector3(1, 1, 1);

function pushFohGeo(
  list: THREE.BufferGeometry[],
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
) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  _fohEuler.set(rx, ry, rz);
  _fohQuat.setFromEuler(_fohEuler);
  _fohPos.set(px, py, pz);
  _fohScale.set(sx, sy, sz);
  _fohMat4.compose(_fohPos, _fohQuat, _fohScale);
  g.applyMatrix4(_fohMat4);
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
  list.push(g);
}

// 3. FOH (Front of House) Control Tent / Riser (merged static meshes + shared materials, zero per-booth PointLight)
function buildFohBooth(data: VoxelBlock): VoxelBlockInstance {
  const root = new THREE.Group();
  root.position.set(data.gx, data.gy, data.gz);
  root.rotation.order = 'YXZ';
  root.rotation.set(data.rotX ?? 0, data.rotY, data.rotZ ?? 0);

  const bodyGeos: THREE.BufferGeometry[] = [];
  const deckGeos: THREE.BufferGeometry[] = [];
  const darkGeos: THREE.BufferGeometry[] = [];
  const railGeos: THREE.BufferGeometry[] = [];
  const trussGeos: THREE.BufferGeometry[] = [];
  const canopyGeos: THREE.BufferGeometry[] = [];
  const treadGeos: THREE.BufferGeometry[] = [];
  const brassGeos: THREE.BufferGeometry[] = [];

  // Elevated StageDex Riser Deck & Powder-Coat Beveled Console Desk
  pushFohGeo(deckGeos, new THREE.BoxGeometry(3.0, 0.12, 2.6), 0, 0.62, 0);
  pushFohGeo(railGeos, new THREE.BoxGeometry(3.04, 0.13, 0.045), 0, 0.62, 1.3);
  pushFohGeo(railGeos, new THREE.BoxGeometry(3.04, 0.13, 0.045), 0, 0.62, -1.3);
  pushFohGeo(bodyGeos, createBeveledChassisGeometry(2.18, 0.1, 0.62, 0.016), 0, 1.43, -0.56, 0.12, 0, 0);
  // Padded console armrest & side wing cheek blocks
  pushFohGeo(darkGeos, createBeveledChassisGeometry(2.2, 0.036, 0.085, 0.01), 0, 1.445, -0.26);
  for (const sx of [-1.09, 1.09]) {
    pushFohGeo(bodyGeos, createBeveledChassisGeometry(0.06, 0.14, 0.66, 0.012), sx, 1.45, -0.56, 0.12, 0, 0);
  }
  // Under-desk 19" touring FOH rack units + recessed butterfly latches
  pushFohGeo(darkGeos, createBeveledChassisGeometry(2.3, 0.72, 0.68, 0.016), 0, 1.04, -0.58);
  for (let r = 0; r < 4; r++) {
    pushFohGeo(railGeos, new THREE.BoxGeometry(0.72, 0.09, 0.02), -0.62, 0.82 + r * 0.12, -0.23);
    pushFohGeo(railGeos, new THREE.BoxGeometry(0.72, 0.09, 0.02), 0.62, 0.82 + r * 0.12, -0.23);
  }
  // Motorized console faders & rotary encoder knobs across console surface
  for (let f = -8; f <= 8; f++) {
    pushFohGeo(railGeos, new THREE.BoxGeometry(0.024, 0.026, 0.042), f * 0.1, 1.495, -0.44, 0.12, 0, 0);
    if (f % 2 === 0) {
      pushFohGeo(brassGeos, new THREE.CylinderGeometry(0.012, 0.014, 0.024, 8), f * 0.1, 1.505, -0.58, 0.12, 0, 0);
    }
  }
  // Twin Littlite gooseneck console task lamps
  for (const lx of [-0.95, 0.95]) {
    pushFohGeo(railGeos, new THREE.CylinderGeometry(0.008, 0.01, 0.24, 7), lx, 1.58, -0.82, 0.36, 0, 0);
    pushFohGeo(darkGeos, new THREE.CylinderGeometry(0.018, 0.028, 0.06, 8), lx, 1.68, -0.74, 1.25, 0, 0);
  }
  // Heavy FOH rear cable snake umbilical descending into stage deck
  const snakeCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.25, 1.32, -0.82),
    new THREE.Vector3(0.45, 0.92, -0.96),
    new THREE.Vector3(0.32, 0.35, -1.08),
    new THREE.Vector3(0.65, 0.04, -1.32),
  ]);
  pushFohGeo(darkGeos, new THREE.TubeGeometry(snakeCurve, 12, 0.042, 8, false));

  // FOH Operator High Stool with cushioned seat & chrome footrest ring
  pushFohGeo(darkGeos, new THREE.CylinderGeometry(0.21, 0.21, 0.07, 14), 0.12, 1.24, 0.32);
  pushFohGeo(darkGeos, new THREE.BoxGeometry(0.36, 0.2, 0.055), 0.12, 1.44, 0.51, -0.1, 0, 0);
  pushFohGeo(railGeos, new THREE.CylinderGeometry(0.028, 0.028, 0.56, 8), 0.12, 0.94, 0.32);
  pushFohGeo(railGeos, new THREE.TorusGeometry(0.18, 0.014, 6, 14), 0.12, 0.84, 0.32, Math.PI / 2, 0, 0);
  for (let l = 0; l < 5; l++) {
    const la = (l / 5) * Math.PI * 2;
    pushFohGeo(railGeos, new THREE.BoxGeometry(0.032, 0.024, 0.24), 0.12 + Math.sin(la) * 0.12, 0.69, 0.32 + Math.cos(la) * 0.12, 0, la, 0);
  }

  // 6 Vertical Telescopic Riser Legs + diagonal under-deck sway braces + rubber footpads
  for (const [lx, lz] of [
    [-1.4, -1.2],
    [0, -1.2],
    [1.4, -1.2],
    [-1.4, 1.2],
    [0, 1.2],
    [1.4, 1.2],
  ]) {
    pushFohGeo(railGeos, new THREE.CylinderGeometry(0.045, 0.045, 0.58, 8), lx, 0.29, lz);
    pushFohGeo(darkGeos, new THREE.CylinderGeometry(0.075, 0.08, 0.028, 8), lx, 0.014, lz);
  }

  // Rear Access Steps with diamond-tread plates & safety edge trim
  for (let s = 0; s < 3; s++) {
    pushFohGeo(
      treadGeos,
      new THREE.BoxGeometry(0.95, 0.06, 0.26),
      0,
      0.16 + s * 0.17,
      1.32 - s * 0.14
    );
    pushFohGeo(
      railGeos,
      new THREE.BoxGeometry(0.96, 0.015, 0.03),
      0,
      0.19 + s * 0.17,
      1.44 - s * 0.14
    );
  }

  // Perimeter Brushed Safety Railings
  for (const sx of [-1.45, 1.45]) {
    pushFohGeo(railGeos, new THREE.BoxGeometry(0.03, 0.035, 2.48), sx, 1.54, 0);
    pushFohGeo(railGeos, new THREE.BoxGeometry(0.03, 0.035, 2.48), sx, 1.12, 0);
    for (const sz of [-1.2, 0, 1.2]) {
      pushFohGeo(railGeos, new THREE.CylinderGeometry(0.02, 0.02, 0.9, 6), sx, 1.12, sz);
    }
  }
  pushFohGeo(railGeos, new THREE.BoxGeometry(2.9, 0.035, 0.035), 0, 1.52, -1.24);

  // 4 Corner Aluminum Box-Truss Posts with authentic diagonal X-bracing lacing
  for (const cx of [-1.38, 1.38]) {
    for (const cz of [-1.18, 1.18]) {
      for (const ox of [-0.07, 0.07]) {
        for (const oz of [-0.07, 0.07]) {
          pushFohGeo(
            trussGeos,
            new THREE.CylinderGeometry(0.024, 0.024, 1.98, 6),
            cx + ox,
            1.67,
            cz + oz
          );
        }
      }
      for (let b = 0; b < 5; b++) {
        const y0 = 0.72 + b * 0.37;
        const y1 = y0 + 0.37;
        const ym = (y0 + y1) * 0.5;
        const tilt = b % 2 === 0 ? 0.36 : -0.36;
        pushFohGeo(trussGeos, new THREE.CylinderGeometry(0.01, 0.01, 0.39, 5), cx, ym, cz + 0.07, 0, 0, tilt);
        pushFohGeo(trussGeos, new THREE.CylinderGeometry(0.01, 0.01, 0.39, 5), cx, ym, cz - 0.07, 0, 0, -tilt);
        pushFohGeo(trussGeos, new THREE.CylinderGeometry(0.01, 0.01, 0.39, 5), cx + 0.07, ym, cz, tilt, 0, 0);
        pushFohGeo(trussGeos, new THREE.CylinderGeometry(0.01, 0.01, 0.39, 5), cx - 0.07, ym, cz, -tilt, 0, 0);
      }
      for (const cy of [1.0, 1.65, 2.3]) {
        pushFohGeo(trussGeos, new THREE.BoxGeometry(0.18, 0.02, 0.18), cx, cy, cz);
      }
    }
  }

  // Fascia Beams, Canopy Perimeter Valance Skirt & Pitched Canopy Roof
  pushFohGeo(trussGeos, new THREE.BoxGeometry(2.96, 0.12, 0.12), 0, 2.66, -1.2);
  pushFohGeo(trussGeos, new THREE.BoxGeometry(2.96, 0.12, 0.12), 0, 2.66, 1.2);
  pushFohGeo(trussGeos, new THREE.BoxGeometry(0.12, 0.12, 2.56), -1.4, 2.66, 0);
  pushFohGeo(trussGeos, new THREE.BoxGeometry(0.12, 0.12, 2.56), 1.4, 2.66, 0);
  pushFohGeo(canopyGeos, new THREE.BoxGeometry(3.08, 0.18, 0.03), 0, 2.63, -1.32);
  pushFohGeo(canopyGeos, new THREE.BoxGeometry(3.08, 0.18, 0.03), 0, 2.63, 1.32);
  pushFohGeo(canopyGeos, new THREE.BoxGeometry(0.03, 0.18, 2.64), -1.52, 2.63, 0);
  pushFohGeo(canopyGeos, new THREE.BoxGeometry(0.03, 0.18, 2.64), 1.52, 2.63, 0);
  pushFohGeo(
    canopyGeos,
    new THREE.ConeGeometry(2.15, 0.34, 4),
    0,
    2.86,
    0,
    0,
    Math.PI / 4,
    0,
    1.06,
    1,
    0.94
  );

  // 3 Angled Beveled Operator Monitor Bezel Shells
  for (const sx of [-0.66, 0, 0.66]) {
    pushFohGeo(bodyGeos, createBeveledChassisGeometry(0.51, 0.29, 0.036, 0.008), sx, 1.56, -0.78, -0.22, 0, 0);
  }

  const disposables: Array<{ dispose: () => void }> = [];
  const uiModes = ['ma_grandma3', 'chamsys_magicq', 'resolume_arena'] as const;
  const screenMats: THREE.MeshStandardMaterial[] = [];
  const xs = [-0.66, 0, 0.66];
  for (let i = 0; i < 3; i++) {
    const tex = createControlConsoleUiTexture(uiModes[i]);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.35,
      roughness: 0.16,
    });
    const scrGeo = new THREE.PlaneGeometry(0.45, 0.24);
    const scrMesh = new THREE.Mesh(scrGeo, mat);
    scrMesh.position.set(xs[i], 1.564, -0.758);
    scrMesh.rotation.x = -0.22;
    root.add(scrMesh);
    screenMats.push(mat);
    disposables.push(tex, mat, scrGeo);
  }

  const addMerged = (geos: THREE.BufferGeometry[], mat: THREE.Material) => {
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (merged) {
      root.add(new THREE.Mesh(merged, mat));
      disposables.push(merged);
    }
  };

  addMerged(bodyGeos, SHARED_POWDER_COAT_MAT);
  addMerged(deckGeos, SHARED_STAGE_DECK_MAT);
  addMerged(darkGeos, SHARED_ANODIZED_BLACK_MAT);
  addMerged(railGeos, SHARED_BRUSHED_ALU_MAT);
  addMerged(trussGeos, SHARED_ALUMINUM_TRUSS_MAT);
  addMerged(canopyGeos, SHARED_CANOPY_DARK_MAT);
  addMerged(treadGeos, SHARED_DIAMOND_TREAD_MAT);
  addMerged(brassGeos, SHARED_BRASS_MAT);
  void SHARED_STEEL_MAT;
  void SHARED_BODY_MAT;
  void SHARED_DARK_MAT;

  root.userData.localSolidBox = new THREE.Box3(
    new THREE.Vector3(-1.5, 0, -1.3),
    new THREE.Vector3(1.5, 3.03, 1.3)
  );

  const { hitBox, highlightWire, hitMat, wireMat } = attachBoxHitbox(
    root,
    data.id,
    3.0,
    3.02,
    2.6,
    1.51
  );
  disposables.push(hitMat, wireMat);

  return {
    data,
    root,
    hitBox,
    highlightWire,
    boxW: 3.0,
    boxH: 3.02,
    boxD: 2.6,
    setEraserHover(h) {
      highlightWire.visible = h;
    },
    update(_t, _d, consoleState) {
      const activeOutput =
        consoleState.masterPower &&
        !consoleState.momentaryBlackoutHold &&
        consoleState.masterDimmer > 0.01;
      const target = activeOutput ? 1.15 : 0.25;
      for (const m of screenMats) {
        m.emissiveIntensity = target;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

export function createCrowdBarrierInstance(data: VoxelBlock): VoxelBlockInstance {
  switch (data.type) {
    case 'mojo_barrier':
      return buildMojoBarrier(data);
    case 'crowd_small':
      return buildCrowdCluster(data, 'crowd_small');
    case 'crowd_row':
      return buildCrowdCluster(data, 'crowd_row');
    case 'crowd_large':
      return buildCrowdCluster(data, 'crowd_large');
    case 'foh_booth':
      return buildFohBooth(data);
    default:
      return buildMojoBarrier(data);
  }
}
