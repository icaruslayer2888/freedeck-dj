import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_SHORTCUTS,
  formatKeyCombo,
  isEditableTarget,
  loadShortcuts,
  matchShortcutAction,
  saveShortcuts,
} from './shortcuts';

describe('keyboard shortcuts engine', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('has unique non-conflicting default key bindings across Deck A, Deck B, Mixer, and Sampler', () => {
    const combos = new Set<string>();
    for (const binding of DEFAULT_SHORTCUTS) {
      const normalized = `${binding.shift ? 'Shift+' : ''}${binding.key.toLowerCase()}`;
      expect(combos.has(normalized)).toBe(false);
      combos.add(normalized);
    }
  });

  it('matches shortcut events accurately and ignores editable input targets', () => {
    const evPlayA = new KeyboardEvent('keydown', { key: 'q' });
    expect(matchShortcutAction(evPlayA, DEFAULT_SHORTCUTS)).toBe('deckA.playPause');

    const evSlamLeft = new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true });
    expect(matchShortcutAction(evSlamLeft, DEFAULT_SHORTCUTS)).toBe('mixer.crossfadeFullA');

    const input = document.createElement('input');
    expect(isEditableTarget(input)).toBe(true);
    const select = document.createElement('select');
    expect(isEditableTarget(select)).toBe(true);
    const div = document.createElement('div');
    expect(isEditableTarget(div)).toBe(false);
  });

  it('persists and loads custom remapped shortcuts in localStorage', () => {
    const custom = DEFAULT_SHORTCUTS.map((b) =>
      b.action === 'deckA.playPause' ? { ...b, key: 'F1', shift: false } : b,
    );
    saveShortcuts(custom);
    const loaded = loadShortcuts();
    const found = loaded.find((b) => b.action === 'deckA.playPause');
    expect(found?.key).toBe('F1');
    expect(formatKeyCombo({ key: ' ', shift: false })).toBe('SPACE');
    expect(formatKeyCombo({ key: '1', shift: true })).toBe('SHIFT + 1');
  });
});
