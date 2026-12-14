import * as THREE from 'three';
import {
  GRID_HALF_EXTENT,
  getArenaFloorPreset,
  getArenaSkyMood,
  type ArenaFloorId,
  type ArenaSkyMoodId,
} from '../types/stage';
import {
  createArenaFloorPresetTextures,
  type ArenaFloorTextureSet,
} from './stageTextures';
import {
  STUDIO_DAYLIGHT_FLOOR_HEX,
  STUDIO_DAYLIGHT_GRID_PRIMARY_HEX,
  STUDIO_DAYLIGHT_GRID_SECONDARY_HEX,
  STUDIO_DAYLIGHT_SUBGRID_PRIMARY_HEX,
  STUDIO_DAYLIGHT_SUBGRID_SECONDARY_HEX,
} from './studioEnvironment';

export interface StageEnvironmentHandle {
  group: THREE.Group;
  floorTarget: THREE.Mesh;
  gridHelper: THREE.GridHelper;
  subGridHelper: THREE.GridHelper;
  setGridVisible: (visible: boolean) => void;
  setStudioDaylightMode: (enabled: boolean, showTexturedFloor?: boolean) => void;
  applyFloorPreset: (presetId: ArenaFloorId) => void;
  applySkyMood: (moodId: ArenaSkyMoodId) => void;
  setHasSurrounding: (active: boolean) => void;
  update: (time: number) => void;
  dispose: () => void;
}

