# Tasks — Velo

## Phase A: Desktop UI (`desktop/`)
- [x] Task: Scaffold `desktop/` with Vite, React 19, TypeScript, Tailwind CSS v4, Vitest, Lucide icons, Zustand, Socket.io-client, and Tauri v2 shell config
  - Acceptance: `npm install`, `npm run typecheck`, `npm run build` succeed cleanly
  - Verify: `npm run typecheck; npm run build`
  - Files: `desktop/package.json`, `desktop/vite.config.ts`, `desktop/tsconfig.json`, `desktop/index.html`, `desktop/src/index.css`, `desktop/src-tauri/tauri.conf.json`
- [x] Task: Build shared types, REST API client, Socket.io client, Tauri desktop bridge, RBAC/deadline/task-grouping helpers + unit tests
  - Acceptance: All pure helpers tested with Vitest; zero mock data
  - Verify: `npm test`
  - Files: `desktop/src/types/domain.ts`, `desktop/src/api/client.ts`, `desktop/src/api/socket.ts`, `desktop/src/lib/permissions.ts`, `desktop/src/lib/workspace.ts`, `desktop/src/lib/desktop.ts`, `desktop/src/lib/workspace.test.ts`
- [x] Task: Build Zustand stores (auth, workspace, chat, notifications)
  - Acceptance: Clean state transitions backed strictly by REST API + Socket events
  - Verify: `npm run typecheck`
  - Files: `desktop/src/stores/auth.store.ts`, `desktop/src/stores/workspace.store.ts`
- [x] Task: Build Login screen, 3-Pane App Shell (64px Rail + 240px Sidebar + Main Area), Boss Dashboard, and Staff Management screen
  - Acceptance: Role-gated navigation rail and views match `docs/role-*-flow.png`
  - Verify: `npm run typecheck`
  - Files: `desktop/src/pages/LoginPage.tsx`, `desktop/src/components/AppShell.tsx`, `desktop/src/pages/DashboardPage.tsx`, `desktop/src/pages/StaffPage.tsx`
- [x] Task: Build Project Split View (60% Left: 6-stage stepper, stage logs drawer, members/lead modal, task list & create/detail drawer; 40% Right: Realtime chat, pin bar, file upload, reactions, reply, right-click Message-to-Task)
  - Acceptance: Boss, Project Lead, and Member see exact role-gated buttons and modals
  - Verify: `npm run typecheck`
  - Files: `desktop/src/pages/ProjectWorkspacePage.tsx`, `desktop/src/components/ProjectChatPane.tsx`, `desktop/src/components/TaskDrawer.tsx`, `desktop/src/components/ProjectModals.tsx`
- [x] Task: Build My Tasks page, 1-1 Direct Messages page, Notifications drawer, and Global Quick Search (`Cmd/Ctrl+K`) + Quick Task (`Cmd/Ctrl+N`)
  - Acceptance: Keyboard shortcuts and all views compile cleanly and pass build + tests
  - Verify: `npm run typecheck; npm test; npm run build`
  - Files: `desktop/src/pages/MyTasksPage.tsx`, `desktop/src/pages/DirectMessagesPage.tsx`, `desktop/src/components/NotificationsDrawer.tsx`, `desktop/src/components/QuickSearchModal.tsx`, `desktop/src/App.tsx`

## Phase B: Backend Core & Realtime (`server/`)
- [x] Task: Scaffold `docker-compose.yml`, Express 5 + Prisma schema, Auth/User/Project/Task/Chat/Notification controllers & services
- [x] Task: Implement Socket.io realtime server & `node-cron` reminder engine + Supertest suite
- [x] Task: Add `.github/workflows/release.yml` for cross-platform Tauri v2 builds

## Phase C: Analytics, Responsive Redesign, Local Storage & `@mention`
- [x] Task: Add role-scoped `GET /api/analytics/overview` (Boss sees company-wide per-person stats; Staff sees personal stats only)
- [x] Task: Redesign Desktop UI in Cool Slate & Electric Indigo with Inter typography scale and responsive layouts (`1440px`, `768px`, `390px`)
- [x] Task: Add Zalo-style Desktop local file storage (`Documents/Velo/` via Tauri v2 `fs` + `opener`) and 30-day server attachment TTL (`410 Gone`)
- [x] Task: Add Zalo-style `@mention` autocomplete popover (`@All` + members) and realtime `mention` notifications
