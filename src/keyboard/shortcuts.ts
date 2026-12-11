export type ShortcutCategory = 'Deck A' | 'Deck B' | 'Mixer' | 'Sampler' | 'Global';

export type ShortcutAction =
  | 'deckA.playPause'
  | 'deckA.cue'
  | 'deckA.sync'
  | 'deckA.pfl'
  | 'deckA.keyLock'
  | 'deckA.jumpBack'
  | 'deckA.jumpForward'
  | 'deckA.loopToggle'
  | 'deckA.killLow'
  | 'deckA.killMid'
  | 'deckA.tempoDown'
  | 'deckA.tempoUp'
  | 'deckA.fxToggle'
  | 'deckA.hotCue1'
  | 'deckA.hotCue2'
  | 'deckA.hotCue3'
  | 'deckA.hotCue4'
  | 'deckA.delCue1'
  | 'deckA.delCue2'
  | 'deckA.delCue3'
  | 'deckA.delCue4'
  | 'deckB.playPause'
  | 'deckB.cue'
  | 'deckB.sync'
  | 'deckB.pfl'
  | 'deckB.keyLock'
  | 'deckB.jumpBack'
  | 'deckB.jumpForward'
  | 'deckB.loopToggle'
  | 'deckB.killLow'
  | 'deckB.killMid'
  | 'deckB.tempoDown'
  | 'deckB.tempoUp'
  | 'deckB.fxToggle'
  | 'deckB.hotCue1'
  | 'deckB.hotCue2'
  | 'deckB.hotCue3'
  | 'deckB.hotCue4'
  | 'deckB.delCue1'
  | 'deckB.delCue2'
  | 'deckB.delCue3'
  | 'deckB.delCue4'
  | 'mixer.crossfadeLeft'
  | 'mixer.crossfadeRight'
  | 'mixer.crossfadeFullA'
  | 'mixer.crossfadeFullB'
  | 'mixer.crossfadeCenter'
  | 'sampler.pad1'
  | 'sampler.pad2'
  | 'sampler.pad3'
  | 'sampler.pad4'
  | 'global.focusPlayPause'
  | 'global.toggleFocusDeck'
  | 'global.toggleShortcuts';

export interface ShortcutBinding {
  action: ShortcutAction;
  label: string;
  category: ShortcutCategory;
  key: string;
  shift?: boolean;
}

const STORAGE_KEY = 'freedeck_shortcuts_v1';

