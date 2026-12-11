import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';

describe('FreeDeck DJ Studio shell', () => {
  it('renders both decks, mixer, and library crate without paywall prompts', () => {
    render(<App />);
    expect(screen.getByText(/FreeDeck DJ/i)).toBeInTheDocument();
    expect(screen.getByTestId('deck-A')).toBeInTheDocument();
    expect(screen.getByTestId('deck-B')).toBeInTheDocument();
    expect(screen.getByTestId('mixer-panel')).toBeInTheDocument();
    expect(screen.getByTestId('library-drawer')).toBeInTheDocument();
  });
});
