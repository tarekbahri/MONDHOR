import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  Film,
  Flame,
  FlipHorizontal,
  FlipVertical,
  GripHorizontal,
  Hash,
  Lightbulb,
  Monitor,
  Move,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Tv,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { LED_MEDIA_FILE_ACCEPT, formatMediaFileSize } from '../utils/ledMediaHelpers';
import {
  CATALOG_ITEMS,
  FIREWORK_STYLE_OPTIONS,
  createDefaultCalibration,
  isCalibratableType,
  isProLaserType,
  type BlockType,
  type ConsoleState,
  type CueSnapshot,
  type FireworkStyleId,
  type FixtureCalibration,
  type LaserPattern,
  type LedMediaState,
  type LedWallConfig,
  type PieceFxConfig,
  type PieceLightMode,
  type PiecePyroMode,
  type VjStreamStatus,
  type VoxelBlock,
} from '../types/stage';
import { resolveEffectiveCalibration } from '../stage/calibration';
import { resolvePieceFxConfig } from '../stage/fxResolver';
import { extractStageTimecodeTracks } from '../utils/timecodeEngine';
import {
  FX_QUICK_GROUPS,
  FX_SIMPLE_TABS,
  beamThicknessToAngleDeg,
  clampFloatingWindowPosition,
  computeAlignmentPatchForBlocks,
  computeAutoPatchUpdates,
  computeDmxPatchMap,
  computeGroupCounts,
  countFireworkLaunchers,
  filterBlocksByFxTab,
  formatDmxAddress,
  getCenteredFloatingPosition,
  getFxSimpleTabForType,
  panOffsetToDegrees,
  tiltOffsetToDegrees,
  type FloatingWindowPosition,
  type FxSimpleTab,
  type RigAlignmentPreset,
} from '../stage/fxSetupHelpers';

import type { AppLanguage } from '../i18n/translations';

const CATALOG_SHORT_LABEL_MAP = new Map<BlockType, string>(
  CATALOG_ITEMS.map((c) => [c.type, c.shortLabel])
);

const FRIENDLY_GEAR_LABELS_BY_LANG: Record<AppLanguage, Partial<Record<BlockType, string>>> = {
  en: {
    kvant_spectrum: 'Spectrum Laser',
    beambar_10r: 'BeamBar Laser',
    ivl_photon: 'IVL Curtain',
    kvant_architect: 'Sky Laser',
    kvant_logolas: 'Logo Laser',
    tarm_20: 'tarm 20 Laser',
    pl_10000: 'PL-10000 Laser',
    skywriter_m20: 'Skywriter Laser',
    scorpion_dual: 'Scorpion Laser',
    circular_halo_360: 'Halo 360° Laser',
    ds_1000rgb: 'DS-1000 Laser',
    beam_mover: 'Moving Beam',
    wash_mover: 'Wash Light',
    blinder: 'Stage Blinder',
    kinetic_truss_tri: 'Kinetic LED Tri Pod',
    gyro_orb_mover: 'GyroSphere Ring Mover',
    led_wall: 'LED Screen',
  },
  fr: {
    kvant_spectrum: 'Laser Spectrum',
    beambar_10r: 'Barre BeamBar',
    ivl_photon: 'Rideau IVL',
    kvant_architect: 'Laser Ciel',
    kvant_logolas: 'Laser Logo',
    tarm_20: 'Laser tarm 20',
    pl_10000: 'Laser PL-10000',
    skywriter_m20: 'Laser Skywriter',
    scorpion_dual: 'Laser Scorpion',
    circular_halo_360: 'Lustre Laser Halo 360°',
    ds_1000rgb: 'Laser DS-1000',
    beam_mover: 'Lyre Beam',
    wash_mover: 'Projecteur Wash',
    blinder: 'Blinder Scène',
    kinetic_truss_tri: 'Pod Triangle Cinétique',
    gyro_orb_mover: 'Lyre GyroSphère 360°',
    led_wall: 'Écran LED',
  },
  de: {
    kvant_spectrum: 'Spectrum-Laser',
    beambar_10r: 'BeamBar-Laser',
    ivl_photon: 'IVL-Vorhang',
    kvant_architect: 'Sky-Laser',
    kvant_logolas: 'Logo-Laser',
    tarm_20: 'tarm 20 Laser',
    pl_10000: 'PL-10000 Laser',
    skywriter_m20: 'Skywriter-Laser',
    scorpion_dual: 'Scorpion-Laser',
    circular_halo_360: '360° Laser-Halo',
    ds_1000rgb: 'DS-1000 Laser',
    beam_mover: 'Beam Moving Head',
    wash_mover: 'Wash-Scheinwerfer',
    blinder: 'Bühnen-Blinder',
    kinetic_truss_tri: 'Kinetisches LED-Dreieck',
    gyro_orb_mover: 'GyroSphere Moving Head',
    led_wall: 'LED-Wand',
  },
  ar: {
    kvant_spectrum: 'ليزر Spectrum',
    beambar_10r: 'شريط BeamBar',
    ivl_photon: 'ستارة IVL',
    kvant_architect: 'ليزر السماء',
    kvant_logolas: 'ليزر الشعار',
    tarm_20: 'ليزر tarm 20',
    pl_10000: 'ليزر PL-10000',
    skywriter_m20: 'ليزر Skywriter',
    scorpion_dual: 'ليزر Scorpion',
    circular_halo_360: 'هالة ليزر 360°',
    ds_1000rgb: 'ليزر DS-1000',
    beam_mover: 'كشاف Beam متحرك',
    wash_mover: 'إضاءة Wash',
    blinder: 'بلايندر المسرح',
    kinetic_truss_tri: 'مثلث LED حركي',
    gyro_orb_mover: 'حلقة GyroSphere 360°',
    led_wall: 'شاشة LED',
  },
};

function getFriendlyGearLabel(type: BlockType, language: AppLanguage): string {
  return (
    FRIENDLY_GEAR_LABELS_BY_LANG[language]?.[type] ??
    FRIENDLY_GEAR_LABELS_BY_LANG.en[type] ??
    CATALOG_SHORT_LABEL_MAP.get(type) ??
    type
  );
}

function getDefaultTypeForTab(tab: FxSimpleTab): BlockType {
  if (tab === 'lasers') return 'kvant_spectrum';
  if (tab === 'led') return 'led_wall';
  if (tab === 'pyro') return 'pyro_mortar_rack';
  return 'beam_mover';
}

