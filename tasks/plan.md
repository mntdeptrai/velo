# Implementation Plan — Velo

## Architecture & Build Order
1. **Desktop UI Foundation (`desktop/`):** Vite + React 19 + TypeScript (strict) + Tailwind CSS v4 + Zustand + `socket.io-client` + Tauri v2 config (`src-tauri/`).
   - Pure API & Socket layers aligned 1:1 with `SPEC.md` Section 5.7 (zero mock data; empty states render cleanly until connected to backend).
   - Full role-gated 3-Pane Desktop UI (`Boss/Admin`, `Project Lead`, `Staff/Member`) matching `docs/role-*-flow.png`.
   - Unit tests (`vitest`) for task grouping (`Overdue / Today / Upcoming`), deadline indicator logic, and role permission helpers.
2. **Backend Core (`server/`):** Express 5 + TypeScript + Prisma + PostgreSQL (`docker-compose.yml`) + dedicated entity controllers + RBAC middleware + `create-boss` CLI.
3. **Realtime & Reminder Engine (`server/`):** Socket.io rooms, chat attachments, Message-to-Task, and `node-cron` 24h/2h/overdue/daily-digest scheduler.
4. **Cross-Platform Packaging:** `.github/workflows/release.yml` using `tauri-apps/tauri-action` for macOS, Windows, and Linux.

## Verification Checkpoints
- **Checkpoint 1 (UI Complete):** `desktop/` passes `npm run typecheck`, `npm test`, and `npm run build` with zero errors.
- **Checkpoint 2 (Backend Complete):** `server/` passes Prisma migrate, `npm run typecheck`, and Vitest + Supertest suite against PostgreSQL.
- **Checkpoint 3 (End-to-End):** Desktop connects to live backend + Socket.io; all 3 roles verified.
