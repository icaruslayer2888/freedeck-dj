const SUPPORTED_EXTENSIONS = new Set([
  'mp3',
  'wav',
  'flac',
  'ogg',
  'opus',
  'm4a',
  'aac',
  'webm',
  'aiff',
  'aif',
]);

export interface LocalTrackEntry {
  id: string;
  file?: File;
  handle?: FileSystemFileHandle;
  name: string;
  title: string;
  artist: string;
  fileSize: number;
  mimeType: string;
}

export function isSupportedAudioFilename(filename: string): boolean {
  if (!filename || filename.startsWith('.')) return false;
  const dot = filename.lastIndexOf('.');
  if (dot <= 0) return false;
  const ext = filename.slice(dot + 1).toLowerCase();
  return SUPPORTED_EXTENSIONS.has(ext);
}

export function parseTrackFilename(filename: string): { artist: string; title: string } {
  const base = filename.replace(/\.[^.]+$/, '').trim();
  const sep = base.indexOf(' - ');
  if (sep > 0) {
    return {
      artist: base.slice(0, sep).trim() || 'Unknown Artist',
      title: base.slice(sep + 3).trim() || base,
    };
  }
  return {
    artist: 'Unknown Artist',
    title: base || filename,
  };
}

export function makeTrackId(name: string, fileSize: number): string {
  return `${name}::${fileSize}`;
}

export function entriesFromFileList(files: FileList | File[]): LocalTrackEntry[] {
  const list = Array.from(files);
  const out: LocalTrackEntry[] = [];
  for (const file of list) {
    if (!isSupportedAudioFilename(file.name) && !file.type.startsWith('audio/')) {
      continue;
    }
    const { artist, title } = parseTrackFilename(file.name);
    out.push({
      id: makeTrackId(file.name, file.size),
      file,
      name: file.name,
      title,
      artist,
      fileSize: file.size,
      mimeType: file.type || 'audio/mpeg',
    });
  }
  return out;
}

export async function scanDirectoryHandle(
  dirHandle: FileSystemDirectoryHandle,
  maxDepth = 4,
): Promise<LocalTrackEntry[]> {
  const results: LocalTrackEntry[] = [];

  async function walk(handle: FileSystemDirectoryHandle, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    const iter = (handle as unknown as {
      values: () => AsyncIterable<FileSystemHandle>;
    }).values();
    for await (const entry of iter) {
      if (entry.kind === 'file') {
        if (!isSupportedAudioFilename(entry.name)) continue;
        const fileHandle = entry as FileSystemFileHandle;
        const file = await fileHandle.getFile();
        const { artist, title } = parseTrackFilename(file.name);
        results.push({
          id: makeTrackId(file.name, file.size),
          file,
          handle: fileHandle,
          name: file.name,
          title,
          artist,
          fileSize: file.size,
          mimeType: file.type || 'audio/mpeg',
        });
      } else if (entry.kind === 'directory') {
        await walk(entry as FileSystemDirectoryHandle, depth + 1);
      }
    }
  }

  await walk(dirHandle, 0);
  return results;
}
