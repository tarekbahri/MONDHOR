import {
  getArenaSkyMood,
  type AppMode,
  type ArenaFloorId,
  type ArenaSkyMoodId,
} from '../types/stage';

export type SceneLightingMode = 'studio_daylight' | 'fx_setup_night' | 'live_night';

export const STUDIO_DAYLIGHT_BG_HEX = 0xe8edf3;
export const STUDIO_DAYLIGHT_FOG_HEX = 0xe8edf3;
export const STUDIO_DAYLIGHT_FLOOR_HEX = 0xf1f5f9;
export const STUDIO_DAYLIGHT_GRID_PRIMARY_HEX = 0x475569;
export const STUDIO_DAYLIGHT_GRID_SECONDARY_HEX = 0x94a3b8;
export const STUDIO_DAYLIGHT_SUBGRID_PRIMARY_HEX = 0x334155;
export const STUDIO_DAYLIGHT_SUBGRID_SECONDARY_HEX = 0x64748b;

export interface ResolvedSceneLightingConfig {
  lightingMode: SceneLightingMode;
  isDaylightStudio: boolean;
  isFxSetup: boolean;
  isWorkLightActive: boolean;
  bgHex: number;
  fogHex: number;
  fogDensity: number;
  hemiIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  keyIntensity: number;
  keyColorHex: number;
  fillIntensity: number;
  fillColorHex: number;
  shadowKeyIntensity: number;
  environmentIntensity: number;
  allowStudioShadows: boolean;
  useTexturedFloorInStudio: boolean;
}

export interface SceneLightingInputs {
  mode: AppMode;
  displayPureMode: boolean;
  masterPower: boolean;
  workLightEnabled: boolean;
  hazeDensity: number;
  floorPreset: ArenaFloorId;
  skyMood: ArenaSkyMoodId;
  builderFloorMode?: 'cad_grid' | 'venue_floor';
}

/**
 * Resolves scene environment & lighting configuration:
 * - "1. BUILDER" (when not in Stage Display Mirror / pure live override):
 *   Clean bright architectural daylight CAD studio (#e8edf3 sky, matte #f1f5f9 ground or selected textured Venue Floor when builderFloorMode === 'venue_floor', crisp directional shadows).
 * - "2. FX & RIG SETUP":
 *   Pitch-black night calibration mode with subtle fixture readability so beams, lasers, and LED walls pop immediately.
 * - "3. LIVE CONSOLE" / Stage Display Mode:
 *   Full concert show night mode driven by selected sky mood, haze, and DMX master output.
 */
export function resolveSceneLightingConfig(
  inputs: SceneLightingInputs
): ResolvedSceneLightingConfig {
  const {
    mode,
    displayPureMode,
    masterPower,
    workLightEnabled,
    hazeDensity,
    skyMood,
    builderFloorMode = 'cad_grid',
  } = inputs;

  const activeSkyMood = getArenaSkyMood(skyMood);
  const inFxSetup = !displayPureMode && mode === 'fx_setup';
  const inBuilderStudio = !displayPureMode && mode === 'builder';

  if (inBuilderStudio) {
    const showTexturedFloor = builderFloorMode === 'venue_floor';
    return {
      lightingMode: 'studio_daylight',
      isDaylightStudio: true,
      isFxSetup: false,
      isWorkLightActive: true,
      bgHex: STUDIO_DAYLIGHT_BG_HEX,
      fogHex: STUDIO_DAYLIGHT_FOG_HEX,
      fogDensity: showTexturedFloor ? 0.00095 : 0.00115,
      hemiIntensity: showTexturedFloor ? 1.45 : 1.35,
      hemiSkyHex: 0xffffff,
      hemiGroundHex: 0x94a3b8,
      keyIntensity: showTexturedFloor ? 0.72 : 0.65,
      keyColorHex: 0xfffdf8,
      fillIntensity: 0.72,
      fillColorHex: 0xdbeafe,
      shadowKeyIntensity: showTexturedFloor ? 1.95 : 1.85,
      environmentIntensity: 1.05,
      allowStudioShadows: true,
      useTexturedFloorInStudio: showTexturedFloor,
    };
  }

  if (inFxSetup) {
    const useNightBg = skyMood === 'night' ? activeSkyMood.workLightBgHex : activeSkyMood.bgHex;
    const workInt = masterPower ? 0.28 : 0.56;
    return {
      lightingMode: 'fx_setup_night',
      isDaylightStudio: false,
      isFxSetup: true,
      isWorkLightActive: true,
      bgHex: useNightBg,
      fogHex: skyMood === 'night' ? activeSkyMood.workLightBgHex : activeSkyMood.fogHex,
      fogDensity: activeSkyMood.fogBaseDensity * 0.45 + hazeDensity * 0.0045,
      hemiIntensity: Math.max(activeSkyMood.ambientIntensity, 0.24),
      hemiSkyHex: activeSkyMood.ambientSkyHex,
      hemiGroundHex: activeSkyMood.ambientGroundHex,
      keyIntensity: workInt * 0.9,
      keyColorHex: 0xe2e8f0,
      fillIntensity: 0,
      fillColorHex: 0xdbeafe,
      shadowKeyIntensity: 0,
      environmentIntensity: Math.max(0.44, workInt * 1.05),
      allowStudioShadows: false,
      useTexturedFloorInStudio: false,
    };
  }

  // "3. LIVE CONSOLE" or Stage Display Mode
  const liveWorkBoost = !displayPureMode && !masterPower && workLightEnabled;
  return {
    lightingMode: 'live_night',
    isDaylightStudio: false,
    isFxSetup: false,
    isWorkLightActive: liveWorkBoost,
    bgHex:
      liveWorkBoost && skyMood === 'night'
        ? activeSkyMood.workLightBgHex
        : activeSkyMood.bgHex,
    fogHex:
      liveWorkBoost && skyMood === 'night'
        ? activeSkyMood.workLightBgHex
        : activeSkyMood.fogHex,
    fogDensity: activeSkyMood.fogBaseDensity * 0.45 + hazeDensity * 0.0045,
    hemiIntensity:
      skyMood === 'night'
        ? Math.max(activeSkyMood.ambientIntensity, 0.14)
        : Math.max(activeSkyMood.ambientIntensity, 0.36),
    hemiSkyHex: activeSkyMood.ambientSkyHex,
    hemiGroundHex: activeSkyMood.ambientGroundHex,
    keyIntensity: liveWorkBoost ? 0.5 : 0,
    keyColorHex: 0xe2e8f0,
    fillIntensity: 0,
    fillColorHex: 0xdbeafe,
    shadowKeyIntensity: masterPower ? 0.55 : 0,
    environmentIntensity: masterPower ? 0.30 : 0.18,
    allowStudioShadows: false,
    useTexturedFloorInStudio: false,
  };
}
