# CodeCollab

CodeCollab is a browser workspace for pair programming. A project holds a shared file tree, snapshots and code reviews. Each room has its own live edits, chat, whiteboard and WebRTC call. Projects start with a Main room.

## Start locally

Use Node.js 22.17 or later in the 22 series, npm and PostgreSQL 16 or 17. Create an empty database and a role allowed to create its tables. CodeCollab initializes the schema on startup. Redis, pgvector, Gemini credentials and compiler toolchains are optional.

1. Run `npm run install:all` from the repository root. This installs all three lockfiles.
2. Copy `backend/.env.example` to `backend/.env`. Point `DATABASE_URL` at your database and give `JWT_SECRET` a private random value. Generate a value with `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
3. Run `npm run dev` and open [localhost:3000](http://localhost:3000). The API health endpoint is [localhost:5000/api/health](http://localhost:5000/api/health).
4. Register, create a project, open it and create a file with a language extension. The [workspace guide](http://localhost:3000/docs) covers sharing, recovery and editor tools.

The frontend uses same-origin requests by default. Next.js proxies the development API and Socket.IO to port 5000. For separate hosts, set both public URLs in `frontend/.env.local` from the frontend example before starting or building. Use origins without an `/api` suffix. Set `FRONTEND_URL` on the server to the allowed browser origins, separated by commas.

## Working together

- Use the dashboard to find, sort, star, rename and manage projects. Stars and preferences live in the browser.
- Owners can add an editor by username or copy a room invitation. A signed link grants **project-wide editing** to anyone who signs in with it within 24 hours. Removing an editor disconnects their live sessions and invalidates existing invite links for that project.
- Create nested folders, import UTF-8 text files up to 1 MiB each, preview Markdown and download the current file or the entire project as a ZIP. ZIPs include open buffers, including unsaved edits.
- Open **Review** or click a line number to comment. Authors and project owners can resolve comments. Use **History** to name a snapshot, compare it with the editor and restore it. A restore automatically saves the previous content.
- Chat supports replies, code snippets and earlier messages. Whiteboard strokes can be undone by their author or downloaded as SVG. A board stays in server memory for ten minutes after the last participant leaves. Voice and screen sharing require browser permission and a secure context such as HTTPS or localhost. Some networks require a TURN relay, which is not bundled.

| Shortcut | Action |
| --- | --- |
| Ctrl+K or Ctrl+P | Open a file or command |
| Ctrl+Shift+F | Search saved text and jump to a matching line |
| Ctrl+B | Toggle the file tree |
| Ctrl+S | Save the active file |
| Ctrl+Shift+S | Save all changed files without conflicts |

On macOS, use Command in place of Ctrl.

### Saving and recovery

Live edits are full-text room updates. Save writes a revision to PostgreSQL. Enable **Auto save** in Settings to save local changes after a pause while connected. If overlapping edits conflict, compare both copies before choosing which to keep. This is a single-server collaboration model. It does not automatically merge simultaneous edits.

The same browser tab can recover unsaved buffers from session storage after a reload. Browser storage limits apply. Save or export before closing a tab, signing out or clearing browser data. Server restarts clear in-memory drafts and whiteboards. Use saved snapshots and regular database backups for durable history.

### Optional services

- **AI** — Set `GEMINI_API_KEY` on the backend. `GEMINI_MODEL` overrides the default generation model. Ask ranks saved project excerpts locally when a vector index is unavailable. Existing pgvector indexes can use a compatible `GEMINI_EMBEDDING_MODEL` with 768 dimensions. Indexing is not triggered by file saves. Assistant tools send the selected text or active file to Gemini. DSA review sends the solution and test cases. Flowcharts are returned as copyable Mermaid source. Avoid sending secrets.
- **Execution** — The runner, DSA execution and shell are off by default. They execute with the backend user's privileges, including host filesystem access. **Only enable on a trusted, isolated development machine where every user and every program is trusted.** Set `ENABLE_LOCAL_EXECUTION=true` with `NODE_ENV=development` and point both frontend public URLs directly at `http://127.0.0.1:5000`. Restart both services. This mode binds the backend to loopback and rejects forwarded execution. Install the required compilers and runtimes separately. A new shell gets a temporary copy of saved files. Restart the shell to refresh it. Changes made in the shell do not write back to the database.
- **Redis** — Supply `REDIS_URL` or the Upstash REST credentials to connect. Socket presence and live room state are process-local. Running multiple backend replicas requires additional synchronization.

## Docker Compose

Copy the root `.env.example` to `.env`. Generate different random hex values for `POSTGRES_PASSWORD` and `JWT_SECRET` with the command above. With an existing database volume use the password that was used to initialize it. Set `FRONTEND_URL` to the public origin. Never commit these files.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose logs -f backend
```

Open [localhost](http://localhost). Nginx routes requests to the Next.js standalone server and Express. PostgreSQL and Redis use named volumes. Stop the stack with `docker compose down`. The bundled proxy serves HTTP. Configure HTTPS before exposing the service publicly. Production host execution is disabled.

## Verification

```sh
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Set `TEST_DATABASE_URL` to a **disposable test database** to include PostgreSQL and multi-user browser scenarios. The HTTP integration suite creates and removes a temporary schema. The browser suite starts a local backend and creates test accounts and project data. It uses ports 3210 and 5210, with AI and host execution disabled. Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome build. Voice tests use simulated media.

CI runs Vitest, ESLint, Playwright with PostgreSQL, a Compose configuration check and both Docker builds. The frontend image build compiles the production Next.js app. Monaco and its workers are copied from the locked npm package at dev and build time.

## Repository

| Directory | Contents |
| --- | --- |
| `frontend/src/app` | Next.js App Router, dashboard, account pages and room layout |
| `frontend/src/components/editor` | Monaco, search, reviews, history, communication and developer tools |
| `backend/routes`, `backend/models` | Express API, membership checks and PostgreSQL operations |
| `backend/socket`, `backend/services` | Room events, WebRTC signaling, AI and trusted local execution |
| `__tests__`, `e2e` | Vitest and Playwright suites |

Created and maintained by Varun.
