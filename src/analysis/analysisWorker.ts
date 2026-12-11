import { analyzeAudioPcm, type TrackAnalysisResult } from './trackAnalyzer';

self.onmessage = (event: MessageEvent<{ id: string; channels: Float32Array[]; sampleRate: number }>) => {
  const { id, channels, sampleRate } = event.data;
  const analysis = analyzeAudioPcm(channels, sampleRate);
  const transfer: Transferable[] = [
    analysis.waveform.low.buffer,
    analysis.waveform.mid.buffer,
    analysis.waveform.high.buffer,
  ];
  (self as unknown as Worker).postMessage({ id, analysis }, transfer);
};

export async function analyzeAudioWithWorker(
  channels: Float32Array[],
  sampleRate: number,
): Promise<TrackAnalysisResult> {
  if (typeof Worker === 'undefined') {
    return analyzeAudioPcm(channels, sampleRate);
  }
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./analysisWorker.ts', import.meta.url), { type: 'module' });
    const id = Math.random().toString(36).slice(2);
    worker.onmessage = (e: MessageEvent<{ id: string; analysis: TrackAnalysisResult }>) => {
      if (e.data?.id === id) {
        worker.terminate();
        resolve(e.data.analysis);
      }
    };
    worker.onerror = () => {
      worker.terminate();
      resolve(analyzeAudioPcm(channels, sampleRate));
    };
    const copies = channels.map((ch) => new Float32Array(ch));
    worker.postMessage(
      { id, channels: copies, sampleRate },
      copies.map((c) => c.buffer),
    );
  });
}
