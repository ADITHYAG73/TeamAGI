// Package web embeds the built PWA (Vite writes it to ./dist).
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:dist
var embedded embed.FS

// Dist returns the built frontend as a filesystem rooted at dist/. When the
// frontend has not been built it contains only .gitkeep.
func Dist() fs.FS {
	sub, err := fs.Sub(embedded, "dist")
	if err != nil {
		panic(err) // unreachable: "dist" is a valid embedded directory
	}
	return sub
}
