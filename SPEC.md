# Spec: Velo — IT Project Tracker & Realtime Workspace

## 1. Objective
Build **Velo**, a cross-platform Desktop application (macOS, Windows, Linux) for IT teams and management (Boss/Admin, Project Leads, Staff) to manage the full IT project lifecycle (`Survey → Quotation → Implementation → Testing → Review → Completed`), assign granular tasks per stage, communicate in realtime (Project Chat, 1-1 Direct Messages, Message-to-Task), and receive automated Desktop Native notifications for upcoming/overdue deadlines and daily digests.

### Core Design Principles
- **Two-tier RBAC:** Global `system_role` (`boss` | `staff`) + per-project `project_role` (`lead` | `member`) appointed by `boss`.
- **Single-instance v1 simplicity:** One Express + Socket.io backend, PostgreSQL (Prisma), internal `node-cron` reminder engine, Zalo-style attachment storage (30-day temporary server TTL in `server/uploads/` + automatic local disk caching in `Documents/Velo/` via Tauri v2). No Redis, no Telegram/Email, no auto-updater in v1.
- **No static seeding / no mock data:** Database starts empty; the first `boss` account is created explicitly via a one-off CLI command (`npm run create-boss`).

---

## 2. Tech Stack
- **Desktop Client (`desktop/`):**
  - Tauri v2 (`@tauri-apps/api`, `tauri-plugin-notification`, `tauri-plugin-fs`, `tauri-plugin-opener`, tray icon via Tauri Rust core)
  - React 19 + TypeScript (strict) + Vite + Tailwind CSS v4
  - Zustand (lightweight client state) + `socket.io-client`
- **Backend (`server/`):**
  - Node.js 24 + Express 5 + TypeScript (strict)
  - Socket.io v4 (realtime chat, typing, presence, task/stage/reminder push)
  - Prisma ORM + PostgreSQL 16 (via `docker-compose.yml` locally)
  - `zod` (request validation), `bcryptjs` (password hashing), `jsonwebtoken` (JWT auth), `multer` (local file uploads), `node-cron` (reminder scheduler)
- **Testing & Quality:**
  - Vitest + Supertest (`server/`)
  - Vitest (`desktop/`)
  - TypeScript `tsc --noEmit`

---

## 3. Commands

```powershell
# Database (from repo root)
docker compose up -d db
docker compose down

# Backend (from server/)
npm install
npx prisma migrate dev --name init
npm run create-boss -- --email boss@company.com --name "Admin" --password "<secret>"
npm run dev
npm run build
npm test
npm run typecheck

# Desktop Frontend & Tauri (from desktop/)
npm install
npm run dev
npm run tauri dev
npm run build
npm run tauri build
npm test
npm run typecheck
```

---

## 4. Project Structure

```text
Velo/
├── SPEC.md
├── docker-compose.yml
├── tasks/
│   ├── plan.md
│   └── todo.md
├── server/
│   ├── prisma/
│   │   └── schema.prisma
│   ├── uploads/
│   ├── src/
│   │   ├── index.ts
│   │   ├── app.ts
│   │   ├── config/
│   │   ├── middleware/        # auth, rbac, error-handler, upload
│   │   ├── controllers/       # 1 dedicated controller per entity (thin)
│   │   │   ├── auth.controller.ts
│   │   │   ├── user.controller.ts
│   │   │   ├── project.controller.ts
│   │   │   ├── project-member.controller.ts
│   │   │   ├── task.controller.ts
│   │   │   ├── conversation.controller.ts
│   │   │   ├── message.controller.ts
│   │   │   └── notification.controller.ts
│   │   ├── services/          # business logic & optimized Prisma queries
│   │   ├── routes/            # Express routers mapped 1-to-1 to controllers
│   │   ├── socket/            # Socket.io auth, rooms, event handlers
│   │   ├── jobs/              # node-cron reminder & daily digest engine
│   │   └── scripts/           # create-boss.ts CLI bootstrap
│   └── tests/                 # Vitest + Supertest integration & unit tests
└── desktop/
    ├── src-tauri/             # Tauri v2 Rust config, tray, native notifications
    └── src/
        ├── api/               # REST client & Socket.io client
        ├── stores/            # Auth, projects, chat, notifications stores
        ├── components/        # 3-pane layout, pipeline stepper, task list, chat
        ├── pages/             # Login, Dashboard, ProjectWorkspace, MyTasks, DirectMessages
        └── lib/               # Shortcuts, Tauri tray/notification bridge
```