export const DEFAULT_SHORTCUTS: ShortcutBinding[] = [
  // Deck A
  { action: 'deckA.playPause', label: 'Play / Pause', category: 'Deck A', key: 'q' },
  { action: 'deckA.cue', label: 'Cue / Return to Cue', category: 'Deck A', key: 'w' },
  { action: 'deckA.sync', label: 'Beat Sync', category: 'Deck A', key: 'e' },
  { action: 'deckA.pfl', label: 'Headphone PFL Cue', category: 'Deck A', key: 'r' },
  { action: 'deckA.keyLock', label: 'Master Tempo (Key Lock)', category: 'Deck A', key: 't' },
  { action: 'deckA.jumpBack', label: 'Beat Jump -4', category: 'Deck A', key: 'a' },
  { action: 'deckA.jumpForward', label: 'Beat Jump +4', category: 'Deck A', key: 's' },
  { action: 'deckA.loopToggle', label: '4-Beat Auto Loop', category: 'Deck A', key: 'd' },
  { action: 'deckA.killLow', label: 'EQ Low Kill', category: 'Deck A', key: 'f' },
  { action: 'deckA.killMid', label: 'EQ Mid Kill', category: 'Deck A', key: 'g' },
  { action: 'deckA.tempoDown', label: 'Tempo -0.5%', category: 'Deck A', key: 'z' },
  { action: 'deckA.tempoUp', label: 'Tempo +0.5%', category: 'Deck A', key: 'x' },
  { action: 'deckA.fxToggle', label: 'FX Rack Toggle', category: 'Deck A', key: 'c' },
  { action: 'deckA.hotCue1', label: 'Hot Cue 1', category: 'Deck A', key: '1' },
  { action: 'deckA.hotCue2', label: 'Hot Cue 2', category: 'Deck A', key: '2' },
  { action: 'deckA.hotCue3', label: 'Hot Cue 3', category: 'Deck A', key: '3' },
  { action: 'deckA.hotCue4', label: 'Hot Cue 4', category: 'Deck A', key: '4' },
  { action: 'deckA.delCue1', label: 'Delete Hot Cue 1', category: 'Deck A', key: '1', shift: true },
  { action: 'deckA.delCue2', label: 'Delete Hot Cue 2', category: 'Deck A', key: '2', shift: true },
  { action: 'deckA.delCue3', label: 'Delete Hot Cue 3', category: 'Deck A', key: '3', shift: true },
  { action: 'deckA.delCue4', label: 'Delete Hot Cue 4', category: 'Deck A', key: '4', shift: true },

  // Deck B
  { action: 'deckB.playPause', label: 'Play / Pause', category: 'Deck B', key: 'p' },
  { action: 'deckB.cue', label: 'Cue / Return to Cue', category: 'Deck B', key: 'o' },
  { action: 'deckB.sync', label: 'Beat Sync', category: 'Deck B', key: 'i' },
  { action: 'deckB.pfl', label: 'Headphone PFL Cue', category: 'Deck B', key: 'u' },
  { action: 'deckB.keyLock', label: 'Master Tempo (Key Lock)', category: 'Deck B', key: 'y' },
  { action: 'deckB.jumpBack', label: 'Beat Jump -4', category: 'Deck B', key: ';' },
  { action: 'deckB.jumpForward', label: 'Beat Jump +4', category: 'Deck B', key: "'" },
  { action: 'deckB.loopToggle', label: '4-Beat Auto Loop', category: 'Deck B', key: 'l' },
  { action: 'deckB.killLow', label: 'EQ Low Kill', category: 'Deck B', key: 'k' },
  { action: 'deckB.killMid', label: 'EQ Mid Kill', category: 'Deck B', key: 'j' },
  { action: 'deckB.tempoDown', label: 'Tempo -0.5%', category: 'Deck B', key: '.' },
  { action: 'deckB.tempoUp', label: 'Tempo +0.5%', category: 'Deck B', key: '/' },
  { action: 'deckB.fxToggle', label: 'FX Rack Toggle', category: 'Deck B', key: ',' },
  { action: 'deckB.hotCue1', label: 'Hot Cue 1', category: 'Deck B', key: '7' },
  { action: 'deckB.hotCue2', label: 'Hot Cue 2', category: 'Deck B', key: '8' },
  { action: 'deckB.hotCue3', label: 'Hot Cue 3', category: 'Deck B', key: '9' },
  { action: 'deckB.hotCue4', label: 'Hot Cue 4', category: 'Deck B', key: '0' },
  { action: 'deckB.delCue1', label: 'Delete Hot Cue 1', category: 'Deck B', key: '7', shift: true },
  { action: 'deckB.delCue2', label: 'Delete Hot Cue 2', category: 'Deck B', key: '8', shift: true },
  { action: 'deckB.delCue3', label: 'Delete Hot Cue 3', category: 'Deck B', key: '9', shift: true },
  { action: 'deckB.delCue4', label: 'Delete Hot Cue 4', category: 'Deck B', key: '0', shift: true },

  // Mixer
  { action: 'mixer.crossfadeLeft', label: 'Crossfader Nudge Left (Deck A)', category: 'Mixer', key: 'ArrowLeft' },
  { action: 'mixer.crossfadeRight', label: 'Crossfader Nudge Right (Deck B)', category: 'Mixer', key: 'ArrowRight' },
  { action: 'mixer.crossfadeFullA', label: 'Crossfader Slam Deck A', category: 'Mixer', key: 'ArrowLeft', shift: true },
  { action: 'mixer.crossfadeFullB', label: 'Crossfader Slam Deck B', category: 'Mixer', key: 'ArrowRight', shift: true },
  { action: 'mixer.crossfadeCenter', label: 'Crossfader Center', category: 'Mixer', key: 'ArrowDown' },

  // Sampler
  { action: 'sampler.pad1', label: 'Trigger Pad 1 (Kick)', category: 'Sampler', key: 'v' },
  { action: 'sampler.pad2', label: 'Trigger Pad 2 (Clap)', category: 'Sampler', key: 'b' },
  { action: 'sampler.pad3', label: 'Trigger Pad 3 (Hi-Hat)', category: 'Sampler', key: 'n' },
  { action: 'sampler.pad4', label: 'Trigger Pad 4 (Riser)', category: 'Sampler', key: 'm' },

  // Global
  { action: 'global.focusPlayPause', label: 'Play / Pause Focused Deck', category: 'Global', key: ' ' },
  { action: 'global.toggleFocusDeck', label: 'Switch Focused Deck (A / B)', category: 'Global', key: 'Tab' },
  { action: 'global.toggleShortcuts', label: 'Toggle Shortcut Guide', category: 'Global', key: '?', shift: true },
];

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target.isContentEditable);
}

