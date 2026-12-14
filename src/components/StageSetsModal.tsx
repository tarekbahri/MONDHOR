import React, { useEffect, useRef, useState } from 'react';
import {
  Aperture,
  CheckCircle2,
  Crown,
  Download,
  FileJson,
  Flame,
  Landmark,
  Layers,
  Radio,
  Skull,
  Sparkles,
  SquareDashedBottom,
  Trash2,
  Upload,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import {
  STAGE_TEMPLATES,
  type CustomStageSet,
  type StageTemplateAccent,
  type StageTemplateId,
} from '../stage/stageTemplates';
import type { SavedStageProject } from '../types/stage';

interface StageSetsModalProps {
  open: boolean;
  currentBlockCount: number;
  customSets?: CustomStageSet[];
  savedProjects?: SavedStageProject[];
  activeProjectId?: string | null;
  onClose: () => void;
  onSelectTemplate: (templateId: StageTemplateId, opts?: { goLive?: boolean }) => void;
  onSelectCustomSet?: (set: CustomStageSet) => void;
  onImportCustomSet?: (file: File, loadImmediately: boolean) => Promise<CustomStageSet>;
  onDeleteCustomSet?: (setId: string) => void;
  onExportTemplate?: (templateId: StageTemplateId) => void;
  onExportCustomSet?: (set: CustomStageSet) => void;
  onExportSavedProject?: (project: SavedStageProject) => void;
  onSelectSavedProject?: (project: SavedStageProject) => void;
}

const FEATURED_DJ_PRESET_IDS: StageTemplateId[] = [
  'outdoor_concert_roof',
  'festival_mega_rig',
  'boiler_room_cage',
  'techno_laser_tunnel',
  'cyber_future_apex',
  'lost_lands_2025',
  'circular_halo_arena',
  'lost_lands_crater',
  'lost_lands_canyon',
];

function getTemplateIcon(id: StageTemplateId) {
  switch (id) {
    case 'cyber_future_apex':
      return <Aperture className="w-5 h-5 text-sky-600" />;
    case 'lost_lands_2025':
      return <Skull className="w-5 h-5 text-amber-600" />;
    case 'circular_halo_arena':
      return <Aperture className="w-5 h-5 text-sky-600" />;
    case 'lost_lands_crater':
      return <Skull className="w-5 h-5 text-amber-600" />;
    case 'lost_lands_canyon':
      return <Flame className="w-5 h-5 text-rose-600" />;
    case 'mainstage_festival':
      return <Crown className="w-5 h-5 text-sky-600" />;
    case 'underground_warehouse_rave':
      return <Zap className="w-5 h-5 text-emerald-600" />;
    case 'club_arena':
      return <Flame className="w-5 h-5 text-rose-600" />;
    case 'ultra_mainstage':
      return <Crown className="w-5 h-5 text-sky-600" />;
    case 'boiler_room_cage':
      return <Radio className="w-5 h-5 text-rose-600" />;
    case 'festival_mega_rig':
      return <Sparkles className="w-5 h-5 text-sky-600" />;
    case 'techno_laser_tunnel':
      return <Zap className="w-5 h-5 text-emerald-600" />;
    case 'outdoor_concert_roof':
      return <Landmark className="w-5 h-5 text-sky-600" />;
    case 'sky_laser_monument':
      return <Flame className="w-5 h-5 text-amber-600" />;
    case 'empty_arena':
      return <SquareDashedBottom className="w-5 h-5 text-slate-600" />;
  }
}

function getCustomSetIcon(accent: StageTemplateAccent) {
  switch (accent) {
    case 'sky':
      return <Crown className="w-5 h-5 text-sky-600" />;
    case 'rose':
      return <Radio className="w-5 h-5 text-rose-600" />;
    case 'emerald':
      return <Zap className="w-5 h-5 text-emerald-600" />;
    case 'amber':
      return <Flame className="w-5 h-5 text-amber-600" />;
    case 'slate':
      return <FileJson className="w-5 h-5 text-slate-600" />;
    default:
      return <Sparkles className="w-5 h-5 text-sky-600" />;
  }
}

function getAccentCardClasses(accent: StageTemplateAccent) {
  switch (accent) {
    case 'sky':
      return 'border-sky-200 hover:border-sky-400 bg-sky-50/60 shadow-xs hover:shadow-md';
    case 'rose':
      return 'border-rose-200 hover:border-rose-400 bg-rose-50/60 shadow-xs hover:shadow-md';
    case 'cyan':
      return 'border-sky-200 hover:border-sky-400 bg-sky-50/55 shadow-xs hover:shadow-md';
    case 'emerald':
      return 'border-emerald-200 hover:border-emerald-400 bg-emerald-50/60 shadow-xs hover:shadow-md';
    case 'amber':
      return 'border-amber-200 hover:border-amber-400 bg-amber-50/60 shadow-xs hover:shadow-md';
    default:
      return 'border-slate-200 hover:border-slate-400 bg-slate-50 shadow-xs hover:shadow-md';
  }
}

export const StageSetsModal: React.FC<StageSetsModalProps> = ({
  open,
  currentBlockCount,
  customSets = [],
  savedProjects = [],
  activeProjectId = null,
  onClose,
  onSelectTemplate,
  onSelectCustomSet,
  onImportCustomSet,
  onDeleteCustomSet,
  onExportTemplate,
  onExportCustomSet,
  onExportSavedProject,
  onSelectSavedProject,
}) => {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [recentlyImportedSet, setRecentlyImportedSet] = useState<CustomStageSet | null>(null);
  const [loadImmediatelyOnImport, setLoadImmediatelyOnImport] = useState<boolean>(false);
  const [isImporting, setIsImporting] = useState<boolean>(false);

  useEffect(() => {
    if (open) {
      setImportError(null);
      setRecentlyImportedSet(null);
      setIsImporting(false);
    }
  }, [open]);

  if (!open) return null;

  const featuredDjTemplates = STAGE_TEMPLATES.filter((t) =>
    FEATURED_DJ_PRESET_IDS.includes(t.id)
  );
  const proTemplates = STAGE_TEMPLATES.filter(
    (t) => t.id !== 'empty_arena' && !FEATURED_DJ_PRESET_IDS.includes(t.id)
  );
  const emptyTemplate = STAGE_TEMPLATES.find((t) => t.id === 'empty_arena');

  const triggerFilePicker = () => {
    setImportError(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportCustomSet) return;
    setImportError(null);
    setRecentlyImportedSet(null);
    setIsImporting(true);
    try {
      const savedSet = await onImportCustomSet(file, loadImmediatelyOnImport);
      if (!loadImmediatelyOnImport) {
        setRecentlyImportedSet(savedSet);
      }
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Failed to validate or import stage set JSON.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Stage Sets Templates"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-3"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Import Custom Stage Set JSON File"
      />

      <div className="w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-2xl bg-white border border-slate-200 text-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Landmark className="w-4 h-4 text-sky-600 shrink-0" />
            <h2 className="font-display text-sm sm:text-base font-bold tracking-wider text-slate-900 uppercase truncate">
              {t.stageSetsTitle}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onImportCustomSet && (
              <button
                type="button"
                onClick={triggerFilePicker}
                disabled={isImporting}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 hover:border-sky-300 text-sky-700 text-xs font-display font-bold transition-all cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline">{t.importCustomSet}</span>
                <span className="sm:hidden">(.json)</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={t.close}
              className="p-1.5 rounded-lg bg-white hover:bg-slate-200 border border-slate-200 text-slate-600 hover:text-slate-900 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto console-scroll p-4 flex flex-col gap-3 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-0.5">
            <span>{t.stageSetsSubtitle}</span>
            <span className="font-mono-tabular text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
              {currentBlockCount} {t.items}
            </span>
          </div>

          {/* One-Click Festival & DJ Stage Presets (Go Live immediately) */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="font-display text-[11px] font-bold tracking-wider text-emerald-700 uppercase flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-emerald-600" />
                {t.featuredDjSection}
              </span>
              <span className="text-[10.5px] text-slate-500">{t.featuredDjHint}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {featuredDjTemplates.map((tpl) => {
                const localizedName =
                  tpl.id === 'cyber_future_apex'
                    ? t.cyberApexName
                    : tpl.id === 'lost_lands_2025'
                    ? t.lostLands2025Name
                    : tpl.id === 'circular_halo_arena'
                    ? t.circularHaloArenaName
                    : tpl.id === 'lost_lands_crater'
                    ? t.lostLandsCraterName
                    : tpl.id === 'lost_lands_canyon'
                    ? t.lostLandsCanyonName
                    : tpl.name;
                const localizedSubtitle =
                  tpl.id === 'cyber_future_apex'
                    ? t.cyberApexSub
                    : tpl.id === 'lost_lands_2025'
                    ? t.lostLands2025Sub
                    : tpl.id === 'circular_halo_arena'
                    ? t.circularHaloArenaSub
                    : tpl.id === 'lost_lands_crater'
                    ? t.lostLandsCraterSub
                    : tpl.id === 'lost_lands_canyon'
                    ? t.lostLandsCanyonSub
                    : tpl.subtitle;
                const localizedHighlights =
                  tpl.id === 'cyber_future_apex'
                    ? t.cyberApexHighlights
                    : tpl.id === 'lost_lands_2025'
                    ? t.lostLands2025Highlights
                    : tpl.id === 'circular_halo_arena'
                    ? t.circularHaloArenaHighlights
                    : tpl.id === 'lost_lands_crater'
                    ? t.lostLandsCraterHighlights
                    : tpl.id === 'lost_lands_canyon'
                    ? t.lostLandsCanyonHighlights
                    : tpl.highlights;
                return (
                <div
                  key={tpl.id}
                  onClick={() => onSelectTemplate(tpl.id, { goLive: true })}
                  className={`group text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${getAccentCardClasses(
                    tpl.accent
                  )}`}
                >
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="p-1.5 rounded-lg bg-white border border-slate-200 shadow-2xs shrink-0">
                        {getTemplateIcon(tpl.id)}
                      </div>
                      <span className="font-mono-tabular text-[10.5px] text-slate-600 font-medium">
                        {tpl.itemCount} {t.items}
                      </span>
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                        {localizedName}
                      </h3>
                      <p className="text-[11px] text-slate-600 mt-1 leading-snug">{localizedSubtitle}</p>
                      {localizedHighlights && (
                        <p className="text-[10px] text-amber-700 mt-1.5 font-medium truncate">
                          {localizedHighlights}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTemplate(tpl.id, { goLive: false });
                      }}
                      className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[10.5px] font-semibold text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                    >
                      {t.builderBtn}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectTemplate(tpl.id, { goLive: true });
                      }}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-display font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap shadow-xs"
                    >
                      <Zap className="w-3 h-3 fill-current" />
                      <span>{t.goLiveBtn}</span>
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          </div>

          {/* Import Validation Error Banner */}
          {importError && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start justify-between gap-2">
              <div className="leading-relaxed">
                <span className="font-display font-bold text-rose-900 uppercase tracking-wide mr-1.5">
                  Import Failed:
                </span>
                {importError}
              </div>
              <button
                type="button"
                onClick={() => setImportError(null)}
                aria-label="Dismiss error"
                className="p-1 rounded hover:bg-rose-100 text-rose-700 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Newly Imported Custom Set Confirmation + Immediate Load Option */}
          {recentlyImportedSet && onSelectCustomSet && (
            <div className="px-3.5 py-3 rounded-xl bg-emerald-50 border border-emerald-300 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <div className="min-w-0">
                  <div className="text-xs font-display font-bold text-slate-900 truncate">
                    Imported &ldquo;{recentlyImportedSet.title}&rdquo; ({recentlyImportedSet.itemCount}{' '}
                    items)
                  </div>
                  <div className="text-[11px] text-emerald-800">
                    Saved to your Stage Sets list. Load these fixtures onto the 3D stage grid now?
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onSelectCustomSet(recentlyImportedSet)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-display font-bold cursor-pointer transition-colors"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Load onto 3D Stage</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRecentlyImportedSet(null)}
                  aria-label="Dismiss notification"
                  className="p-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Imported Custom Stage Sets */}
          {customSets.length > 0 && onSelectCustomSet && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="font-display text-[11px] font-bold tracking-wider text-sky-700 uppercase">
                  Custom Imported Stage Sets ({customSets.length})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {customSets.map((set) => (
                  <div
                    key={set.id}
                    onClick={() => onSelectCustomSet(set)}
                    className={`group text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${getAccentCardClasses(
                      set.accent
                    )}`}
                  >
                    <div className="flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="p-2 rounded-lg bg-white border border-slate-200 shadow-2xs shrink-0">
                          {getCustomSetIcon(set.accent)}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono-tabular text-[11px] text-slate-600">
                            {set.vibe} · {set.itemCount} items
                          </span>
                          {onDeleteCustomSet && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (recentlyImportedSet?.id === set.id) {
                                  setRecentlyImportedSet(null);
                                }
                                onDeleteCustomSet(set.id);
                              }}
                              title={`Delete ${set.title}`}
                              aria-label={`Delete ${set.title}`}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div>
                        <h3 className="font-display text-sm font-bold text-slate-900 group-hover:text-sky-700 transition-colors">
                          {set.title}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">{set.subtitle}</p>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-500 truncate min-w-0">
                        {set.specs}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {onExportCustomSet && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onExportCustomSet(set);
                            }}
                            title="Export stage set JSON"
                            aria-label={`Export ${set.title} as JSON`}
                            className="flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[10.5px] font-semibold text-slate-700 hover:text-sky-700 transition-colors cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Export JSON</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectCustomSet(set);
                          }}
                          className="text-xs font-display font-bold text-sky-700 group-hover:text-sky-900 whitespace-nowrap flex items-center gap-1 cursor-pointer"
                        >
                          <Layers className="w-3.5 h-3.5" />
                          <span>Load Set</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Saved & Synced Browser Projects */}
          {savedProjects.length > 0 && onSelectSavedProject && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="font-display text-[11px] font-bold tracking-wider text-sky-700 uppercase">
                  Saved &amp; Synced Stage Presets ({savedProjects.length})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {savedProjects.map((proj) => {
                  const isActive = proj.id === activeProjectId;
                  return (
                    <div
                      key={proj.id}
                      onClick={() => onSelectSavedProject(proj)}
                      className={`group text-left p-3.5 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                        isActive
                          ? 'border-sky-500 bg-sky-50'
                          : proj.syncedFromDisplay
                          ? 'border-emerald-300 hover:border-emerald-400 bg-emerald-50/50'
                          : 'border-slate-200 hover:border-sky-400 bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display text-sm font-bold text-slate-900 group-hover:text-sky-700 truncate">
                            {proj.name}
                          </div>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            {proj.syncedFromDisplay && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 text-[9.5px] font-semibold text-emerald-800">
                                <Wifi className="w-2.5 h-2.5" />
                                Synced from Display
                              </span>
                            )}
                            {isActive && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-100 border border-sky-300 text-[9.5px] font-semibold text-sky-800">
                                Active
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="font-mono-tabular text-[11px] text-slate-600 shrink-0">
                          {proj.blocks.length} items
                        </span>
                      </div>
                      <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500 truncate min-w-0">
                          Custom Layout · Cues &amp; Channels Ready
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {onExportSavedProject && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onExportSavedProject(proj);
                              }}
                              title="Export as stage set JSON"
                              aria-label={`Export ${proj.name} as JSON`}
                              className="flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[10.5px] font-semibold text-slate-700 hover:text-sky-700 transition-colors cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>Export JSON</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectSavedProject(proj);
                            }}
                            className="text-xs font-display font-bold text-sky-700 group-hover:text-sky-900 whitespace-nowrap flex items-center gap-1 cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>Load Set</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pro Stage Templates */}
          <div className="flex flex-col gap-2">
            <span className="font-display text-[11px] font-bold tracking-wider text-slate-600 uppercase px-0.5">
              {t.proArenaSection}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {proTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  onClick={() => onSelectTemplate(tpl.id, { goLive: false })}
                  className={`group text-left p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${getAccentCardClasses(
                    tpl.accent
                  )}`}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="p-2 rounded-lg bg-white border border-slate-200 shadow-2xs shrink-0">
                        {getTemplateIcon(tpl.id)}
                      </div>
                      <span className="font-mono-tabular text-[11px] text-slate-600">
                        {tpl.vibe} · {tpl.itemCount} {t.items}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-display text-sm font-bold text-slate-900 group-hover:text-sky-700 transition-colors">
                        {tpl.name}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">{tpl.subtitle}</p>
                    </div>
                  </div>

                  <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 truncate min-w-0">
                      {tpl.highlights}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onExportTemplate && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onExportTemplate(tpl.id);
                          }}
                          title={`Export ${tpl.name} JSON template for AI Studio`}
                          aria-label={`Export ${tpl.name} JSON`}
                          className="flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[10.5px] font-semibold text-slate-700 hover:text-sky-700 transition-colors cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>JSON</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTemplate(tpl.id, { goLive: true });
                        }}
                        className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10.5px] font-display font-bold whitespace-nowrap flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Zap className="w-3 h-3" />
                        <span>{t.goLiveBtn}</span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectTemplate(tpl.id, { goLive: false });
                        }}
                        className="text-xs font-display font-bold text-sky-700 group-hover:text-sky-900 whitespace-nowrap flex items-center gap-1 cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        <span>{t.load}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Import Custom Stage Set Dashed Card */}
          {onImportCustomSet && (
            <div
              onClick={triggerFilePicker}
              className="group w-full text-left p-3.5 rounded-xl border border-dashed border-sky-300 hover:border-sky-500 bg-sky-50/50 hover:bg-sky-50 transition-all cursor-pointer flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-white border border-sky-200 shrink-0">
                  <Upload className="w-5 h-5 text-sky-600" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-slate-900 group-hover:text-sky-700 transition-colors">
                    Import Custom Stage Set (.json)
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    Upload a JSON stage rig from Google AI Studio (trusses, LED walls, PA, lasers,
                    fixtures &amp; metadata)
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <label
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 hover:text-slate-900 cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={loadImmediatelyOnImport}
                    onChange={(e) => setLoadImmediatelyOnImport(e.target.checked)}
                    className="accent-sky-600 rounded cursor-pointer"
                  />
                  <span>Load immediately on 3D grid</span>
                </label>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerFilePicker();
                  }}
                  disabled={isImporting}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-display font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isImporting ? 'Validating...' : 'Choose .json File'}
                </button>
              </div>
            </div>
          )}

          {/* Empty Arena Option */}
          {emptyTemplate && (
            <div
              onClick={() => onSelectTemplate('empty_arena')}
              className="group w-full text-left p-3.5 rounded-xl border border-dashed border-slate-300 hover:border-sky-400 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-lg bg-white border border-slate-200 shrink-0">
                  {getTemplateIcon('empty_arena')}
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-slate-900">
                    {emptyTemplate.name}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">{emptyTemplate.subtitle}</div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onExportTemplate && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onExportTemplate('empty_arena');
                    }}
                    title="Export empty stage template JSON schema"
                    aria-label="Export Empty Arena JSON"
                    className="flex items-center gap-1 px-2 py-1 rounded-md bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[10.5px] font-semibold text-slate-700 hover:text-sky-700 transition-colors cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Export JSON</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTemplate('empty_arena');
                  }}
                  className="text-xs font-display font-bold text-slate-700 group-hover:text-sky-700 whitespace-nowrap cursor-pointer"
                >
                  Clear &amp; Start Fresh
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
