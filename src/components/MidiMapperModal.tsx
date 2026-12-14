import React from 'react';
import {
  Cable,
  Keyboard,
  Play,
  Radio,
  RotateCcw,
  Usb,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import type { AppLanguage } from '../i18n/translations';
import {
  formatMidiAddress,
  isWebMidiSupported,
  type MidiBinding,
  type MidiTargetAction,
} from '../utils/midiController';

interface MidiMapperModalProps {
  open: boolean;
  connectedDevices: string[];
  midiError: string | null;
  midiConnected: boolean;
  bindings: readonly MidiBinding[];
  learningAction: MidiTargetAction | null;
  lastMidiMessageLabel: string | null;
  onClose: () => void;
  onConnectMidi: () => void;
  onStartLearn: (action: MidiTargetAction | null) => void;
  onResetDefaults: () => void;
  onTestAction: (action: MidiTargetAction) => void;
}

const MIDI_COPY: Record<
  AppLanguage,
  {
    title: string;
    subtitle: string;
    closeAria: string;
    unavailable: string;
    connected: (n: number) => string;
    connect: string;
    listening: string;
    reset: string;
    learnPrompt: string;
    learn: string;
    cancel: string;
    testTrigger: string;
    shortcutsTitle: string;
  }
> = {
  en: {
    title: 'Web MIDI Hardware Controller',
    subtitle: 'Plug in Akai APC Mini, Launchpad, or any USB-MIDI console and map faders & pads with MIDI Learn.',
    closeAria: 'Close MIDI Setup',
    unavailable: 'Web MIDI Unavailable',
    connected: (n) => `Connected (${n})`,
    connect: 'Connect USB-MIDI',
    listening: 'Listening — plug in a USB-MIDI controller',
    reset: 'Reset',
    learnPrompt: 'Move a fader or press a pad...',
    learn: 'Learn',
    cancel: 'Cancel',
    testTrigger: 'Test Trigger',
    shortcutsTitle: 'Pro Keyboard Shortcuts',
  },
  fr: {
    title: 'Contrôleur matériel Web MIDI',
    subtitle: 'Branchez un Akai APC Mini, Launchpad ou toute console USB-MIDI et assignez faders et pads via MIDI Learn.',
    closeAria: 'Fermer la configuration MIDI',
    unavailable: 'Web MIDI indisponible',
    connected: (n) => `Connecté (${n})`,
    connect: 'Connecter USB-MIDI',
    listening: 'En écoute — branchez un contrôleur USB-MIDI',
    reset: 'Réinitialiser',
    learnPrompt: 'Bougez un fader ou pressez un pad...',
    learn: 'Assigner',
    cancel: 'Annuler',
    testTrigger: 'Tester',
    shortcutsTitle: 'Raccourcis clavier Pro',
  },
  de: {
    title: 'Web-MIDI-Hardware-Controller',
    subtitle: 'Schließen Sie Akai APC Mini, Launchpad oder beliebige USB-MIDI-Konsolen an und belegen Sie Fader & Pads per MIDI Learn.',
    closeAria: 'MIDI-Setup schließen',
    unavailable: 'Web MIDI nicht verfügbar',
    connected: (n) => `Verbunden (${n})`,
    connect: 'USB-MIDI verbinden',
    listening: 'Bereit — USB-MIDI-Controller anschließen',
    reset: 'Zurücksetzen',
    learnPrompt: 'Fader bewegen oder Pad drücken...',
    learn: 'Lernen',
    cancel: 'Abbrechen',
    testTrigger: 'Testen',
    shortcutsTitle: 'Pro-Tastenkürzel',
  },
  ar: {
    title: 'ربط كونسول MIDI حقيقي (USB)',
    subtitle: 'اربط Akai APC Mini أو Launchpad أو Pioneer وخصّص الفيدرات والأزرار بضغطة واحدة.',
    closeAria: 'إغلاق إعدادات MIDI',
    unavailable: 'المتصفح لا يدعم Web MIDI',
    connected: (n) => `متصل (${n})`,
    connect: 'اتصال بجهاز USB-MIDI',
    listening: 'جاهز — أوصل جهاز MIDI بالـUSB ليظهر فوراً',
    reset: 'الإعداد الافتراضي',
    learnPrompt: 'حرّك فيدر أو اضغط زر في الجهاز...',
    learn: 'تخصيص',
    cancel: 'إلغاء',
    testTrigger: 'تجربة فورية',
    shortcutsTitle: 'اختصارات لوحة المفاتيح السريعة',
  },
};

const ACTION_LABELS_EXTRA: Record<MidiTargetAction, { fr: string; de: string }> = {
  master_dimmer: { fr: 'Dimmer général', de: 'Master-Dimmer' },
  beam_spread: { fr: 'Ouverture des faisceaux', de: 'Laser-Streuung' },
  movement_speed: { fr: 'Vitesse de mouvement', de: 'Bewegungsgeschwindigkeit' },
  haze_density: { fr: 'Densité du brouillard', de: 'Haze-Dichte' },
  bloom_strength: { fr: 'Intensité du halo', de: 'Bloom-Leuchten' },
  led_brightness: { fr: 'Luminosité mur LED', de: 'LED-Wand-Dimmer' },
  blackout_toggle: { fr: 'Allumage / Blackout', de: 'Power / Blackout' },
  strobe_hold: { fr: 'Strobe (maintien)', de: 'Strobe (Halten)' },
  fireworks: { fr: 'Salve feux d’artifice', de: 'Feuerwerk-Salve' },
  pyro_burst: { fr: 'Jets de flammes', de: 'Flammenstöße' },
  cryo_burst: { fr: 'Jet CO2 Cryo', de: 'CO2-Cryo-Jet' },
  streamers: { fr: 'Canon à serpentins', de: 'Streamer-Kanone' },
  confetti: { fr: 'Tir de confettis', de: 'Konfetti-Schuss' },
  waterfall_toggle: { fr: 'Cascade pyro', de: 'Pyro-Wasserfall' },
  cue_go_next: { fr: 'Cue suivante (GO)', de: 'Cue-Liste: Weiter (GO)' },
  auto_dj_toggle: { fr: 'Synchro Auto-DJ', de: 'Auto-DJ-Sync' },
};

const SHORTCUTS: Array<{
  key: string;
  en: string;
  fr: string;
  de: string;
  ar: string;
}> = [
  {
    key: 'P / Space',
    en: 'Power ON / Blackout (in console)',
    fr: 'Allumer / Blackout (en console)',
    de: 'Power EIN / Blackout (in Konsole)',
    ar: 'تشغيل / إطفاء الإضاءة',
  },
  {
    key: 'H',
    en: 'Hide / Show Builder HUD',
    fr: 'Masquer / Afficher l’interface',
    de: 'Builder-HUD aus-/einblenden',
    ar: 'إخفاء / إظهار أزرار البناء',
  },
  {
    key: 'R',
    en: 'Rotate next block +45°',
    fr: 'Pivoter l’élément +45°',
    de: 'Nächstes Element +45° drehen',
    ar: 'تدوير القطعة +45°',
  },
  {
    key: 'M',
    en: 'Toggle Mirror Build (L↔R)',
    fr: 'Activer / couper le mode Miroir (G↔D)',
    de: 'Spiegelbau umschalten (L↔R)',
    ar: 'تفعيل البناء المتناظر',
  },
  {
    key: 'G',
    en: 'Toggle 3D Move Gizmo',
    fr: 'Afficher le gizmo 3D',
    de: '3D-Verschiebe-Gizmo umschalten',
    ar: 'تفعيل أسهم التحريك 3D',
  },
  {
    key: 'Ctrl + Z',
    en: 'Undo last stage edit',
    fr: 'Annuler la dernière action',
    de: 'Letzte Bühnenänderung rückgängig',
    ar: 'تراجع عن آخر تعديل',
  },
];

export const MidiMapperModal: React.FC<MidiMapperModalProps> = ({
  open,
  connectedDevices,
  midiError,
  midiConnected,
  bindings,
  learningAction,
  lastMidiMessageLabel,
  onClose,
  onConnectMidi,
  onStartLearn,
  onResetDefaults,
  onTestAction,
}) => {
  const { language } = useI18n();
  const copy = MIDI_COPY[language] ?? MIDI_COPY.en;
  const supported = isWebMidiSupported();

  if (!open) return null;

  const getBindingLabel = (b: MidiBinding): string => {
    if (language === 'ar') return b.labelAr;
    if (language === 'fr') return ACTION_LABELS_EXTRA[b.action]?.fr ?? b.label;
    if (language === 'de') return ACTION_LABELS_EXTRA[b.action]?.de ?? b.label;
    return b.label;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.title}
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[88dvh] rounded-2xl bg-white border border-slate-200 text-slate-900 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <Usb className="w-4 h-4 text-sky-600 shrink-0" />
              <span>{copy.title}</span>
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">{copy.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.closeAria}
            className="h-8 w-8 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-slate-600 hover:text-rose-700 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Connect Bar */}
        <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <button
              type="button"
              onClick={onConnectMidi}
              disabled={!supported}
              className={`h-8 px-3 rounded-lg font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                !supported
                  ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                  : midiConnected
                    ? 'bg-emerald-50 border border-emerald-300 text-emerald-700'
                    : 'bg-sky-600 hover:bg-sky-500 text-white'
              }`}
            >
              <Cable className="w-3.5 h-3.5" />
              <span>
                {!supported
                  ? copy.unavailable
                  : midiConnected
                    ? copy.connected(connectedDevices.length)
                    : copy.connect}
              </span>
            </button>

            {connectedDevices.length > 0 && (
              <span className="text-emerald-700 font-medium truncate max-w-[260px]">
                {connectedDevices.join(', ')}
              </span>
            )}
            {midiConnected && connectedDevices.length === 0 && (
              <span className="text-amber-700">{copy.listening}</span>
            )}
            {lastMidiMessageLabel && (
              <span dir="ltr" className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                IN: {lastMidiMessageLabel}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onResetDefaults}
            className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{copy.reset}</span>
          </button>
        </div>

        {midiError && (
          <div className="px-4 sm:px-6 py-2 bg-rose-50 border-b border-rose-200 text-xs text-rose-800">
            {midiError}
          </div>
        )}

        {/* Mappings List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 flex flex-col gap-5 console-scroll bg-white">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {bindings.map((b) => {
              const isLearning = learningAction === b.action;
              const label = getBindingLabel(b);
              return (
                <div
                  key={b.action}
                  className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                    isLearning
                      ? 'bg-amber-50 border-amber-400 text-slate-900'
                      : 'bg-slate-50 border-slate-200 text-slate-800'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{label}</div>
                    <div className="text-[10.5px] font-mono-tabular text-slate-500 mt-0.5" dir="ltr">
                      {isLearning ? copy.learnPrompt : formatMidiAddress(b)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => onStartLearn(isLearning ? null : b.action)}
                      className={`h-7 px-2 rounded text-[10.5px] font-bold flex items-center gap-1 cursor-pointer border ${
                        isLearning
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-white hover:bg-sky-50 border-slate-200 text-sky-700'
                      }`}
                    >
                      <Radio className="w-3 h-3" />
                      <span>{isLearning ? copy.cancel : copy.learn}</span>
                    </button>
                    {b.mode !== 'fader' && (
                      <button
                        type="button"
                        onClick={() => onTestAction(b.action)}
                        title={copy.testTrigger}
                        aria-label={`${copy.testTrigger}: ${label}`}
                        className="h-7 w-7 rounded bg-white hover:bg-emerald-50 border border-slate-200 text-emerald-700 flex items-center justify-center cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Keyboard Shortcut Reference */}
          <div className="pt-3 border-t border-slate-200">
            <h3 className="text-xs font-display font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5 mb-2.5">
              <Keyboard className="w-3.5 h-3.5 text-sky-600" />
              <span>{copy.shortcutsTitle}</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              {SHORTCUTS.map((s) => (
                <div
                  key={s.key}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-slate-50 border border-slate-200"
                >
                  <span className="text-slate-700">{s[language] ?? s.en}</span>
                  <kbd
                    dir="ltr"
                    className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono-tabular text-[10.5px] text-sky-700 shrink-0"
                  >
                    {s.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
