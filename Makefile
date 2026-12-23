.PHONY: install dev build start test install-app uninstall-app

install:
	cd server && npm install
	cd frontend && npm install

# Server on :8100 (auto-reload) + Vite on :5179 with /api proxied.
dev:
	(cd server && npm run dev) & (cd frontend && npm run dev); wait

build:
	cd frontend && npm run build

# One process on http://localhost:8100 serving the built UI.
start: build
	cd server && npm start

test:
	cd server && npm test

# Desktop app: app-menu launcher + systemd user service (desktop/install.sh).
install-app:
	desktop/install.sh

uninstall-app:
	desktop/install.sh --uninstall
