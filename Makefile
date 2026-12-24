.DEFAULT_GOAL := help

.PHONY: help install i dev desktop build b build-desktop test t lint l typecheck tc check data validate cargo release clean

help:
	@echo "Warframe Builder — short commands:"
	@echo "  make i / install        Install npm workspace dependencies"
	@echo "  make dev                Run Vite frontend dev server (used by Tauri)"
	@echo "  make desktop            Run Tauri v2 desktop app in dev mode"
	@echo "  make b / build          Build all workspaces (data, engine, app)"
	@echo "  make build-desktop      Build Tauri v2 desktop installers"
	@echo "  make t / test           Run all Vitest unit & golden tests"
	@echo "  make l / lint           Run ESLint across all workspaces"
	@echo "  make tc / typecheck     Run TypeScript project-reference check"
	@echo "  make check              Run lint + typecheck + validate + test"
	@echo "  make data               Sync Wiki Lua + Public Export data bundle"
	@echo "  make validate           Validate packages/data/snapshot/"
	@echo "  make cargo              Run cargo check on Tauri crate"
	@echo "  make release V=0.2.0    Bump version across packages & Tauri"
	@echo "  make clean              Remove build outputs and tsbuildinfo files"

i: install
install:
	npm install

dev:
	npm run dev

desktop:
	npm run tauri:dev

b: build
build:
	npm run build

build-desktop:
	npm run tauri:build

t: test
test:
	npm run test

l: lint
lint:
	npm run lint

tc: typecheck
typecheck:
	npm run typecheck

check:
	npm run lint && npm run typecheck && npm run data:validate && npm run test

data:
	npm run data:sync

validate:
	npm run data:validate

cargo:
	cargo check --manifest-path apps/app/src-tauri/Cargo.toml

release:
ifndef V
	@echo "Usage: make release V=0.2.0" && exit 1
endif
	npm run release:version $(V)

clean:
	node -e "const fs=require('fs'); for (const p of ['packages/data/dist','packages/engine/dist','apps/app/dist','packages/data/tsconfig.tsbuildinfo','packages/engine/tsconfig.tsbuildinfo','apps/app/tsconfig.tsbuildinfo']) fs.rmSync(p,{recursive:true,force:true}); console.log('Cleaned build outputs.');"