const PIECE_LASER_MODES: Array<{ id: LaserPattern | 'inherit'; label: string }> = [
  { id: 'single_beam', label: 'Laser Gun' },
  { id: 'sine_wave_sheet', label: 'Flatwave' },
  { id: 'fan', label: 'Flat Fan' },
  { id: 'liquid_sky', label: 'Liquid Sky' },
  { id: 'tunnel', label: '3D Tunnel' },
  { id: 'x_beams', label: 'X-Beams' },
  { id: 'double_helix', label: 'Helix' },
  { id: 'kaleidoscope', label: 'Kaleidoscope' },
  { id: 'sky_pillars', label: 'Sky Pillars' },
  { id: 'blackout', label: 'Off / Blackout' },
  { id: 'inherit', label: 'Console' },
];

const PIECE_LIGHT_MODES: Array<{ id: PieceLightMode; label: string }> = [
  { id: 'beam', label: 'Beam' },
  { id: 'wash', label: 'Wash' },
  { id: 'strobe', label: 'Strobe' },
  { id: 'blinder', label: 'Blinder' },
  { id: 'sweep', label: 'Sweep' },
  { id: 'circle', label: 'Circle' },
  { id: 'off', label: 'Off' },
  { id: 'inherit', label: 'Console' },
];

const PIECE_PYRO_MODES: Array<{ id: PiecePyroMode; label: string }> = [
  { id: 'active', label: 'Fire / Active' },
  { id: 'pulse', label: 'Beat Pulse' },
  { id: 'off', label: 'Off' },
  { id: 'inherit', label: 'Console' },
];

const PIECE_COLOR_SWATCHES: Array<{ hex: string; label: string }> = [
  { hex: '#00f0ff', label: 'Cyan' },
  { hex: '#ff1e42', label: 'Red' },
  { hex: '#10ff70', label: 'Green' },
  { hex: '#a855f7', label: 'UV' },
  { hex: '#fbbf24', label: 'Gold' },
  { hex: '#3b82f6', label: 'Blue' },
  { hex: '#ec4899', label: 'Pink' },
  { hex: '#ffffff', label: 'White' },
];

interface HardwareSliderProps {
  label: string;
  badgeText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  accent?: 'cyan' | 'amber' | 'violet' | 'rose';
  bipolar?: boolean;
  ariaLabel: string;
  onChange: (value: number) => void;
}

const SLIDER_ACCENT_STYLES: Record<
  NonNullable<HardwareSliderProps['accent']>,
  { fill: string; badge: string; thumb: string }
> = {
  cyan: {
    fill: 'from-sky-500 to-sky-600',
    badge: 'text-sky-800 border-sky-200 bg-sky-50',
    thumb: 'bg-white border-sky-600 shadow-sm',
  },
  amber: {
    fill: 'from-amber-400 to-amber-500',
    badge: 'text-amber-800 border-amber-200 bg-amber-50',
    thumb: 'bg-white border-amber-600 shadow-sm',
  },
  violet: {
    fill: 'from-violet-500 to-violet-600',
    badge: 'text-violet-800 border-violet-200 bg-violet-50',
    thumb: 'bg-white border-violet-600 shadow-sm',
  },
  rose: {
    fill: 'from-rose-500 to-rose-600',
    badge: 'text-rose-800 border-rose-200 bg-rose-50',
    thumb: 'bg-white border-rose-600 shadow-sm',
  },
};

const TICK_INDICES = [0, 1, 2, 3, 4, 5, 6, 7, 8];