---

## 5. Domain Specification

### 5.1. RBAC Matrix
- **System Roles (`users.system_role`):**
  - `boss`: Full system authority. Creates/updates/archives projects, manages users, adds/removes members in any project, promotes/demotes project `lead`, transitions any project stage, assigns/edits/approves tasks, views all project chats, receives company-wide overdue alerts & daily digests.
  - `staff`: Standard employee (Dev, BA, QA, Sale). Sees only projects where they exist in `project_members`.
- **Project Roles (`project_members.project_role`, scoped per project, assigned only by `boss`):**
  - `lead`: Appointed by `boss` per project. Can update project details, transition project stages (`survey → ... → completed`), create/assign/review/approve tasks in that project, pin messages, receive team task alerts. **Cannot** add/remove project members or create/delete projects.
  - `member`: Can view assigned project, update own task status (`todo → in_progress → review → done`) and `progress_percent`, chat in project room and 1-1 DMs.

### 5.2. Project Lifecycle & Progress Formula
- **6 Stages (`ProjectStage`):** `survey`, `quotation`, `implementation`, `testing`, `review`, `completed`.
- Every stage transition logs a row in `project_stage_logs` (`project_id`, `from_stage`, `to_stage`, `changed_by`, `note`, `created_at`) and emits `project_stage_updated` to `project:{id}`.
- **Auto Progress (`projects.progress_percent`):**
  - Computed whenever a task is created, updated (`status`, `estimate_hours`, `progress_percent`), or deleted:
  - If total `estimate_hours > 0`: `round(sum(task.estimate_hours * effective_progress) / sum(task.estimate_hours))` where `effective_progress = 100` when `status === 'done'`, else `task.progress_percent`.
  - If all tasks have `estimate_hours == 0`: average of `effective_progress` across tasks (or `0` when no tasks exist).

### 5.3. Granular Tasks & My Workspace
- Each task belongs to a `project_id` and a `stage` (`ProjectStage`).
- `task_assignees` supports 1 `owner` and optional `collaborator` / `reviewer` entries (unique on `(task_id, user_id, role)`).
- `GET /api/tasks/my-tasks` returns tasks where the user is an assignee, filterable by `priority` (`low | medium | high | urgent`) and `status`, grouped client-side into `Overdue`, `Today`, `Upcoming`.

### 5.4. Realtime Chat & Message-to-Task
- **Auto-sync membership:** Adding a user to `project_members` automatically adds them to the project's `conversation_participants` and joins their active socket to `project:{id}`. Removing them revokes access and leaves the room.
- **Capabilities:** Text messages, markdown/code blocks, file/image upload (`POST /api/conversations/:id/attachments`), reply (`reply_to_id`), reactions (`message_reactions`), read receipts (`conversation_participants.last_read_message_id`), typing indicators, online presence.
- **Message-to-Task (`POST /api/messages/:id/convert-to-task`):** Boss or Project Lead converts a project message into a task (specifying `stage`, `title`, `owner_id`, `deadline`, `priority`, `estimate_hours`). Creates the task and posts a `task_card` message (`linked_task_id`) into the conversation, emitting `new_message` and `task_assigned`.
- **1-1 Direct Messages:** `POST /api/conversations/direct` finds or creates a `direct` conversation between 2 users.

### 5.5. Reminder Engine (`node-cron`)
- **Upcoming & Overdue Scanner (every 15 minutes):**
  - Checks incomplete projects/tasks (`status != 'done'`, `current_stage != 'completed'`) with `deadline` within 24h or 2h, or past `deadline` (overdue).
  - Deduplicates via `reminder_dispatches` (or `notifications` dedup key) so each threshold (`24h`, `2h`, `overdue_daily`) fires once per window.
  - Persists to `notifications` and emits `progress_reminder` to `user:{id}` (and to all `boss` users on overdue).
- **Daily Digest:**
  - `08:30` local server time: Sends staff their incomplete tasks summary; sends `boss` the list of active non-completed projects.
  - `17:00` local server time: Reminds staff to update daily task progress.

