package social

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

// Store persists social snapshots. Implementations must be safe for
// concurrent use and must not alias the caller's maps/slices.
type Store interface {
	Load() (Snapshot, error)
	Save(Snapshot) error
}

// StoreFromDir returns a FileStore when dataDir is non-empty and a MemoryStore
// otherwise (DATA_DIR="" selects in-memory storage).
func StoreFromDir(dataDir string) (Store, error) {
	if dataDir == "" {
		return NewMemoryStore(), nil
	}
	return NewFileStore(dataDir)
}

// ---------------------------------------------------------------------------
// FileStore

// FileStore keeps the snapshot in a single JSON file at <dataDir>/social.json.
// Writes are atomic: encode to a temp file in the same directory, fsync, close,
// then rename over the target.
type FileStore struct {
	path string
	mu   sync.Mutex
}

// NewFileStore creates dataDir if needed and returns a store backed by
// <dataDir>/social.json.
func NewFileStore(dataDir string) (*FileStore, error) {
	if dataDir == "" {
		return nil, errors.New("social: empty data dir")
	}
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, fmt.Errorf("social: create data dir: %w", err)
	}
	return &FileStore{path: filepath.Join(dataDir, "social.json")}, nil
}

// Path returns the backing file path.
func (f *FileStore) Path() string { return f.path }

// Load reads and decodes the snapshot; a missing or empty file is an empty
// snapshot.
func (f *FileStore) Load() (Snapshot, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	data, err := os.ReadFile(f.path)
	if errors.Is(err, os.ErrNotExist) {
		return emptySnapshot(), nil
	}
	if err != nil {
		return Snapshot{}, fmt.Errorf("social: read store: %w", err)
	}
	if len(bytes.TrimSpace(data)) == 0 {
		return emptySnapshot(), nil
	}
	var snap Snapshot
	if err := json.Unmarshal(data, &snap); err != nil {
		return Snapshot{}, fmt.Errorf("social: decode store: %w", err)
	}
	normalize(&snap)
	return snap, nil
}

// Save atomically replaces the store file.
func (f *FileStore) Save(snap Snapshot) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	normalize(&snap)
	data, err := json.MarshalIndent(snap, "", "  ")
	if err != nil {
		return fmt.Errorf("social: encode store: %w", err)
	}
	data = append(data, '\n')
	dir := filepath.Dir(f.path)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return fmt.Errorf("social: create data dir: %w", err)
	}
	tmp, err := os.CreateTemp(dir, ".social-*.tmp")
	if err != nil {
		return fmt.Errorf("social: create temp file: %w", err)
	}
	tmpName := tmp.Name()
	cleanup := func() {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
	}
	_ = tmp.Chmod(0o600)
	if _, err := tmp.Write(data); err != nil {
		cleanup()
		return fmt.Errorf("social: write temp file: %w", err)
	}
	if err := tmp.Sync(); err != nil {
		cleanup()
		return fmt.Errorf("social: sync temp file: %w", err)
	}
	if err := tmp.Close(); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("social: close temp file: %w", err)
	}
	if err := os.Rename(tmpName, f.path); err != nil {
		_ = os.Remove(tmpName)
		return fmt.Errorf("social: replace store: %w", err)
	}
	return nil
}

// ---------------------------------------------------------------------------
// MemoryStore

// MemoryStore is an in-process Store used when DATA_DIR is empty and in tests.
type MemoryStore struct {
	mu   sync.Mutex
	snap Snapshot
}

// NewMemoryStore returns an empty in-memory store.
func NewMemoryStore() *MemoryStore {
	return &MemoryStore{snap: emptySnapshot()}
}

// Load returns a deep copy of the stored snapshot.
func (m *MemoryStore) Load() (Snapshot, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return cloneSnapshot(m.snap), nil
}

// Save stores a deep copy of snap.
func (m *MemoryStore) Save(snap Snapshot) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	normalize(&snap)
	m.snap = cloneSnapshot(snap)
	return nil
}

func cloneSnapshot(in Snapshot) Snapshot {
	normalize(&in)
	out := Snapshot{
		Version: in.Version,
		Players: make(map[string]*Player, len(in.Players)),
		Squads:  make(map[string]*Squad, len(in.Squads)),
	}
	for id, p := range in.Players {
		if p == nil {
			continue
		}
		cp := *p
		cp.Lessons = copyStrings(p.Lessons)
		cp.Stretches = copyStrings(p.Stretches)
		cp.Explains = copyStrings(p.Explains)
		cp.Awarded = make(map[string]bool, len(p.Awarded))
		for k, v := range p.Awarded {
			cp.Awarded[k] = v
		}
		out.Players[id] = &cp
	}
	for code, q := range in.Squads {
		if q == nil {
			continue
		}
		cq := *q
		cq.Members = copyStrings(q.Members)
		out.Squads[code] = &cq
	}
	return out
}