const HardwareSlider: React.FC<HardwareSliderProps> = ({
  label,
  badgeText,
  value,
  min,
  max,
  step,
  accent = 'cyan',
  bipolar = false,
  ariaLabel,
  onChange,
}) => {
  const styles = SLIDER_ACCENT_STYLES[accent];
  const span = Math.max(0.0001, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));

  const fillStyle: React.CSSProperties = bipolar
    ? pct >= 50
      ? { left: '50%', width: `${pct - 50}%` }
      : { left: `${pct}%`, width: `${50 - pct}%` }
    : { left: '0%', width: `${pct}%` };

  return (
    <div className="flex flex-col gap-1 select-none">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] font-semibold text-slate-700 tracking-wide truncate">
          {label}
        </span>
        <span
          className={`px-1.5 py-0.5 rounded border font-mono-tabular text-[10px] font-bold leading-none whitespace-nowrap ${styles.badge}`}
        >
          {badgeText}
        </span>
      </div>

      <div className="relative h-6 rounded-lg bg-slate-100 border border-slate-200 shadow-inner overflow-hidden flex items-center px-1.5">
        {/* Tick marks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-2 bottom-0.5 flex items-end justify-between opacity-35"
        >
          {TICK_INDICES.map((idx) => (
            <span
              key={idx}
              className={`w-px bg-slate-400 ${idx === 4 ? 'h-2 opacity-90' : 'h-1'}`}
            />
          ))}
        </div>

        {/* Center-zero marker for bipolar pan/tilt */}
        {bipolar && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1 bottom-1 w-px bg-slate-400/60"
          />
        )}

        {/* Track groove */}
        <div className="pointer-events-none relative w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
          <div
            className={`absolute top-0 bottom-0 rounded-full bg-gradient-to-r transition-[left,width] duration-75 ${styles.fill}`}
            style={fillStyle}
          />
        </div>

        {/* Illuminated fader cap thumb */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-4 rounded-sm border-2 transition-[left] duration-75 ${styles.thumb}`}
          style={{ left: `calc(${pct}% * 0.92 + 4%)` }}
        />

        {/* Accessible native input overlay */}
        <input
          type="range"
          aria-label={ariaLabel}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
        />
      </div>
    </div>
  );
};

interface FxRigSetupOverlayProps {
  blocks: VoxelBlock[];
  selectedFxBlockId: string | null;
  selectedFxModelType: BlockType;
  consoleState: ConsoleState;
  ledConfig: LedWallConfig;
  ledMediaState: LedMediaState;
  vjStreamStatus: VjStreamStatus;
  vjStreamCode: string;
  vjStreamError: string | null;
  onSelectFxBlock: (id: string | null) => void;
  onSelectFxModelType: (type: BlockType) => void;
  onUpdateBlockCalibration: (blockId: string, patch: Partial<FixtureCalibration>) => void;
  onUpdateBlockFxConfig?: (blockId: string, patch: Partial<PieceFxConfig> | undefined) => void;
  onBatchUpdateBlockCalibrations?: (updates: Record<string, Partial<FixtureCalibration>>) => void;
  onUpdateModelCalibration: (type: BlockType, patch: Partial<FixtureCalibration>) => void;
  onChangeConsole: (patch: Partial<ConsoleState>) => void;
  onChangeLedConfig: (patch: Partial<LedWallConfig>) => void;
  onUploadLedMedia: (file: File) => void;
  onClearLedMedia?: () => void;
  onConnectVjStream: (code: string) => void;
  onDisconnectVjStream: () => void;
  onSaveCue: (slotId: number, name: string) => void;
  onLoadCue: (cue: CueSnapshot) => void;
  onClearCue: (slotId: number) => void;
  onAddBackstageMortars?: (andFire?: boolean) => void;
  onFireFireworks?: () => void;
  onJumpToFireworksCatalog?: () => void;
}

const ALIGNMENT_PRESETS: Array<{ id: RigAlignmentPreset; icon: string }> = [
  { id: 'parallel', icon: '‖' },
  { id: 'fan_out', icon: '⋁' },
  { id: 'cross_aim', icon: '✕' },
  { id: 'center_focus', icon: '◎' },
];

const FxRigSetupOverlayInner: React.FC<FxRigSetupOverlayProps> = ({
  blocks,
  selectedFxBlockId,
  selectedFxModelType,
  consoleState,
  ledConfig,
  ledMediaState,
  onSelectFxBlock,
  onSelectFxModelType,
  onUpdateBlockCalibration,
  onUpdateBlockFxConfig,
  onBatchUpdateBlockCalibrations,
  onUpdateModelCalibration,
  onChangeConsole,
  onChangeLedConfig,
  onUploadLedMedia,
  onClearLedMedia,
  onAddBackstageMortars,
  onFireFireworks,
  onJumpToFireworksCatalog,
}) => {
  const { language, t } = useI18n();
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLElement | null>(null);
  const [drawerCollapsed, setDrawerCollapsed] = useState<boolean>(false);
  const [isDraggingWindow, setIsDraggingWindow] = useState<boolean>(false);
  const [windowPos, setWindowPos] = useState<FloatingWindowPosition>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 360 };
    const w = Math.min(470, window.innerWidth * 0.94);
    const h = 340;
    return clampFloatingWindowPosition({
      x: Math.round((window.innerWidth - w) / 2),
      y: Math.max(92, window.innerHeight - h - 18),
      width: w,
      height: h,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
  });

  useEffect(() => {
    const onResize = () => {
      const rect = panelRef.current?.getBoundingClientRect();
      const w = rect?.width ?? Math.min(470, window.innerWidth * 0.94);
      const h = rect?.height ?? 320;
      setWindowPos((prev) =>
        clampFloatingWindowPosition({
          x: prev.x,
          y: prev.y,
          width: w,
          height: h,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        })
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const handleStartWindowDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, select')) return;
    e.preventDefault();
    const rect = panelRef.current?.getBoundingClientRect();
    const w = rect?.width ?? Math.min(470, window.innerWidth * 0.94);
    const h = rect?.height ?? 320;
    const startX = e.clientX;
    const startY = e.clientY;
    const origPos = windowPos;
    setIsDraggingWindow(true);

    const onMove = (mv: PointerEvent) => {
      const dx = mv.clientX - startX;
      const dy = mv.clientY - startY;
      setWindowPos(
        clampFloatingWindowPosition({
          x: origPos.x + dx,
          y: origPos.y + dy,
          width: w,
          height: h,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        })
      );
    };
    const onUp = () => {
      setIsDraggingWindow(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleCenterWindow = () => {
    const rect = panelRef.current?.getBoundingClientRect();
    const w = rect?.width ?? Math.min(470, window.innerWidth * 0.94);
    const h = rect?.height ?? 320;
    setWindowPos(
      getCenteredFloatingPosition({
        width: w,
        height: h,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      })
    );
  };

  const fxTabLabels: Record<FxSimpleTab, string> = {
    lasers: t.fxTabLasers,
    lights: t.fxTabLights,
    led: t.fxTabLed,
    pyro: 'Fireworks & Pyro',
  };

  const alignLabels: Record<RigAlignmentPreset, string> = {
    parallel: t.alignParallel,
    fan_out: t.alignFanOut,
    cross_aim: t.alignCrossAim,
    center_focus: t.alignCenterFocus,
  };

  const calibratableBlocks = useMemo(
    () => blocks.filter((b) => isCalibratableType(b.type)),
    [blocks]
  );

  const mortarCount = useMemo(() => countFireworkLaunchers(blocks), [blocks]);

  const selectedBlock = useMemo(
    () => calibratableBlocks.find((b) => b.id === selectedFxBlockId) ?? null,
    [calibratableBlocks, selectedFxBlockId]
  );

  const [activeTab, setActiveTab] = useState<FxSimpleTab>(() =>
    getFxSimpleTabForType(selectedBlock?.type ?? selectedFxModelType)
  );

  useEffect(() => {
    if (selectedBlock) {
      setActiveTab(getFxSimpleTabForType(selectedBlock.type));
      setDrawerCollapsed(false);
    }
  }, [selectedBlock]);

  const tabBlocks = useMemo(
    () => filterBlocksByFxTab(blocks, activeTab),
    [blocks, activeTab]
  );

  const stageUnitTracks = useMemo(
    () => extractStageTimecodeTracks(blocks, false),
    [blocks]
  );

  const unitTracksForTab = useMemo(() => {
    const wantedCat =
      activeTab === 'lasers'
        ? 'laser'
        : activeTab === 'led'
        ? 'led'
        : activeTab === 'pyro'
        ? 'pyro'
        : 'light';
    return stageUnitTracks.filter((ut) => ut.fxCategory === wantedCat);
  }, [stageUnitTracks, activeTab]);

  const selectedUnitTrack = useMemo(
    () => (selectedBlock ? stageUnitTracks.find((ut) => ut.blockId === selectedBlock.id) ?? null : null),
    [stageUnitTracks, selectedBlock]
  );

  const selectedPieceFx = useMemo(
    () => (selectedBlock ? resolvePieceFxConfig(selectedBlock, consoleState) : null),
    [selectedBlock, consoleState]
  );

  const tabModelGroups = useMemo(() => {
    const counts = new Map<BlockType, number>();
    for (const b of tabBlocks) {
      counts.set(b.type, (counts.get(b.type) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([type, count]) => ({
      type,
      count,
      label: getFriendlyGearLabel(type, language),
    }));
  }, [tabBlocks, language]);

  const activeGearType: BlockType = useMemo(() => {
    if (selectedBlock) return selectedBlock.type;
    if (
      getFxSimpleTabForType(selectedFxModelType) === activeTab &&
      tabModelGroups.some((g) => g.type === selectedFxModelType)
    ) {
      return selectedFxModelType;
    }
    if (tabModelGroups.length > 0) {
      return tabModelGroups[0].type;
    }
    return getDefaultTypeForTab(activeTab);
  }, [selectedBlock, selectedFxModelType, activeTab, tabModelGroups]);

  const activeCal: FixtureCalibration = useMemo(() => {
    if (selectedBlock) {
      return resolveEffectiveCalibration(selectedBlock, consoleState);
    }
    const base = createDefaultCalibration(activeGearType);
    const modelPatch = consoleState.modelCalibrations?.[activeGearType];
    return {
      ...base,
      ...(modelPatch ?? {}),
    };
  }, [selectedBlock, activeGearType, consoleState]);

  const dmxPatchMap = useMemo(() => computeDmxPatchMap(blocks), [blocks]);

  const activeDmxAddress = useMemo(() => {
    if (selectedBlock) {
      if (selectedBlock.calibration?.dmxUniverse && selectedBlock.calibration?.dmxChannel) {
        return formatDmxAddress(
          selectedBlock.calibration.dmxUniverse,
          selectedBlock.calibration.dmxChannel
        );
      }
      return dmxPatchMap.get(selectedBlock.id)?.formatted ?? formatDmxAddress(1, 1);
    }
    const firstMatch = tabBlocks.find((b) => b.type === activeGearType) ?? tabBlocks[0];
    if (firstMatch) {
      return dmxPatchMap.get(firstMatch.id)?.formatted ?? formatDmxAddress(1, 1);
    }
    return formatDmxAddress(1, 1);
  }, [selectedBlock, tabBlocks, activeGearType, dmxPatchMap]);

  const groupCounts = useMemo(
    () => computeGroupCounts(calibratableBlocks, consoleState.modelCalibrations),
    [calibratableBlocks, consoleState.modelCalibrations]
  );

  const updateCal = (patch: Partial<FixtureCalibration>) => {
    if (selectedBlock) {
      onUpdateBlockCalibration(selectedBlock.id, patch);
    } else {
      onUpdateModelCalibration(activeGearType, patch);
    }
  };

  const handleSelectTopTab = (tab: FxSimpleTab) => {
    setActiveTab(tab);
    onSelectFxBlock(null);
    const matching = filterBlocksByFxTab(blocks, tab);
    onSelectFxModelType(matching[0]?.type ?? getDefaultTypeForTab(tab));
  };

  const handleApplyAlignment = (preset: RigAlignmentPreset) => {
    const patches = computeAlignmentPatchForBlocks(blocks, activeTab, preset);
    if (patches.length > 0 && onBatchUpdateBlockCalibrations) {
      const updateRecord: Record<string, Partial<FixtureCalibration>> = {};
      for (const p of patches) {
        updateRecord[p.id] = { panOffset: p.panOffset, tiltOffset: p.tiltOffset };
      }
      onBatchUpdateBlockCalibrations(updateRecord);
    } else {
      updateCal({ panOffset: 0, tiltOffset: 0 });
    }
  };

  const handleAutoPatch = () => {
    const autoUpdates = computeAutoPatchUpdates(blocks);
    if (autoUpdates.length === 0 || !onBatchUpdateBlockCalibrations) return;
    const updateRecord: Record<string, Partial<FixtureCalibration>> = {};
    for (const u of autoUpdates) {
      updateRecord[u.id] = { dmxUniverse: u.dmxUniverse, dmxChannel: u.dmxChannel };
    }
    onBatchUpdateBlockCalibrations(updateRecord);
  };

  const handleResetAim = () => {
    updateCal({
      panOffset: 0,
      tiltOffset: 0,
      beamThickness: 1.0,
      invertPan: false,
      invertTilt: false,
    });
  };

  const handleMediaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onUploadLedMedia(file);
    e.target.value = '';
  };

  const activeGearLabel = getFriendlyGearLabel(activeGearType, language);
  const showLedOrLogoExtras =
    activeTab === 'led' ||
    activeGearType === 'led_wall' ||
    activeGearType === 'kvant_logolas';
  const isVideoPlaying = ledConfig.videoPlaying ?? true;
  const isUnifiedWall = (ledConfig.mappingMode ?? 'unified') === 'unified';

  const panDeg = panOffsetToDegrees(activeCal.panOffset);
  const tiltDeg = tiltOffsetToDegrees(activeCal.tiltOffset);
  const beamAngleDeg = beamThicknessToAngleDeg(activeCal.beamThickness);
  const safetyEnabled = Boolean(consoleState.laserSafetyEnabled);
  const safetyHeight = Math.max(0.5, Math.min(5.0, consoleState.laserSafetyHeight ?? 1.8));
  const mirrorEnabled = Boolean(consoleState.mirrorRigEditing);

  return (
    <>
      <input
        ref={mediaInputRef}
        type="file"
        accept={LED_MEDIA_FILE_ACCEPT}
        onChange={handleMediaChange}
        className="hidden"
        aria-label="Upload Video or Image for LED Screen"
      />

      {/* CLEAN TOP HUD: Offset right of top-left 📷/⚙️ icon stack */}
      <div className="pointer-events-none absolute left-13 sm:left-14 right-2 sm:right-3 top-2 z-20 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2 min-w-0">
          {/* Left: Category Tabs + Sleek Unit-Selection Hint */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 min-w-0">
            <div
              className="flex items-center gap-1 p-1 rounded-xl bg-white/95 border border-slate-200 shadow-[0_8px_24px_rgba(15,23,42,0.16)] max-w-full overflow-x-auto no-scrollbar"
              role="tablist"
              aria-label="Choose Stage Gear Category"
            >
              {FX_SIMPLE_TABS.map((tab) => {
                const count = filterBlocksByFxTab(blocks, tab.id).length;
                const isActive = activeTab === tab.id;
                const TabIcon =
                  tab.id === 'lasers'
                    ? Sparkles
                    : tab.id === 'led'
                    ? Tv
                    : tab.id === 'pyro'
                    ? Flame
                    : Lightbulb;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectTopTab(tab.id)}
                    className={`px-2 py-1 rounded-lg text-[10.5px] sm:text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors min-h-[28px] shrink-0 ${
                      isActive
                        ? 'bg-violet-600 text-white shadow-sm'
                        : 'text-slate-700 hover:text-slate-950 hover:bg-slate-100'
                    }`}
                  >
                    <TabIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{fxTabLabels[tab.id]}</span>
                    {count > 0 && (
                      <span
                        className={`text-[10px] font-mono-tabular px-1 rounded ${
                          isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Unit Indicator Badge */}
            <div className="px-2.5 h-8 rounded-xl bg-white/95 border border-slate-200 text-[10.5px] sm:text-[11px] text-slate-800 flex items-center gap-1.5 shadow-[0_8px_24px_rgba(15,23,42,0.16)] max-w-full">
              <Crosshair className="w-3.5 h-3.5 text-sky-600 shrink-0" />
              <span className="truncate font-semibold">
                {selectedUnitTrack
                  ? selectedUnitTrack.label
                  : selectedBlock
                  ? `${t.editingBlockBadge}: ${activeGearLabel}`
                  : t.tapFixtureHint}
              </span>
              {selectedBlock && (
                <button
                  type="button"
                  onClick={() => onSelectFxBlock(null)}
                  className="px-1.5 py-0.5 rounded bg-violet-100 hover:bg-violet-200 border border-violet-300 text-[10px] font-bold text-violet-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t.editingAllModelBtn}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: Clickable Per-Unit Stage Fixtures Chips (Select Individual Pieces e.g. Spectrum #1 vs #2) */}
        {unitTracksForTab.length > 0 && (
          <div
            aria-label="Placed Units Selector"
            className="pointer-events-auto flex flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap no-scrollbar max-w-full"
          >
            <button
              type="button"
              onClick={() => onSelectFxBlock(null)}
              className={`px-2 py-1 rounded-lg border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors shadow-sm ${
                !selectedBlock
                  ? 'bg-violet-600 border-violet-700 text-white'
                  : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              All ({unitTracksForTab.length})
            </button>
            {unitTracksForTab.map((ut) => {
              const blk = blocks.find((b) => b.id === ut.blockId);
              const fx = blk ? resolvePieceFxConfig(blk, consoleState) : null;
              const isSelected = selectedBlock?.id === ut.blockId;
              const modeTag =
                fx?.hasOverride && fx.enabled === false
                  ? 'OFF'
                  : fx?.laserPattern && fx.laserPattern !== 'inherit'
                  ? fx.laserPattern === 'single_beam'
                    ? 'Laser Gun'
                    : fx.laserPattern === 'sine_wave_sheet'
                    ? 'Flatwave'
                    : fx.laserPattern.replace(/_/g, ' ')
                  : fx?.lightMode && fx.lightMode !== 'inherit'
                  ? fx.lightMode.toUpperCase()
                  : fx?.pyroMode && fx.pyroMode !== 'inherit'
                  ? fx.pyroMode.toUpperCase()
                  : null;
              return (
                <button
                  key={ut.key}
                  type="button"
                  data-testid={`fx-unit-${ut.blockId}`}
                  onClick={() => onSelectFxBlock(ut.blockId ?? null)}
                  className={`px-2.5 py-1 rounded-lg border text-[10.5px] font-semibold cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors shadow-sm ${
                    isSelected
                      ? 'bg-sky-600 border-sky-700 text-white'
                      : 'bg-white/95 border-slate-200 text-slate-800 hover:border-sky-400 hover:bg-white'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0 border border-black/15"
                    style={{
                      backgroundColor: fx?.enabled === false ? '#64748b' : fx?.color ?? ut.accent,
                    }}
                  />
                  <span>{ut.label}</span>
                  {modeTag && (
                    <span
                      className={`px-1 py-0.5 rounded text-[9px] font-mono-tabular ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-sky-700'
                      }`}
                    >
                      {modeTag}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* COMPACT & FREELY DRAGGABLE COMPUTER DESKTOP FX RIG WINDOW */}
      <section
        ref={panelRef}
        data-testid="fx-rig-floating-window"
        aria-label="Pro Rig Calibration Window"
        style={{ left: `${windowPos.x}px`, top: `${windowPos.y}px` }}
        className={`fixed z-25 w-[min(470px,94vw)] bg-white/98 text-slate-900 border border-slate-200 rounded-xl shadow-[0_18px_48px_rgba(15,23,42,0.24),0_2px_8px_rgba(15,23,42,0.08)] flex flex-col overflow-hidden ${
          isDraggingWindow ? 'ring-2 ring-sky-500/40 select-none' : ''
        }`}
      >
        {/* Draggable Desktop Titlebar + Quick Snap Center & DMX Patch */}
        <div
          data-testid="fx-rig-drag-handle"
          onPointerDown={handleStartWindowDrag}
          title={language === 'ar' ? 'اسحب لتحريك النافذة وسط الشاشة' : 'Drag window anywhere on screen'}
          className="px-2.5 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-1.5 shrink-0 cursor-grab active:cursor-grabbing select-none touch-none"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <GripHorizontal className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="font-display text-xs font-bold text-slate-900 tracking-wide truncate">
              {activeGearLabel}
            </span>

            {/* Pro Hardware DMX Patch Badge */}
            <span
              title={t.dmxPatchLabel}
              className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 font-mono-tabular text-[10px] font-bold text-emerald-800 whitespace-nowrap shrink-0"
            >
              {activeDmxAddress}
            </span>
          </div>

          <div className="flex-1 min-w-[10px] h-5" aria-hidden="true" />

          <div className="flex items-center gap-1 shrink-0">
            {onBatchUpdateBlockCalibrations && calibratableBlocks.length > 0 && (
              <button
                type="button"
                onClick={handleAutoPatch}
                className="px-1.5 py-0.5 rounded bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 text-[10px] font-semibold text-slate-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
              >
                <Hash className="w-2.5 h-2.5 text-emerald-600" />
                <span>{t.autoPatchBtn}</span>
              </button>
            )}
            {/* Snap to Center of Screen */}
            <button
              type="button"
              data-testid="fx-rig-center-btn"
              onClick={handleCenterWindow}
              title={language === 'ar' ? 'توسيط النافذة' : 'Move Window to Screen Center'}
              className="px-1.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-sky-50 hover:border-sky-300 text-[10px] font-semibold text-slate-700 hover:text-sky-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Move className="w-3 h-3 text-sky-600" />
              <span className="hidden sm:inline">{language === 'ar' ? 'وسط' : 'Center'}</span>
            </button>

            {/* Mirror Pan/Tilt Toggle */}
            <button
              type="button"
              onClick={() => onChangeConsole({ mirrorRigEditing: !mirrorEnabled })}
              aria-pressed={mirrorEnabled}
              title={t.mirrorPanTilt}
              className={`px-1.5 py-1 rounded-md border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                mirrorEnabled
                  ? 'bg-sky-600 border-sky-700 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <Compass className="w-3 h-3 shrink-0" />
              <span className="hidden sm:inline">{t.mirrorPanTilt}</span>
            </button>

            {/* Collapse / Expand Toggle */}
            <button
              type="button"
              onClick={() => setDrawerCollapsed((v) => !v)}
              aria-expanded={!drawerCollapsed}
              title={drawerCollapsed ? t.expandDrawer : t.collapseDrawer}
              className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              {drawerCollapsed ? (
                <ChevronUp className="w-3.5 h-3.5 text-sky-600" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-sky-600" />
              )}
              <span>{drawerCollapsed ? t.expandDrawer : t.collapseDrawer}</span>
            </button>
          </div>
        </div>

        {/* Collapsible Compact Controls Body */}
        {!drawerCollapsed && (
          <div className="max-h-[38dvh] overflow-y-auto console-scroll p-2.5 flex flex-col gap-2 bg-white">
            {/* PER-PIECE INDIVIDUAL FUNCTIONS & CAPABILITIES PANEL */}
            {onUpdateBlockFxConfig && (
              selectedBlock && selectedPieceFx ? (
                <div
                  data-testid="per-piece-fx-panel"
                  className="p-2 rounded-lg bg-sky-50/70 border border-sky-200 flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                      <span className="font-display text-[11px] font-bold text-slate-900 truncate">
                        {selectedUnitTrack?.label ?? activeGearLabel}
                      </span>
                      <span className="text-[9.5px] font-mono-tabular px-1.5 py-0.5 rounded bg-white border border-sky-200 text-sky-700 font-semibold">
                        Independent
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid="piece-power-toggle"
                        onClick={() =>
                          onUpdateBlockFxConfig(selectedBlock.id, {
                            enabled: !selectedPieceFx.enabled,
                          })
                        }
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                          selectedPieceFx.enabled
                            ? 'bg-emerald-600 border-emerald-700 text-white'
                            : 'bg-rose-50 border-rose-300 text-rose-700'
                        }`}
                      >
                        {selectedPieceFx.enabled ? 'Unit ON' : 'Unit OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateBlockFxConfig(selectedBlock.id, {
                            chop: !selectedPieceFx.chop,
                          })
                        }
                        className={`px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer ${
                          selectedPieceFx.chop
                            ? 'bg-amber-500 border-amber-600 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        Chop
                      </button>
                      {selectedPieceFx.hasOverride && (
                        <button
                          type="button"
                          onClick={() => onUpdateBlockFxConfig(selectedBlock.id, undefined)}
                          className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Category-Specific Per-Unit Pattern / Function Buttons */}
                  {isProLaserType(selectedBlock.type) ? (
                    <div className="flex flex-wrap gap-1">
                      {PIECE_LASER_MODES.map((m) => {
                        const active = selectedPieceFx.laserPattern === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            data-testid={`piece-laser-mode-${m.id}`}
                            onClick={() =>
                              onUpdateBlockFxConfig(selectedBlock.id, {
                                enabled: m.id !== 'blackout',
                                laserPattern: m.id,
                              })
                            }
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                              active
                                ? 'bg-sky-600 border-sky-700 text-white shadow-sm'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-sky-400 hover:text-slate-950'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : selectedUnitTrack?.fxCategory === 'pyro' ? (
                    <div className="flex flex-wrap gap-1">
                      {PIECE_PYRO_MODES.map((m) => {
                        const active = selectedPieceFx.pyroMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            data-testid={`piece-pyro-mode-${m.id}`}
                            onClick={() =>
                              onUpdateBlockFxConfig(selectedBlock.id, {
                                enabled: m.id !== 'off',
                                pyroMode: m.id,
                              })
                            }
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                              active
                                ? 'bg-amber-600 border-amber-700 text-white'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-amber-400'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {PIECE_LIGHT_MODES.map((m) => {
                        const active = selectedPieceFx.lightMode === m.id;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            data-testid={`piece-light-mode-${m.id}`}
                            onClick={() =>
                              onUpdateBlockFxConfig(selectedBlock.id, {
                                enabled: m.id !== 'off',
                                lightMode: m.id,
                              })
                            }
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold cursor-pointer transition-colors ${
                              active
                                ? 'bg-amber-500 border-amber-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-amber-400'
                            }`}
                          >
                            {m.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Per-Piece Color + Speed / Intensity / Spread */}
                  <div className="flex flex-col gap-1.5 pt-1 border-t border-sky-200/80">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 mr-0.5">
                        Color:
                      </span>
                      {PIECE_COLOR_SWATCHES.map((sw) => {
                        const active = selectedPieceFx.color?.toLowerCase() === sw.hex.toLowerCase();
                        return (
                          <button
                            key={sw.hex}
                            type="button"
                            title={sw.label}
                            aria-label={`Set unit color ${sw.label}`}
                            onClick={() =>
                              onUpdateBlockFxConfig(selectedBlock.id, { color: sw.hex })
                            }
                            className={`w-5 h-5 rounded border cursor-pointer transition-transform ${
                              active
                                ? 'border-slate-900 scale-110 ring-2 ring-sky-500'
                                : 'border-slate-300 hover:scale-105'
                            }`}
                            style={{ backgroundColor: sw.hex }}
                          />
                        );
                      })}
                      <input
                        type="color"
                        aria-label="Custom Unit Color"
                        value={selectedPieceFx.color ?? '#00f0ff'}
                        onChange={(e) =>
                          onUpdateBlockFxConfig(selectedBlock.id, { color: e.target.value })
                        }
                        className="w-5 h-5 rounded cursor-pointer bg-white border border-slate-300"
                      />
                      {selectedPieceFx.color && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateBlockFxConfig(selectedBlock.id, { color: undefined })
                          }
                          className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[9.5px] text-slate-700 font-semibold cursor-pointer"
                        >
                          Auto
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-2" dir="ltr">
                      <label className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[9.5px] text-slate-700 font-semibold">
                          <span>Speed</span>
                          <span className="font-mono-tabular text-sky-700">
                            {selectedPieceFx.speedMul.toFixed(1)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.4}
                          max={2.2}
                          step={0.1}
                          value={selectedPieceFx.speedMul}
                          onChange={(e) =>
                            onUpdateBlockFxConfig(selectedBlock.id, {
                              speedMul: Number(e.target.value),
                            })
                          }
                          className="w-full h-1.5 accent-sky-600 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[9.5px] text-slate-700 font-semibold">
                          <span>Intensity</span>
                          <span className="font-mono-tabular text-amber-700">
                            {Math.round(selectedPieceFx.intensityMul * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={1.8}
                          step={0.05}
                          value={selectedPieceFx.intensityMul}
                          onChange={(e) =>
                            onUpdateBlockFxConfig(selectedBlock.id, {
                              intensityMul: Number(e.target.value),
                            })
                          }
                          className="w-full h-1.5 accent-amber-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex flex-col gap-0.5">
                        <div className="flex justify-between text-[9.5px] text-slate-700 font-semibold">
                          <span>Spread</span>
                          <span className="font-mono-tabular text-violet-700">
                            {Math.round(selectedPieceFx.spreadMul * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.4}
                          max={2.0}
                          step={0.05}
                          value={selectedPieceFx.spreadMul}
                          onChange={(e) =>
                            onUpdateBlockFxConfig(selectedBlock.id, {
                              spreadMul: Number(e.target.value),
                            })
                          }
                          className="w-full h-1.5 accent-violet-600 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                </div>
              ) : unitTracksForTab.length > 0 ? (
                <div className="px-2 py-1.5 rounded-lg bg-sky-50 border border-sky-200 flex flex-wrap items-center justify-between gap-1.5 text-[10.5px] text-slate-700">
                  <span className="font-medium">
                    Tap a fixture above to customize Laser Gun / Flatwave / Color:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {unitTracksForTab.slice(0, 4).map((ut) => (
                      <button
                        key={ut.key}
                        type="button"
                        onClick={() => onSelectFxBlock(ut.blockId ?? null)}
                        className="px-1.5 py-0.5 rounded bg-white hover:bg-sky-100 border border-sky-200 text-[10px] font-bold text-sky-800 cursor-pointer"
                      >
                        {ut.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null
            )}

            {/* Pre-Show Beam Symmetry & Audience Safety Horizon Bar */}
            <div className="flex flex-col gap-1.5 px-2 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[10px] font-display font-bold uppercase tracking-wider text-slate-600 mr-0.5">
                  {t.rigAlignmentTitle}:
                </span>
                {ALIGNMENT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleApplyAlignment(p.id)}
                    className="px-1.5 py-0.5 rounded bg-white hover:bg-violet-50 border border-slate-200 hover:border-violet-300 text-[10px] font-semibold text-slate-800 flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <span className="font-mono-tabular text-sky-600">{p.icon}</span>
                    <span>{alignLabels[p.id]}</span>
                  </button>
                ))}
              </div>

              {activeTab === 'lasers' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeConsole({ laserSafetyEnabled: !safetyEnabled })}
                    aria-pressed={safetyEnabled}
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                      safetyEnabled
                        ? 'bg-rose-600 border-rose-700 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <ShieldAlert className="w-3 h-3 shrink-0" />
                    <span>{t.laserSafetyHorizon}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChangeConsole({ laserOcclusion: consoleState.laserOcclusion === false })
                    }
                    aria-pressed={consoleState.laserOcclusion !== false}
                    title="Real-time 3D Laser Occlusion"
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                      consoleState.laserOcclusion !== false
                        ? 'bg-emerald-600 border-emerald-700 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>Solid Stop {consoleState.laserOcclusion !== false ? 'ON' : 'OFF'}</span>
                  </button>

                  {safetyEnabled && (
                    <div className="flex-1 min-w-[140px]">
                      <HardwareSlider
                        label={t.safetyHeightLabel}
                        badgeText={`${safetyHeight.toFixed(1)}m`}
                        value={safetyHeight}
                        min={0.5}
                        max={5.0}
                        step={0.1}
                        accent="rose"
                        ariaLabel={t.safetyHeightLabel}
                        onChange={(v) => onChangeConsole({ laserSafetyHeight: v })}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Contextual LED Screen / Logo Laser Bar */}
            {showLedOrLogoExtras && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => mediaInputRef.current?.click()}
                    disabled={Boolean(ledMediaState.loading)}
                    title="Upload any video or image size"
                    className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3 h-3" />
                    <span>{ledMediaState.loading ? 'Loading…' : t.uploadMp4Btn}</span>
                  </button>

                  {ledMediaState.kind === 'video' && (
                    <button
                      type="button"
                      onClick={() => onChangeLedConfig({ videoPlaying: !isVideoPlaying })}
                      className="px-2 py-1 rounded-md bg-slate-100 hover:bg-slate-200 border border-slate-200 text-emerald-700 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {isVideoPlaying ? (
                        <Pause className="w-3 h-3" />
                      ) : (
                        <Play className="w-3 h-3" />
                      )}
                      <span>{isVideoPlaying ? t.pauseLabel : t.playLabel}</span>
                    </button>
                  )}

                  {ledMediaState.kind !== 'none' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onChangeLedConfig({ useMedia: !ledConfig.useMedia })}
                        className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                          ledConfig.useMedia
                            ? 'bg-emerald-600 border-emerald-700 text-white'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        <Film className="w-3 h-3" />
                        <span>
                          {ledConfig.useMedia
                            ? ledMediaState.sizeBytes
                              ? `${t.videoOnLabel} (${formatMediaFileSize(ledMediaState.sizeBytes)})`
                              : t.videoOnLabel
                            : t.patternOnLabel}
                        </span>
                      </button>
                      {onClearLedMedia && (
                        <button
                          type="button"
                          onClick={onClearLedMedia}
                          title="Clear LED media"
                          className="px-1.5 py-1 rounded-md bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </>
                  )}
                  {ledMediaState.error && (
                    <span className="text-[10.5px] text-rose-600 font-medium">{ledMediaState.error}</span>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      onChangeLedConfig({
                        mappingMode: isUnifiedWall ? 'per_panel' : 'unified',
                      })
                    }
                    className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                      isUnifiedWall
                        ? 'bg-sky-50 border-sky-200 text-sky-800'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    <Monitor className="w-3 h-3 shrink-0" />
                    <span>
                      {isUnifiedWall ? t.screenModeUnified : t.screenModePerPanel}
                    </span>
                  </button>
                </div>

                <label className="flex items-center gap-1.5 bg-slate-50 border border-amber-300 rounded-md px-2 py-0.5">
                  <Type className="w-3 h-3 text-amber-600 shrink-0" />
                  <span className="text-[10.5px] font-semibold text-amber-800 whitespace-nowrap">
                    {t.djNameLabel}
                  </span>
                  <input
                    type="text"
                    maxLength={18}
                    value={consoleState.logoLasText}
                    onChange={(e) => onChangeConsole({ logoLasText: e.target.value })}
                    placeholder="BEYOND3D"
                    aria-label={t.djNameLabel}
                    className="w-24 bg-transparent text-[11px] font-display font-bold tracking-wider text-slate-900 outline-none"
                  />
                </label>
              </div>
            )}

            {/* Dedicated Fireworks & Pyro Tab Controls */}
            {activeTab === 'pyro' ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-display font-bold text-slate-900">
                        Grounded Aerial Fireworks Rig
                      </span>
                      <span
                        className={`font-mono-tabular text-[10px] font-bold ${
                          mortarCount > 0 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {mortarCount} launcher{mortarCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-600">
                      {mortarCount > 0
                        ? 'Shells launch exclusively from placed Mortar Racks & Pods.'
                        : 'No firework launchers are on stage yet.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {mortarCount === 0 && onAddBackstageMortars && (
                      <button
                        type="button"
                        onClick={() => onAddBackstageMortars(true)}
                        className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add 2 Mortars & Fire</span>
                      </button>
                    )}
                    {onJumpToFireworksCatalog && (
                      <button
                        type="button"
                        onClick={onJumpToFireworksCatalog}
                        className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Flame className="w-3 h-3 text-amber-600" />
                        <span>Browse</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={mortarCount === 0}
                      onClick={() =>
                        onFireFireworks
                          ? onFireFireworks()
                          : onChangeConsole({
                              masterPower: true,
                              fireworksSeq: (consoleState.fireworksSeq ?? 0) + 1,
                            })
                      }
                      className="px-2.5 py-1 rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10.5px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Test Salvo</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-display font-bold uppercase tracking-wider text-amber-800">
                        Aerial Shell Effect Style
                      </span>
                      <span className="font-mono-tabular text-[10px] text-slate-500">
                        {(consoleState.fireworkStyle ?? 'auto').toUpperCase()}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {FIREWORK_STYLE_OPTIONS.map((st) => {
                        const active = (consoleState.fireworkStyle ?? 'auto') === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              onChangeConsole({ fireworkStyle: st.id as FireworkStyleId })
                            }
                            className={`px-2 py-1 rounded-md border text-[10.5px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors ${
                              active
                                ? 'bg-amber-500 border-amber-600 text-white'
                                : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: st.accentHex }}
                            />
                            <span>{st.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                    <HardwareSlider
                      label="Burst Altitude"
                      badgeText={`${Math.round((consoleState.fireworkAltitude ?? 1.0) * 100)}%`}
                      value={consoleState.fireworkAltitude ?? 1.0}
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      accent="amber"
                      ariaLabel="Fireworks Burst Altitude"
                      onChange={(v) => onChangeConsole({ fireworkAltitude: v })}
                    />
                  </div>
                </div>
              </div>
            ) : (
            /* Compact 2-Row Calibration Controls */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {/* 1. Pan & Tilt + Invert Toggles + Reset Aim */}
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex flex-col gap-1.5">
                <HardwareSlider
                  label={t.panLabel}
                  badgeText={`${panDeg >= 0 ? `+${panDeg}` : panDeg}°`}
                  value={activeCal.panOffset}
                  min={-1}
                  max={1}
                  step={0.02}
                  accent="cyan"
                  bipolar
                  ariaLabel={t.panLabel}
                  onChange={(v) => updateCal({ panOffset: v })}
                />

                <HardwareSlider
                  label={t.tiltLabel}
                  badgeText={`${tiltDeg >= 0 ? `+${tiltDeg}` : tiltDeg}°`}
                  value={activeCal.tiltOffset}
                  min={-1}
                  max={1}
                  step={0.02}
                  accent="cyan"
                  bipolar
                  ariaLabel={t.tiltLabel}
                  onChange={(v) => updateCal({ tiltOffset: v })}
                />

                <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateCal({ invertPan: !activeCal.invertPan })}
                      aria-pressed={Boolean(activeCal.invertPan)}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        activeCal.invertPan
                          ? 'bg-sky-600 border-sky-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <FlipHorizontal className="w-3 h-3" />
                      <span>{t.invertPan}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => updateCal({ invertTilt: !activeCal.invertTilt })}
                      aria-pressed={Boolean(activeCal.invertTilt)}
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        activeCal.invertTilt
                          ? 'bg-sky-600 border-sky-700 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <FlipVertical className="w-3 h-3" />
                      <span>{t.invertTilt}</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleResetAim}
                    className="px-1.5 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t.fxResetAim}</span>
                  </button>
                </div>
              </div>

              {/* 2. Beam Angle / Optics + Quick Group Assign */}
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-1.5">
                <HardwareSlider
                  label={t.beamAngleLabel}
                  badgeText={`${beamAngleDeg}°`}
                  value={activeCal.beamThickness}
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  accent="amber"
                  ariaLabel={t.beamAngleLabel}
                  onChange={(v) => updateCal({ beamThickness: v })}
                />

                {activeGearType === 'ivl_photon' ? (
                  <HardwareSlider
                    label={t.ivlCurtainLabel}
                    badgeText={`${Math.round(activeCal.ivlCurtainTilt * 100)}%`}
                    value={activeCal.ivlCurtainTilt}
                    min={-1}
                    max={1}
                    step={0.02}
                    accent="violet"
                    bipolar
                    ariaLabel={t.ivlCurtainLabel}
                    onChange={(v) => updateCal({ ivlCurtainTilt: v })}
                  />
                ) : (
                  <HardwareSlider
                    label={t.ledBrightnessLabel}
                    badgeText={`${Math.round((consoleState.ledBrightness ?? 1) * 100)}%`}
                    value={consoleState.ledBrightness ?? 1}
                    min={0.2}
                    max={1.5}
                    step={0.05}
                    accent="violet"
                    ariaLabel={t.ledBrightnessLabel}
                    onChange={(v) => onChangeConsole({ ledBrightness: v })}
                  />
                )}

                <div className="grid grid-cols-2 gap-1 pt-0.5">
                  {FX_QUICK_GROUPS.map((grp) => {
                    const isActive = activeCal.dmxGroup === grp.id;
                    const count = groupCounts[grp.id] ?? 0;
                    return (
                      <button
                        key={grp.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => updateCal({ dmxGroup: grp.id })}
                        className={`py-1 px-1.5 rounded-md border text-[10px] font-bold flex items-center justify-between gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                          isActive
                            ? grp.activeClass
                            : 'bg-white border-slate-200 text-slate-700 hover:border-slate-300'
                        }`}
                      >
                        <span className="flex items-center gap-1 whitespace-nowrap">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${grp.dotClass} ${
                              isActive ? 'opacity-100' : 'opacity-45'
                            }`}
                          />
                          <span>
                            {t.groupLabelPrefix} {grp.buttonNumber}
                          </span>
                        </span>
                        <span
                          className={`font-mono-tabular text-[9.5px] px-1 py-0.5 rounded shrink-0 ${
                            isActive
                              ? 'bg-black/20 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
            )}
          </div>
        )}
      </section>
    </>
  );
};

export const FxRigSetupOverlay = React.memo(FxRigSetupOverlayInner);