const SHIFT_DIGIT_MAP: Record<string, string> = {
  '!': '1',
  '@': '2',
  '#': '3',
  $: '4',
  '%': '5',
  '^': '6',
  '&': '7',
  '*': '8',
  '(': '9',
  ')': '0',
};

export function normalizeEventKey(eventKey: string): string {
  if (SHIFT_DIGIT_MAP[eventKey]) return SHIFT_DIGIT_MAP[eventKey];
  if (eventKey.length === 1) return eventKey.toLowerCase();
  return eventKey.toLowerCase();
}

export function matchShortcutAction(
  event: KeyboardEvent,
  bindings: ShortcutBinding[],
): ShortcutAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  const norm = normalizeEventKey(event.key);
  const shift = Boolean(event.shiftKey);

  // Special case: '?' may arrive with shiftKey true or false in synthetic events
  if (event.key === '?') {
    const matchQ = bindings.find((b) => b.key === '?');
    if (matchQ) return matchQ.action;
  }

  for (const b of bindings) {
    if (normalizeEventKey(b.key) === norm && Boolean(b.shift) === shift) {
      return b.action;
    }
  }
  return null;
}

export function formatKeyCombo(binding: { key: string; shift?: boolean }): string {
  const keyLabel =
    binding.key === ' '
      ? 'SPACE'
      : binding.key === 'ArrowLeft'
        ? '←'
        : binding.key === 'ArrowRight'
          ? '→'
          : binding.key === 'ArrowDown'
            ? '↓'
            : binding.key === 'ArrowUp'
              ? '↑'
              : binding.key.toUpperCase();
  return binding.shift && binding.key !== '?' ? `SHIFT + ${keyLabel}` : keyLabel;
}

export function loadShortcuts(): ShortcutBinding[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SHORTCUTS.map((b) => ({ ...b }));
    const parsed = JSON.parse(raw) as ShortcutBinding[];
    if (!Array.isArray(parsed)) return DEFAULT_SHORTCUTS.map((b) => ({ ...b }));
    const byAction = new Map(parsed.map((b) => [b.action, b]));
    return DEFAULT_SHORTCUTS.map((def) => {
      const saved = byAction.get(def.action);
      return saved ? { ...def, key: saved.key, shift: saved.shift } : { ...def };
    });
  } catch {
    return DEFAULT_SHORTCUTS.map((b) => ({ ...b }));
  }
}

export function saveShortcuts(bindings: ShortcutBinding[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetShortcuts(): ShortcutBinding[] {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
  return DEFAULT_SHORTCUTS.map((b) => ({ ...b }));
}
