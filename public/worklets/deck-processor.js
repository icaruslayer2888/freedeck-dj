// AudioWorklet placeholder; full implementation in Task 2.
class DeckProcessor extends AudioWorkletProcessor {
  process() {
    return true;
  }
}
registerProcessor('deck-processor', DeckProcessor);
