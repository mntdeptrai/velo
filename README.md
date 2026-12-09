# Velo — IT Project Tracker & Realtime Workspace

Cross-platform desktop application (**macOS, Windows, Linux**) built with **Tauri v2 + React + TypeScript + Tailwind CSS** and **Express + Socket.io + Prisma + PostgreSQL**.

## Features
- **6-Stage Project Lifecycle:** Survey → Quotation → Implementation → Testing → Review → Completed (with immutable stage logs & weighted task progress).
- **2-Tier RBAC:** Global `boss` / `staff` + per-project `lead` / `member`.
- **Role-Scoped Analytics:** Boss sees company-wide & per-person task stats; Staff sees personal task stats.
- **Realtime Chat:** Project rooms & 1-1 DMs, `@mention` autocomplete (`@All` + members), reactions, reply, pin, Message-to-Task, and Zalo-style local attachment storage (`Documents/Velo/`) with 30-day server TTL.
- **Native Desktop:** System Tray background running, OS notifications with chime, and `node-cron` deadline reminders (`24h`, `2h`, overdue, `08:30`, `17:00`).

## Local Setup

```powershell
# 1. Start PostgreSQL
docker compose up -d db

# 2. Backend
cd server
copy .env.example .env
npm install
npx prisma migrate dev --name init
npm run create-boss -- --email admin --name "Admin" --password "YourPassword123"
npm run dev

# 3. Desktop App (new terminal)
cd desktop
npm install
npm run tauri dev
```

## Cross-Platform Release Builds
Push a version tag (e.g. `v0.1.0`) or run **Actions → Release Desktop (macOS, Windows, Linux)** in GitHub to build `.exe`/`.msi`, `.dmg`, and `.AppImage`/`.deb`.
