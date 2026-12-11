import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';

describe('FreeDeck DJ Studio UI & Controls', () => {
  it('renders both decks, mixer, waveforms, and library crate without paywalls', () => {
    render(<App />);
    expect(screen.getByText(/FreeDeck DJ/i)).toBeInTheDocument();
    expect(screen.getByTestId('deck-A')).toBeInTheDocument();
    expect(screen.getByTestId('deck-B')).toBeInTheDocument();
    expect(screen.getByTestId('mixer-panel')).toBeInTheDocument();
    expect(screen.getByTestId('library-drawer')).toBeInTheDocument();
  });

  it('opens Audio Routing modal with Standard, Dual-Device, Split-Mono, and 4-Channel options', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Audio:/i }));
    expect(screen.getByRole('dialog', { name: /Audio Routing Settings/i })).toBeInTheDocument();
    expect(screen.getByText(/Dual-Device Routing/i)).toBeInTheDocument();
    expect(screen.getByText(/Split-Mono DJ Cable/i)).toBeInTheDocument();
    expect(screen.getByText(/4-Channel USB Audio Interface/i)).toBeInTheDocument();
  });

  it('opens Keyboard Shortcuts modal via ? key and ignores shortcuts when typing in search', () => {
    render(<App />);

    // Open shortcuts modal with '?'
    fireEvent.keyDown(window, { key: '?', shiftKey: true });
    expect(screen.getByRole('dialog', { name: /Keyboard Shortcuts/i })).toBeInTheDocument();

    // Close with Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Keyboard Shortcuts/i })).not.toBeInTheDocument();

    // Crossfader slam via Shift+ArrowLeft and Shift+ArrowRight
    const cf = screen.getByRole('slider', { name: /Crossfader/i }) as HTMLInputElement;
    fireEvent.keyDown(window, { key: 'ArrowLeft', shiftKey: true });
    expect(Number(cf.value)).toBe(-1);

    // Typing inside search input must NOT move crossfader or open modal
    const searchInput = screen.getByPlaceholderText(/Search title, artist/i);
    searchInput.focus();
    fireEvent.keyDown(searchInput, { key: 'ArrowRight', shiftKey: true });
    expect(Number(cf.value)).toBe(-1);
  });

  it('toggles EQ Kill switches and Crossfader Curve/Reverse buttons', () => {
    render(<App />);
    const killButtons = screen.getAllByRole('button', { name: 'K' });
    expect(killButtons).toHaveLength(6); // 3 bands x 2 decks
    fireEvent.click(killButtons[0]);
    expect(killButtons[0]).toHaveClass('active');

    const cutBtn = screen.getByRole('button', { name: 'CUT' });
    fireEvent.click(cutBtn);
    expect(cutBtn).toHaveClass('active');

    const revBtn = screen.getByRole('button', { name: 'REV' });
    fireEvent.click(revBtn);
    expect(revBtn).toHaveClass('active-amber');
  });
});
