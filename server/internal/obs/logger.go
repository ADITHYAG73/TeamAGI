// Package obs holds the structured logger and the in-process metrics registry.
package obs

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"log/slog"
	"strings"
)

// NewLogger builds a slog.Logger. format is "json" or "text"; level is
// debug|info|warn|error (unknown values fall back to info).
func NewLogger(w io.Writer, level, format string) *slog.Logger {
	opts := &slog.HandlerOptions{Level: ParseLevel(level)}
	var h slog.Handler
	if strings.EqualFold(format, "json") {
		h = slog.NewJSONHandler(w, opts)
	} else {
		h = slog.NewTextHandler(w, opts)
	}
	return slog.New(h)
}

// ParseLevel maps a level name to slog.Level.
func ParseLevel(s string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

// Hasher produces short salted hashes so logs can correlate a client or an
// answer without ever storing the raw value. The salt is per process.
type Hasher struct{ salt []byte }

// NewHasher returns a Hasher with a random per-process salt.
func NewHasher() *Hasher {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt)
	return &Hasher{salt: salt}
}

// Short returns the first 12 hex chars of sha256(salt || v).
func (h *Hasher) Short(v string) string {
	sum := sha256.New()
	sum.Write(h.salt)
	sum.Write([]byte(v))
	return hex.EncodeToString(sum.Sum(nil))[:12]
}

// SHA12 is an unsalted sha256 prefix (used for answer fingerprints, which the
// architecture doc specifies as answer_sha256[:12]).
func SHA12(v string) string {
	s := sha256.Sum256([]byte(v))
	return hex.EncodeToString(s[:])[:12]
}