### 5.6. Database Schema (PostgreSQL / Prisma)
Tables:
- `users`: `id`, `full_name`, `email` (unique — accepts username or email, no `@` format required), `password_hash`, `avatar_url`, `system_role`, `is_active`, `last_seen_at`, `created_at`
- `projects`: `id`, `code` (unique), `name`, `client_name`, `description`, `current_stage`, `progress_percent`, `start_date`, `deadline`, `created_by`, `created_at`, `updated_at`
- `project_members`: `id`, `project_id`, `user_id`, `project_role` (`lead | member`), `added_by`, `joined_at` — unique `(project_id, user_id)`
- `project_stage_logs`: `id`, `project_id`, `from_stage`, `to_stage`, `changed_by`, `note`, `created_at`
- `tasks`: `id`, `project_id`, `stage`, `title`, `description`, `priority`, `status`, `estimate_hours`, `progress_percent`, `deadline`, `created_by`, `created_at`, `updated_at`
- `task_assignees`: `id`, `task_id`, `user_id`, `role` (`owner | collaborator | reviewer`), `assigned_at` — unique `(task_id, user_id, role)`
- `conversations`: `id`, `type` (`project | direct`), `project_id` (unique nullable), `last_message_at`, `created_at`
- `conversation_participants`: `id`, `conversation_id`, `user_id`, `last_read_message_id`, `is_muted` — unique `(conversation_id, user_id)`
- `messages`: `id`, `conversation_id`, `sender_id`, `content`, `message_type` (`text | file | image | task_card | system`), `attachment_url`, `linked_task_id`, `reply_to_id`, `is_pinned`, `created_at`
- `message_reactions`: `id`, `message_id`, `user_id`, `emoji`, `created_at` — unique `(message_id, user_id, emoji)`
- `notifications`: `id`, `user_id`, `type`, `title`, `body`, `reference_type`, `reference_id`, `dedup_key` (unique nullable), `is_read`, `created_at`

All foreign keys and filter columns (`project_id`, `user_id`, `conversation_id`, `deadline`, `created_at`, `is_read`) are explicitly indexed.

### 5.7. REST API & WebSocket Events
- **REST API:**
  - `POST /api/auth/login`, `GET /api/auth/me`
  - `GET /api/users`, `POST /api/users` (Boss creates staff/boss accounts), `PATCH /api/users/:id`
  - `GET /api/projects`, `POST /api/projects`, `GET /api/projects/:id`, `PATCH /api/projects/:id`, `DELETE /api/projects/:id`
  - `POST /api/projects/:id/members`, `PATCH /api/projects/:id/members/:userId` (promote/demote `lead`), `DELETE /api/projects/:id/members/:userId`
  - `PATCH /api/projects/:id/stage`, `GET /api/projects/:id/stage-logs`
  - `GET /api/projects/:id/tasks`, `POST /api/projects/:id/tasks`, `GET /api/tasks/my-tasks`, `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id`
  - `GET /api/conversations`, `POST /api/conversations/direct`, `GET /api/conversations/:id/messages` (cursor pagination), `POST /api/conversations/:id/messages`, `POST /api/conversations/:id/attachments`, `PATCH /api/conversations/:id/read`
  - `POST /api/messages/:id/convert-to-task`, `POST /api/messages/:id/reactions`, `PATCH /api/messages/:id/pin`
  - `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`
- **WebSocket Events:**
  - Auth via handshake JWT; server auto-joins `user:{id}` and all `project:{projectId}` + `conversation:{conversationId}` rooms.
  - `send_message` / `new_message`, `message_reaction_updated`, `messages_read`
  - `typing_start` / `typing_stop`, `presence_update`
  - `task_assigned`, `task_updated`, `project_stage_updated`, `progress_reminder`

### 5.8. Desktop UI & OS Features
- **3-Pane Layout:**
  - Pane 1 (64px Navigation Rail): Boss Dashboard, Projects, My Tasks, Direct Messages, Notifications.
  - Pane 2 (240px Sidebar): Project list with deadline status dot (Green on-track, Yellow due <=24h, Red overdue) + 1-1 DM contacts with online indicator.
  - Pane 3 (Main Split View): 60% Left (Project header, 6-stage stepper, member/lead manager for Boss, task list + quick assign) / 40% Right (Realtime project chat with file drop, `@mention`, reply, reaction, right-click "Giao thành Task").