export function buildStageEnvironment(
  maxAnisotropy: number,
  initialFloor: ArenaFloorId = 'arena_marley',
  initialSky: ArenaSkyMoodId = 'night'
): StageEnvironmentHandle {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const texCache = new Map<ArenaFloorId, ArenaFloorTextureSet>();

  const getOrCreateFloorTextures = (presetId: ArenaFloorId): ArenaFloorTextureSet => {
    const existing = texCache.get(presetId);
    if (existing) return existing;
    const preset = getArenaFloorPreset(presetId);
    const created = createArenaFloorPresetTextures(presetId, maxAnisotropy, preset.repeat);
    texCache.set(presetId, created);
    return created;
  };

  let activeFloorId: ArenaFloorId = initialFloor;
  let activeSkyId: ArenaSkyMoodId = initialSky;
  let isWaterAnimated = false;
  let gridVisible = true;
  let studioDaylightActive = false;
  let studioTexturedFloorActive = false;
  let surroundingActive = false;

  const initPreset = getArenaFloorPreset(initialFloor);
  const initTextures = getOrCreateFloorTextures(initialFloor);

  // 1. Dynamic Procedural PBR Arena Ground Floor (840m x 840m expanse with true-to-life 1:1 physical UV scale)
  const floorSize = 840;
  const floorGeo = new THREE.PlaneGeometry(floorSize, floorSize);
  const uvAttr = floorGeo.attributes.uv;
  const uvScale = floorSize / 360;
  for (let i = 0; i < uvAttr.count; i++) {
    uvAttr.setXY(i, uvAttr.getX(i) * uvScale, uvAttr.getY(i) * uvScale);
  }
  uvAttr.needsUpdate = true;
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: initTextures.map,
    roughnessMap: initTextures.roughnessMap,
    bumpMap: initTextures.bumpMap,
    bumpScale: initPreset.bumpScale,
    roughness: initPreset.roughness,
    metalness: initPreset.metalness,
    envMapIntensity: initPreset.envMapIntensity,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0;
  floorMesh.name = 'venue-floor';
  group.add(floorMesh);
  disposables.push(floorGeo, floorMat);

  // 2. Indoor Concert Hall Perimeter Walls (scaled cleanly outside the 120m x 120m build zone)
  const wallsGroup = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x0d0e13,
    roughness: 0.94,
    metalness: 0.06,
  });
  const backWallGeo = new THREE.PlaneGeometry(250, 56);
  const backWall = new THREE.Mesh(backWallGeo, wallMat);
  backWall.position.set(0, 28, -104);

  const sideWallGeo = new THREE.PlaneGeometry(240, 56);
  const leftWall = new THREE.Mesh(sideWallGeo, wallMat);
  leftWall.position.set(-112, 28, 0);
  leftWall.rotation.y = Math.PI / 2;

  const rightWall = new THREE.Mesh(sideWallGeo, wallMat);
  rightWall.position.set(112, 28, 0);
  rightWall.rotation.y = -Math.PI / 2;

  wallsGroup.add(backWall, leftWall, rightWall);
  group.add(wallsGroup);
  disposables.push(wallMat, backWallGeo, sideWallGeo);

  // 3. Subtle Horizon Starfield Dome
  const starCount = 460;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = ((Math.sin(i * 19.31) * 43758.5453) % 1) * Math.PI * 2;
    const elev = 0.14 + Math.abs((Math.sin(i * 71.17) * 19283.17) % 1) * 0.78;
    const rad = 420;
    starPos[i * 3] = Math.cos(theta) * Math.cos(elev) * rad;
    starPos[i * 3 + 1] = Math.sin(elev) * rad;
    starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(elev) * rad;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdbeafe,
    size: 1.85,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    fog: false,
  });
  const starPoints = new THREE.Points(starGeo, starMat);
  starPoints.frustumCulled = false;
  starPoints.visible = false;
  group.add(starPoints);
  disposables.push(starGeo, starMat);

  // 4a. Night / FX Setup Cyan Grid (120m x 120m: 1m fine divisions, 5m major squares)
  const gridSize = GRID_HALF_EXTENT * 2;
  const majorDivisions = Math.max(12, Math.round(gridSize / 5));
  const gridHelper = new THREE.GridHelper(gridSize, gridSize, 0x22d3ee, 0x164e63);
  gridHelper.position.set(0.5, 0.012, 0.5);
  const gridMats = Array.isArray(gridHelper.material)
    ? gridHelper.material
    : [gridHelper.material];
  for (const m of gridMats) {
    m.transparent = true;
    m.opacity = 0.36;
    disposables.push(m);
  }
  disposables.push(gridHelper.geometry);
  group.add(gridHelper);

  const subGridHelper = new THREE.GridHelper(gridSize, majorDivisions, 0x38bdf8, 0x0e7490);
  subGridHelper.position.set(0.5, 0.016, 0.5);
  const subMats = Array.isArray(subGridHelper.material)
    ? subGridHelper.material
    : [subGridHelper.material];
  for (const m of subMats) {
    m.transparent = true;
    m.opacity = 0.24;
    disposables.push(m);
  }
  disposables.push(subGridHelper.geometry);
  group.add(subGridHelper);

  // 4b. Bright Architectural CAD Dark-Slate Grid for "1. BUILDER" Daylight Studio
  const studioGridHelper = new THREE.GridHelper(
    gridSize,
    gridSize,
    STUDIO_DAYLIGHT_GRID_PRIMARY_HEX,
    STUDIO_DAYLIGHT_GRID_SECONDARY_HEX
  );
  studioGridHelper.position.set(0.5, 0.012, 0.5);
  const studioGridMats = Array.isArray(studioGridHelper.material)
    ? studioGridHelper.material
    : [studioGridHelper.material];
  for (const m of studioGridMats) {
    m.transparent = true;
    m.opacity = 0.44;
    disposables.push(m);
  }
  studioGridHelper.visible = false;
  disposables.push(studioGridHelper.geometry);
  group.add(studioGridHelper);

  const studioSubGridHelper = new THREE.GridHelper(
    gridSize,
    majorDivisions,
    STUDIO_DAYLIGHT_SUBGRID_PRIMARY_HEX,
    STUDIO_DAYLIGHT_SUBGRID_SECONDARY_HEX
  );
  studioSubGridHelper.position.set(0.5, 0.017, 0.5);
  const studioSubMats = Array.isArray(studioSubGridHelper.material)
    ? studioSubGridHelper.material
    : [studioSubGridHelper.material];
  for (const m of studioSubMats) {
    m.transparent = true;
    m.opacity = 0.52;
    disposables.push(m);
  }
  studioSubGridHelper.visible = false;
  disposables.push(studioSubGridHelper.geometry);
  group.add(studioSubGridHelper);

  const syncGridMode = () => {
    gridHelper.visible = gridVisible && !studioDaylightActive;
    subGridHelper.visible = gridVisible && !studioDaylightActive;
    studioGridHelper.visible = gridVisible && studioDaylightActive;
    studioSubGridHelper.visible = gridVisible && studioDaylightActive;
    if (studioDaylightActive) {
      const floorOpacity = studioTexturedFloorActive ? 0.22 : 0.44;
      const subOpacity = studioTexturedFloorActive ? 0.28 : 0.52;
      for (const m of studioGridMats) m.opacity = floorOpacity;
      for (const m of studioSubMats) m.opacity = subOpacity;
    }
  };

  const syncOutdoorVisibility = () => {
    if (studioDaylightActive) {
      wallsGroup.visible = false;
      starPoints.visible = false;
      return;
    }
    const floorPreset = getArenaFloorPreset(activeFloorId);
    const skyMood = getArenaSkyMood(activeSkyId);
    const isOutdoor = surroundingActive || floorPreset.outdoor || !skyMood.showIndoorWalls;
    wallsGroup.visible = !isOutdoor;
    wallMat.color.setHex(skyMood.wallColorHex);
    starPoints.visible = isOutdoor;
    const brightFloor = floorPreset.id === 'snow_ice' || floorPreset.id === 'desert_sand';
    for (const m of gridMats) m.opacity = brightFloor ? 0.22 : 0.34;
    for (const m of subMats) m.opacity = brightFloor ? 0.16 : 0.24;
  };

  syncOutdoorVisibility();
  syncGridMode();
  isWaterAnimated = Boolean(initPreset.animatedWater);

  return {
    group,
    floorTarget: floorMesh,
    gridHelper,
    subGridHelper,
    setGridVisible(visible: boolean) {
      gridVisible = visible;
      syncGridMode();
    },
    setStudioDaylightMode(enabled: boolean, showTexturedFloor = false) {
      const nextTextured = enabled && showTexturedFloor;
      if (studioDaylightActive === enabled && studioTexturedFloorActive === nextTextured) return;
      studioDaylightActive = enabled;
      studioTexturedFloorActive = nextTextured;
      if (enabled && !nextTextured) {
        floorMat.map = null;
        floorMat.roughnessMap = null;
        floorMat.bumpMap = null;
        floorMat.color.setHex(STUDIO_DAYLIGHT_FLOOR_HEX);
        floorMat.roughness = 0.88;
        floorMat.metalness = 0.04;
        floorMat.envMapIntensity = 0.45;
        floorMat.needsUpdate = true;
        isWaterAnimated = false;
      } else {
        const preset = getArenaFloorPreset(activeFloorId);
        const tex = getOrCreateFloorTextures(activeFloorId);
        floorMat.color.setHex(0xffffff);
        floorMat.map = tex.map;
        floorMat.roughnessMap = tex.roughnessMap;
        floorMat.bumpMap = tex.bumpMap;
        floorMat.bumpScale = preset.bumpScale;
        floorMat.roughness = preset.roughness;
        floorMat.metalness = preset.metalness;
        floorMat.envMapIntensity = preset.envMapIntensity;
        floorMat.needsUpdate = true;
        isWaterAnimated = Boolean(preset.animatedWater);
      }
      syncOutdoorVisibility();
      syncGridMode();
    },
    applyFloorPreset(presetId: ArenaFloorId) {
      activeFloorId = presetId;
      if (studioDaylightActive && !studioTexturedFloorActive) {
        return;
      }
      const preset = getArenaFloorPreset(presetId);
      const tex = getOrCreateFloorTextures(presetId);
      floorMat.color.setHex(0xffffff);
      floorMat.map = tex.map;
      floorMat.roughnessMap = tex.roughnessMap;
      floorMat.bumpMap = tex.bumpMap;
      floorMat.bumpScale = preset.bumpScale;
      floorMat.roughness = preset.roughness;
      floorMat.metalness = preset.metalness;
      floorMat.envMapIntensity = preset.envMapIntensity;
      floorMat.needsUpdate = true;
      isWaterAnimated = Boolean(preset.animatedWater);
      if (!isWaterAnimated) {
        tex.map.offset.set(0, 0);
        tex.bumpMap.offset.set(0, 0);
        tex.roughnessMap.offset.set(0, 0);
      }
      syncOutdoorVisibility();
    },
    applySkyMood(moodId: ArenaSkyMoodId) {
      activeSkyId = moodId;
      syncOutdoorVisibility();
    },
    setHasSurrounding(active: boolean) {
      if (surroundingActive === active) return;
      surroundingActive = active;
      syncOutdoorVisibility();
    },
    update(time: number) {
      if ((studioDaylightActive && !studioTexturedFloorActive) || !isWaterAnimated) return;
      const tex = texCache.get('water_mirror');
      if (!tex) return;
      const ox = (time * 0.018) % 1;
      const oy = Math.sin(time * 0.22) * 0.04 + ((time * 0.011) % 1);
      tex.map.offset.set(ox, oy);
      tex.bumpMap.offset.set(-ox * 0.85, oy * 1.15);
      tex.roughnessMap.offset.set(ox * 0.6, -oy * 0.7);
    },
    dispose() {
      for (const tex of texCache.values()) {
        tex.map.dispose();
        tex.roughnessMap.dispose();
        tex.bumpMap.dispose();
      }
      texCache.clear();
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
