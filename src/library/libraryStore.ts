import type { HotCue, TrackMetadata } from '../audio/types';

export type SortField = 'title' | 'artist' | 'bpm' | 'key' | 'duration';
export type SortDirection = 'asc' | 'desc';

const DB_NAME = 'freedeck_dj_library_v1';
const TRACKS_STORE = 'tracks';
const HANDLES_STORE = 'handles';

export class LibraryStore {
  private db: IDBDatabase | null = null;
  private memoryTracks = new Map<string, TrackMetadata>();
  private memoryHandles = new Map<string, FileSystemDirectoryHandle>();

  async init(): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      return;
    }
    this.db = await new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(TRACKS_STORE)) {
            db.createObjectStore(TRACKS_STORE, { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains(HANDLES_STORE)) {
            db.createObjectStore(HANDLES_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  async upsertTrack(track: TrackMetadata): Promise<void> {
    this.memoryTracks.set(track.id, track);
    if (!this.db) return;
    await new Promise<void>((resolve) => {
      const tx = this.db!.transaction(TRACKS_STORE, 'readwrite');
      tx.objectStore(TRACKS_STORE).put(track);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  async getTrack(id: string): Promise<TrackMetadata | null> {
    if (this.memoryTracks.has(id)) {
      return this.memoryTracks.get(id) ?? null;
    }
    if (!this.db) return null;
    return new Promise((resolve) => {
      const tx = this.db!.transaction(TRACKS_STORE, 'readonly');
      const req = tx.objectStore(TRACKS_STORE).get(id);
      req.onsuccess = () => resolve((req.result as TrackMetadata) ?? null);
      req.onerror = () => resolve(null);
    });
  }

  async getAllTracks(): Promise<TrackMetadata[]> {
    if (!this.db) {
      return Array.from(this.memoryTracks.values());
    }
    return new Promise((resolve) => {
      const tx = this.db!.transaction(TRACKS_STORE, 'readonly');
      const req = tx.objectStore(TRACKS_STORE).getAll();
      req.onsuccess = () => {
        const list = (req.result as TrackMetadata[]) ?? [];
        for (const item of list) this.memoryTracks.set(item.id, item);
        resolve(list);
      };
      req.onerror = () => resolve(Array.from(this.memoryTracks.values()));
    });
  }

  async saveHotCue(trackId: string, cue: HotCue): Promise<void> {
    const existing = await this.getTrack(trackId);
    if (!existing) return;
    const hotCues = [...(existing.hotCues ?? Array(8).fill(null))];
    if (cue.index >= 0 && cue.index < 8) {
      hotCues[cue.index] = cue;
    }
    await this.upsertTrack({ ...existing, hotCues });
  }

  async deleteHotCue(trackId: string, index: number): Promise<void> {
    const existing = await this.getTrack(trackId);
    if (!existing) return;
    const hotCues = [...(existing.hotCues ?? Array(8).fill(null))];
    if (index >= 0 && index < 8) {
      hotCues[index] = null;
    }
    await this.upsertTrack({ ...existing, hotCues });
  }

  async saveDirectoryHandle(key: string, handle: FileSystemDirectoryHandle): Promise<void> {
    this.memoryHandles.set(key, handle);
    if (!this.db) return;
    await new Promise<void>((resolve) => {
      const tx = this.db!.transaction(HANDLES_STORE, 'readwrite');
      tx.objectStore(HANDLES_STORE).put(handle, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  async getDirectoryHandle(key: string): Promise<FileSystemDirectoryHandle | null> {
    if (this.memoryHandles.has(key)) return this.memoryHandles.get(key) ?? null;
    if (!this.db) return null;
    return new Promise((resolve) => {
      const tx = this.db!.transaction(HANDLES_STORE, 'readonly');
      const req = tx.objectStore(HANDLES_STORE).get(key);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle) ?? null);
      req.onerror = () => resolve(null);
    });
  }
}

export function filterAndSortTracks(
  tracks: TrackMetadata[],
  query: string,
  sortBy: SortField,
  direction: SortDirection,
): TrackMetadata[] {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artist.toLowerCase().includes(q) ||
          t.camelotKey.toLowerCase().includes(q) ||
          t.musicalKey.toLowerCase().includes(q) ||
          String(Math.round(t.bpm)).includes(q),
      )
    : [...tracks];

  const mult = direction === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'bpm':
        return (a.bpm - b.bpm) * mult;
      case 'duration':
        return (a.durationSec - b.durationSec) * mult;
      case 'artist':
        return a.artist.localeCompare(b.artist) * mult;
      case 'key':
        return a.camelotKey.localeCompare(b.camelotKey) * mult;
      case 'title':
      default:
        return a.title.localeCompare(b.title) * mult;
    }
  });
  return filtered;
}