- **Tauri v2 Native Features & Cross-Platform Packaging:**
  - Close button hides window to System Tray (tray menu: Open / Quit).
  - Native OS Notifications on `task_assigned`, `new_message` (when unfocused/mentioned), `progress_reminder`.
  - Keyboard shortcuts: `Cmd/Ctrl + K` (quick search projects/tasks/users), `Cmd/Ctrl + N` (quick assign task).
  - Cross-platform builds (`.dmg`/`.app` macOS, `.exe`/`.msi` Windows, `.AppImage`/`.deb` Linux) via GitHub Actions (`tauri-apps/tauri-action` on `macos-latest`, `windows-latest`, `ubuntu-latest`).
  - Role-based button & screen flow diagrams: `docs/velo-ui-flow.png`, `docs/role-boss-flow.png`, `docs/role-lead-flow.png`, `docs/role-member-flow.png`.

---

## 6. Code Style
- Strict TypeScript across both `server/` and `desktop/`.
- **Dedicated thin controllers:** Each controller handles only one entity, validates input with `zod`, delegates to its service, and returns HTTP JSON.
- **Query hygiene:** Always use explicit Prisma `select` / `include` (eager loading), pagination (`take`/`cursor`), and indexed `where` clauses. Zero N+1 queries.
- **No comments in source code:** Keep code self-explanatory via clear naming and types.

```ts
export class ProjectStageController {
  constructor(private readonly projectService: ProjectService) {}

  updateStage = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const payload = updateStageSchema.parse(req.body);
    const updated = await this.projectService.transitionStage(
      req.params.id,
      payload.toStage,
      payload.note,
      req.user.id,
    );
    res.json({ data: updated });
  };
}
```

---

## 7. Testing Strategy
- **Backend (`server/tests/`):** Vitest + Supertest against a dedicated test PostgreSQL database covering:
  - RBAC enforcement (`boss` vs project `lead` vs `member` vs non-member)
  - Project stage transitions & `project_stage_logs`
  - Weighted `progress_percent` calculation
  - Member add/remove auto-sync with project conversation
  - Message-to-Task conversion & cursor pagination
  - Reminder engine dedup & threshold logic (24h, 2h, overdue, daily digest)
- **Frontend (`desktop/src/**/*.test.ts`):** Vitest unit tests for task grouping (`Overdue / Today / Upcoming`), deadline status indicators, and store reducers.
- **Desktop Native:** Manual verification of Tauri v2 System Tray hide/restore and OS Notification delivery on Windows (and CI/packaging notes for macOS/Linux).

---

## 8. Boundaries
- **Always do:** Validate all API & Socket inputs with `zod`; enforce RBAC in middleware/service on every protected route; run `typecheck` and `npm test` after each task; update `SPEC.md` if schema or API contracts change.
- **Ask first:** Changing database schema after initial migration, adding major runtime dependencies, introducing Redis/S3/Telegram integrations.
- **Never do:** Auto-seed mock/dummy data into DB or UI; merge multiple entities into one controller; commit `.env` or secrets; add comments into source code.

---

## 9. Success Criteria
1. `boss` can bootstrap an account, log in, create staff accounts, create a project, add members, and appoint/revoke a `lead` per project.
2. `boss` and project `lead` can transition a project across all 6 stages with immutable `project_stage_logs`; `member` receives `403`.
3. Creating/updating tasks recalculates `projects.progress_percent` accurately by weighted `estimate_hours`.
4. Project chat auto-syncs membership, delivers realtime messages/typing/reactions/files, and converts a message into a task with an inline `task_card`.
5. `node-cron` generates deduplicated 24h/2h/overdue/daily-digest notifications and pushes `progress_reminder` over WebSocket.
6. Desktop app renders the 3-pane split layout, supports `Cmd/Ctrl + K` and `Cmd/Ctrl + N`, minimizes to System Tray on close, and fires Native OS Notifications.
7. All backend and frontend automated tests and `tsc --noEmit` pass with zero errors.

---

## 10. Environment Prerequisites & Open Questions
- **Local Toolchain Note:** `node v24.18.0`, `npm 11.16.0`, and `docker 29.8.2` are installed. **`rustc` / `cargo` are not currently installed** on this machine — Rust (`rustup`) is required to run `npm run tauri dev` / `npm run tauri build` (the React/Vite frontend and Express backend can be built and verified immediately, and the Tauri Rust shell can be scaffolded and compiled once Rust is installed).
- **Open Question:** None blocking Spec approval — ready for review before moving to Phase 2 (`tasks/plan.md`).
