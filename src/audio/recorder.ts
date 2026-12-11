import { clamp } from './dspMath';

export function encodeWavFromChannels(channels: Float32Array[], sampleRate: number): Blob {
  const numChannels = Math.max(1, channels.length);
  const length = channels[0]?.length ?? 0;
  const bytesPerSample = 2;
  const dataSize = length * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const raw = channels[ch]?.[i] ?? 0;
      const sample = Number.isFinite(raw) ? clamp(raw, -1, 1) : 0;
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export class MixRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  attachDestination(streamDest: MediaStreamAudioDestinationNode): void {
    this.streamDest = streamDest;
  }

  start(): void {
    if (!this.streamDest || typeof MediaRecorder === 'undefined') {
      throw new Error('Recording is not supported in this browser.');
    }
    this.chunks = [];
    const preferredTypes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/ogg;codecs=opus',
    ];
    const mimeType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t));
    this.mediaRecorder = mimeType
      ? new MediaRecorder(this.streamDest.stream, { mimeType })
      : new MediaRecorder(this.streamDest.stream);

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    this.mediaRecorder.start(250);
  }

  async stop(): Promise<{ blob: Blob; extension: string }> {
    const rec = this.mediaRecorder;
    if (!rec) {
      return { blob: new Blob([], { type: 'audio/webm' }), extension: 'webm' };
    }
    return new Promise((resolve) => {
      rec.onstop = () => {
        const type = rec.mimeType || 'audio/webm';
        const blob = new Blob(this.chunks, { type });
        const extension = type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm';
        this.mediaRecorder = null;
        resolve({ blob, extension });
      };
      rec.stop();
    });
  }
}
