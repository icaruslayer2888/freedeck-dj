import { describe, it, expect } from 'vitest';
import { parseTrackFilename, isSupportedAudioFilename } from './fileAccess';
import { LibraryStore, filterAndSortTracks } from './libraryStore';
import type { TrackMetadata } from '../audio/types';

describe('fileAccess helpers', () => {
  it('parses artist and title from standard DJ filenames', () => {
    expect(parseTrackFilename('Daft Punk - One More Time.mp3')).toEqual({
      artist: 'Daft Punk',
      title: 'One More Time',
    });
    expect(parseTrackFilename('04_midnight_groove.flac')).toEqual({
      artist: 'Unknown Artist',
      title: '04_midnight_groove',
    });
  });

  it('filters supported audio extensions case-insensitively', () => {
    expect(isSupportedAudioFilename('set.MP3')).toBe(true);
    expect(isSupportedAudioFilename('track.flac')).toBe(true);
    expect(isSupportedAudioFilename('loop.wav')).toBe(true);
    expect(isSupportedAudioFilename('song.m4a')).toBe(true);
    expect(isSupportedAudioFilename('cover.jpg')).toBe(false);
    expect(isSupportedAudioFilename('.DS_Store')).toBe(false);
  });
});

describe('LibraryStore & filtering', () => {
  it('persists tracks and hot cues cleanly and filters/sorts crates', async () => {
    const store = new LibraryStore();
    await store.init();

    const t1: TrackMetadata = {
      id: 'track-1',
      name: 'Alpha - House Beat.mp3',
      title: 'House Beat',
      artist: 'Alpha',
      durationSec: 210,
      bpm: 124,
      beatOffsetSec: 0.05,
      camelotKey: '8A',
      musicalKey: 'Am',
      fileSize: 5_000_000,
      mimeType: 'audio/mpeg',
      hotCues: Array(8).fill(null),
      addedAt: 1000,
    };

    const t2: TrackMetadata = {
      id: 'track-2',
      name: 'Beta - Techno Rush.wav',
      title: 'Techno Rush',
      artist: 'Beta',
      durationSec: 300,
      bpm: 136,
      beatOffsetSec: 0.02,
      camelotKey: '5B',
      musicalKey: 'C',
      fileSize: 20_000_000,
      mimeType: 'audio/wav',
      hotCues: Array(8).fill(null),
      addedAt: 2000,
    };

    await store.upsertTrack(t1);
    await store.upsertTrack(t2);
    await store.saveHotCue('track-1', {
      index: 0,
      timeSec: 16.5,
      label: 'DROP',
      color: '#ef4444',
    });

    const all = await store.getAllTracks();
    expect(all).toHaveLength(2);
    const updatedT1 = all.find((t) => t.id === 'track-1');
    expect(updatedT1?.hotCues[0]?.timeSec).toBe(16.5);

    const filtered = filterAndSortTracks(all, 'techno', 'bpm', 'asc');
    expect(filtered.map((t) => t.id)).toEqual(['track-2']);

    const sortedBpmDesc = filterAndSortTracks(all, '', 'bpm', 'desc');
    expect(sortedBpmDesc.map((t) => t.id)).toEqual(['track-2', 'track-1']);
  });
});
