import React from 'react';
import { FolderOpen, FileAudio, Search, Music2, ArrowUpDown } from 'lucide-react';
import type { DeckId, TrackMetadata } from '../audio/types';
import { filterAndSortTracks, type SortDirection, type SortField } from '../library/libraryStore';

interface LibraryDrawerProps {
  tracks: TrackMetadata[];
  searchQuery: string;
  sortBy: SortField;
  sortDir: SortDirection;
  supportsDirectoryPicker: boolean;
  onSearchChange: (q: string) => void;
  onSortChange: (field: SortField) => void;
  onMountFolder: () => void;
  onAddFiles: (files: FileList) => void;
  onLoadDemoTracks: () => void;
  onLoadTrackToDeck: (trackId: string, deckId: DeckId) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const LibraryDrawer: React.FC<LibraryDrawerProps> = ({
  tracks,
  searchQuery,
  sortBy,
  sortDir,
  supportsDirectoryPicker,
  onSearchChange,
  onSortChange,
  onMountFolder,
  onAddFiles,
  onLoadDemoTracks,
  onLoadTrackToDeck,
}) => {
  const visible = filterAndSortTracks(tracks, searchQuery, sortBy, sortDir);

  return (
    <section
      data-testid="library-drawer"
      className="library-drawer"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files?.length) {
          onAddFiles(e.dataTransfer.files);
        }
      }}
    >
      <div className="library-toolbar">
        <div className="library-actions">
          {supportsDirectoryPicker && (
            <button type="button" className="action-btn primary" onClick={onMountFolder}>
              <FolderOpen size={15} />
              Mount Music Folder
            </button>
          )}
          <label className="action-btn">
            <FileAudio size={15} />
            Add Audio Files
            <input
              type="file"
              accept="audio/*"
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files?.length) onAddFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            className="action-btn"
            onClick={onLoadDemoTracks}
            title="Synthesize two local 124/128 BPM demo club beats so you can mix immediately"
          >
            <Music2 size={15} />
            Load Demo Beats
          </button>
        </div>

        <div className="search-box">
          <Search size={14} className="text-slate-400" />
          <input
            type="search"
            aria-label="Search local tracks"
            placeholder="Search title, artist, BPM, or Camelot key..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="library-empty">
          <p>
            No local tracks in your crate yet. Mount a music folder from your PC, drag &amp; drop MP3/WAV/FLAC/M4A files here, or click <strong>Load Demo Beats</strong> to test right away.
          </p>
        </div>
      ) : (
        <div className="library-table-wrap">
          <table className="library-table">
            <thead>
              <tr>
                <th>
                  <button type="button" className="sort-th" onClick={() => onSortChange('title')}>
                    Title <ArrowUpDown size={11} />
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => onSortChange('artist')}>
                    Artist <ArrowUpDown size={11} />
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => onSortChange('bpm')}>
                    BPM <ArrowUpDown size={11} />
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => onSortChange('key')}>
                    Key <ArrowUpDown size={11} />
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => onSortChange('duration')}>
                    Time <ArrowUpDown size={11} />
                  </button>
                </th>
                <th>Load</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr key={t.id}>
                  <td className="col-title">{t.title}</td>
                  <td className="col-muted">{t.artist}</td>
                  <td className="col-mono">{t.bpm > 0 ? t.bpm.toFixed(1) : '--'}</td>
                  <td>
                    <span className="key-pill">{t.camelotKey}</span>
                  </td>
                  <td className="col-mono">{formatDuration(t.durationSec)}</td>
                  <td className="col-actions">
                    <button
                      type="button"
                      className="load-deck-btn deck-a"
                      onClick={() => onLoadTrackToDeck(t.id, 'A')}
                    >
                      A
                    </button>
                    <button
                      type="button"
                      className="load-deck-btn deck-b"
                      onClick={() => onLoadTrackToDeck(t.id, 'B')}
                    >
                      B
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
