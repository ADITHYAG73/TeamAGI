.PHONY: setup dev dev-web build test lint smoke check-secrets seed-cache deploy clean

VERSION ?= $(shell git describe --tags --always --dirty 2>/dev/null || echo dev)
COMMIT  ?= $(shell git rev-parse --short HEAD 2>/dev/null || echo none)
LDFLAGS := -s -w -X main.version=$(VERSION) -X main.commit=$(COMMIT)

setup:
	cd web && npm ci --no-audit --no-fund || npm install --no-audit --no-fund
	cd server && go mod download

build:
	cd web && npm run build
	mkdir -p server/internal/web/dist && touch server/internal/web/dist/.gitkeep
	cd server && CGO_ENABLED=0 go build -trimpath -ldflags "$(LDFLAGS)" -o bin/server ./cmd/server

dev: build
	cd server && PROVIDER=$${PROVIDER:-stub} go run ./cmd/server

dev-web:
	cd web && npm run dev

test:
	cd web && npm test
	cd server && go test -race ./...

lint:
	cd web && npm run typecheck
	cd server && go vet ./...

smoke:
	./scripts/smoke.sh $${BASE_URL:-http://127.0.0.1:8080}

check-secrets:
	./scripts/check-secrets.sh

seed-cache:
	./scripts/seed-cache.sh

deploy:
	fly deploy --remote-only

clean:
	rm -rf server/bin web/dist
	find server/internal/web/dist -mindepth 1 ! -name .gitkeep -delete
