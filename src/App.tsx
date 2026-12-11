export default function App() {
  return (
    <div className="freedeck-shell">
      <header>
        <h1>FreeDeck DJ</h1>
      </header>
      <main>
        <section data-testid="deck-A">Deck A</section>
        <section data-testid="mixer-panel">Mixer</section>
        <section data-testid="deck-B">Deck B</section>
      </main>
      <section data-testid="library-drawer">Library Crate</section>
    </div>
  );
}
