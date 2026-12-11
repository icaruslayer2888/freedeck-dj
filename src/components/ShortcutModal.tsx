import React, { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import {
  formatKeyCombo,
  normalizeEventKey,
  type ShortcutAction,
  type ShortcutBinding,
  type ShortcutCategory,
} from '../keyboard/shortcuts';

interface ShortcutModalProps {
  open: boolean;
  bindings: ShortcutBinding[];
  onClose: () => void;
  onUpdateBindings: (next: ShortcutBinding[]) => void;
  onResetDefaults: () => void;
}

const CATEGORIES: ShortcutCategory[] = ['Deck A', 'Deck B', 'Mixer', 'Sampler', 'Global'];

export const ShortcutModal: React.FC<ShortcutModalProps> = ({
  open,
  bindings,
  onClose,
  onUpdateBindings,
  onResetDefaults,
}) => {
  const [capturingAction, setCapturingAction] = useState<ShortcutAction | null>(null);

  useEffect(() => {
    if (!open || !capturingAction) return;
    const handleKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setCapturingAction(null);
        return;
      }
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      const key = e.key === ' ' ? ' ' : normalizeEventKey(e.key);
      const shift = Boolean(e.shiftKey);
      const next = bindings.map((b) =>
        b.action === capturingAction ? { ...b, key, shift } : b,
      );
      onUpdateBindings(next);
      setCapturingAction(null);
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [bindings, capturingAction, onUpdateBindings, open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Keyboard Shortcuts">
      <div className="modal-card modal-wide">
        <div className="modal-header">
          <div className="modal-title-row">
            <Keyboard size={18} />
            <h2>Keyboard Shortcuts &amp; Key Remapper</h2>
          </div>
          <div className="modal-header-right">
            <button type="button" className="mini-btn" onClick={onResetDefaults}>
              <RotateCcw size={12} /> Reset Defaults
            </button>
            <button type="button" className="icon-close-btn" onClick={onClose} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-body shortcut-grid">
          {CATEGORIES.map((cat) => (
            <div key={cat} className="shortcut-col">
              <h3>{cat}</h3>
              <div className="shortcut-list">
                {bindings
                  .filter((b) => b.category === cat)
                  .map((b) => {
                    const isCap = capturingAction === b.action;
                    return (
                      <div key={b.action} className="shortcut-row">
                        <span>{b.label}</span>
                        <button
                          type="button"
                          className={`key-badge-btn ${isCap ? 'capturing' : ''}`}
                          onClick={() => setCapturingAction(isCap ? null : b.action)}
                          title="Click to remap this shortcut"
                        >
                          {isCap ? 'Press key...' : formatKeyCombo(b)}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
