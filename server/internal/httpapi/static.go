package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"time"
)

func init() {
	_ = mime.AddExtensionType(".webmanifest", "application/manifest+json")
	_ = mime.AddExtensionType(".js", "text/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".mjs", "text/javascript; charset=utf-8")
	_ = mime.AddExtensionType(".svg", "image/svg+xml")
	_ = mime.AddExtensionType(".woff2", "font/woff2")
}

// Static serves the embedded PWA with SPA fallback. Hashed /assets/* are
// immutable; everything else (index.html, sw.js, manifest, content/*) is
// no-cache and revalidated via a content ETag. If the frontend has not been
// built (dist holds only .gitkeep) it answers 503 with a plain message.
type Static struct {
	fsys     fs.FS
	hasIndex bool
	etags    map[string]string
}

// NewStatic indexes fsys (computing ETags once at startup).
func NewStatic(fsys fs.FS) *Static {
	s := &Static{fsys: fsys, etags: map[string]string{}}
	_ = fs.WalkDir(fsys, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		f, err := fsys.Open(p)
		if err != nil {
			return nil
		}
		defer f.Close()
		h := sha256.New()
		if _, err := io.Copy(h, f); err == nil {
			s.etags[p] = `"` + hex.EncodeToString(h.Sum(nil))[:20] + `"`
		}
		return nil
	})
	_, s.hasIndex = s.etags["index.html"]
	return s
}

// Built reports whether index.html exists.
func (s *Static) Built() bool { return s.hasIndex }

const notBuiltMsg = "TeamAGI: frontend not built. Run `make build` (or `cd web && npm run build`), then restart the server. The API is available under /api/.\n"

func (s *Static) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !s.hasIndex {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = io.WriteString(w, notBuiltMsg)
		return
	}
	name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if name == "" {
		name = "index.html"
	}
	if _, ok := s.etags[name]; ok && !hidden(name) {
		s.serveFile(w, r, name)
		return
	}
	// Unknown path: client-side routes get index.html; missing files 404.
	if ext := path.Ext(name); ext == "" || ext == ".html" {
		s.serveFile(w, r, "index.html")
		return
	}
	http.NotFound(w, r)
}

func hidden(name string) bool {
	for _, seg := range strings.Split(name, "/") {
		if strings.HasPrefix(seg, ".") {
			return true
		}
	}
	return false
}

func (s *Static) serveFile(w http.ResponseWriter, r *http.Request, name string) {
	f, err := s.fsys.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	rs, ok := f.(io.ReadSeeker)
	if !ok {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	h := w.Header()
	if strings.HasPrefix(name, "assets/") {
		h.Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		h.Set("Cache-Control", "no-cache")
	}
	if name == "sw.js" {
		h.Set("Service-Worker-Allowed", "/")
	}
	h.Set("ETag", s.etags[name])
	http.ServeContent(w, r, name, time.Time{}, rs)
}
