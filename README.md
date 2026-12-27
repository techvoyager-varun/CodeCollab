# CodeCollab [![CI Pipeline](https://github.com/techvoyager-varun/CodeCollab/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/techvoyager-varun/CodeCollab/actions/workflows/ci.yml)

**Pair programming in your browser, on your own server.** Invite a teammate to edit the same file, talk through a change and review it line by line. Save a snapshot before you experiment so you can compare versions and roll back later.

[Quick start](#quick-start) · [Screenshots](#screenshots) · [First session](#first-session) · [Shortcuts](#shortcuts) · [Configuration](#configuration) · [Testing](#testing)

[![Two people editing a TypeScript trail filter in CodeCollab, with a shared selection, file tree and room chat](docs/screenshots/workspace.png)](docs/screenshots/workspace.png)

## Screenshots

Follow the **Trail Atlas** example from the dashboard to a code review. Select any screenshot to open it at full size.

| Find a project | Review a change |
| :---: | :---: |
| [![Light theme dashboard with starred projects, language labels and member counts](docs/screenshots/dashboard.png)](docs/screenshots/dashboard.png) | [![Review panel with comments linked to three lines in trails.ts](docs/screenshots/review.png)](docs/screenshots/review.png) |
| **Compare edits** | **Preview Markdown** |
| [![A snapshot comparison highlights changes to the trail filter and sort order](docs/screenshots/history.png)](docs/screenshots/history.png) | [![Markdown source and rendered trail distances in a table side by side](docs/screenshots/preview.png)](docs/screenshots/preview.png) |

<details>
<summary>See the mobile editor</summary>

<a href="docs/screenshots/mobile.png"><img src="docs/screenshots/mobile.png" width="275" alt="Mobile editor with the file tree tucked away and workspace tools above the code"></a>

</details>

## Quick start

Clone the repository, then choose **Docker Compose** for the complete stack or **npm** to work on the app locally. Both paths support editing, chat and reviews without an AI key.

```sh
git clone https://github.com/techvoyager-varun/CodeCollab.git
cd CodeCollab
```

### Docker Compose

You need Docker with Compose and a free port 80.

1. Copy [`.env.example`](.env.example) to `.env` in the repository root.
2. Set `POSTGRES_PASSWORD` and `JWT_SECRET` to **two different random hex strings**. Run `openssl rand -hex 32` twice or use the [Node.js command below](#local-development-with-npm) twice. If you reuse a PostgreSQL volume, keep the password that initialized it.
3. Leave `FRONTEND_URL=http://localhost` for local use and start the stack.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Open [CodeCollab](http://localhost) or check [API health](http://localhost/api/health). Nginx routes requests to Next.js and Express. PostgreSQL and Redis use named volumes. Run `docker compose logs -f backend` to inspect startup or `docker compose down` to stop the stack.

The bundled proxy serves HTTP. For a public deployment, configure HTTPS and set `FRONTEND_URL` to the public origin.

### Local development with npm

Use Node.js 22.17 or later in the 22.x series, npm and PostgreSQL 16 or 17. Create an empty database and give the app's database role permission to create tables. The API initializes its schema on startup.

1. Run `npm run install:all` from the repository root to install the root, frontend and backend dependencies from their lockfiles.
2. Copy [`backend/.env.example`](backend/.env.example) to `backend/.env`. Point `DATABASE_URL` at your database and set `JWT_SECRET` to the output of this command.

   ```sh
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

3. Run `npm run dev` from the root. Open [CodeCollab](http://localhost:3000), the [workspace guide](http://localhost:3000/docs) or [API health](http://localhost:5000/api/health).

Next.js forwards `/api` and `/socket.io/` to port 5000 by default. The frontend copies Monaco and its workers from the locked npm package at development and build time.

## First session

1. **Create a project.** Sign up, select **New project**, enter a name and select **Create**. Open the project to enter its **Main** room.
2. **Start a file.** Under **Files**, select **New file**, name it `hello.ts`, type a few lines and select **Save**.
3. **Invite a teammate.** Choose **Invite → Copy invite link** or add an editor by username. To try both sides yourself, open the link in a separate browser profile and sign in with another account.
4. **Edit together.** Open `hello.ts` in both sessions. Select a line in one window to see it highlighted in the other. Click a line number to leave a comment. The comment author or project owner can resolve it in **Review**.
5. **Try a change.** Save the file, then choose **History → + Snapshot**. Edit the file and use **Compare** to inspect the difference. Save before restoring. **Restore** backs up the previous saved version first.

> **Invite links grant project-wide editing access.** Anyone who signs in with a link within 24 hours can join. Membership continues after the link expires. Removing an editor disconnects their sessions and invalidates existing invite links for that project.

## Working together

A **project** owns the files, membership, reviews and snapshots. Each **room** has its own live edits, chat, whiteboard and call.

- **Organize files.** Search and star projects, create nested folders, import UTF-8 text files up to 1 MiB each and preview Markdown. Download a single file or export the project as a ZIP, including unsaved edits in open files.
- **Discuss a change.** Reply to messages, share snippets and load earlier chat history. Sketch on the shared whiteboard, undo your own strokes or download the board as SVG.
- **Talk and share your screen.** WebRTC calls require browser permissions and HTTPS or localhost. Some networks need a TURN relay, which you supply separately.
- **Customize the editor.** Set the font size, tab width, word wrap, minimap and theme. Stars and preferences stay in your browser.

### Saving and recovery

| Where the change lives | What to expect |
| --- | --- |
| Live room | Participants see edits immediately. CodeCollab sends the full file and does not automatically merge simultaneous edits. If you see a conflict, compare both copies before choosing which to keep. |
| Browser tab | Session storage can recover unsaved work after a reload, subject to browser limits. Save or export before closing the tab, signing out or clearing browser data. |
| PostgreSQL | **Save** writes the current file. **Settings → Auto save** writes local changes after a pause while connected. Create named snapshots separately under **History** and back up the database regularly. |
| Server memory | The server keeps a whiteboard for ten minutes after the last participant leaves. Restarting the server clears in-memory drafts and whiteboards. |

### Shortcuts

Use `Command` in place of `Ctrl` on macOS.

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` or `Ctrl+P` | Find a file or command |
| `Ctrl+Shift+F` | Search saved files and jump to a matching line |
| `Ctrl+B` | Show or hide the file tree |
| `Ctrl+S` | Save the active file |
| `Ctrl+Shift+S` | Save all changed files without conflicts |

## Configuration

Keep secrets out of Git. Use the root `.env` for Compose and `backend/.env` for npm. To override frontend defaults, copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env.local`.

<details>
<summary><strong>Custom ports, separate hosts and Redis</strong></summary>

- For a custom API port, set `PORT` on the backend and `API_PROXY_URL` on the frontend, for example `http://localhost:5100`.
- For a separate API host, set `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` before starting or building the frontend. Use origins without an `/api` suffix. Set `FRONTEND_URL` on the backend to a comma-separated list of allowed browser origins.
- Redis is optional for local development. Set `REDIS_URL` or both `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to connect. Run a single backend instance because presence and live room state stay in that process.

</details>

<details>
<summary><strong>Gemini assistant and project questions</strong></summary>

Set `GEMINI_API_KEY` in the environment file for your setup. Use **AI** to explain a selection, debug code, generate tests, review a file or produce copyable Mermaid flowchart source.

**Ask** sends your question and relevant saved project excerpts to Gemini. Other tools send selected text or the active file. DSA review sends your solution and test cases. Keep secrets and private data out of these requests.

The backend accepts `GEMINI_MODEL` to override the generation model. Without a vector index, **Ask** ranks excerpts locally. An existing pgvector index requires a compatible `GEMINI_EMBEDDING_MODEL` with 768 dimensions. File saves do not trigger indexing. The supplied Compose configuration passes only the API key among these Gemini settings.

</details>

<details>
<summary><strong>Local code execution and terminal — disabled by default</strong></summary>

**Only enable this on an isolated development machine where you trust every user and program.** The runner, DSA tests and shell execute as the backend user with access to the host filesystem.

1. Install the required compilers or runtimes. Set `NODE_ENV=development` and `ENABLE_LOCAL_EXECUTION=true` in `backend/.env`.
2. Set both `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_SOCKET_URL` to `http://127.0.0.1:5000` in `frontend/.env.local`.
3. Restart both services. The backend binds to loopback and rejects forwarded execution requests. Production execution stays disabled.

Each shell starts with a temporary copy of saved files. Restart the shell to refresh that copy. Shell changes stay outside the project database.

</details>

## Testing

After `npm run install:all`, run these checks from the repository root.

```sh
npm test
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

Set `TEST_DATABASE_URL` to a **disposable PostgreSQL database** before running the tests to include database integration and multi-user browser scenarios. The HTTP tests create and remove a temporary schema. The browser tests create accounts and project data and use ports 3210 and 5210. They disable AI and host execution and simulate voice media. Set `PLAYWRIGHT_CHANNEL=chrome` to use an installed Chrome instead of downloading Chromium.

The [CI workflow](.github/workflows/ci.yml) runs Vitest, ESLint and Playwright with PostgreSQL, validates Compose and builds both Docker images. The frontend image build compiles the production Next.js app.

## Repository guide

| Path | What lives here |
| --- | --- |
| [frontend/src/app](frontend/src/app) | Next.js 16 and React 19 pages, accounts, dashboard and room layout |
| [frontend/src/components/editor](frontend/src/components/editor) | Monaco, file search, chat, reviews, snapshots and developer tools |
| [backend/routes](backend/routes) and [backend/models](backend/models) | Express API, membership checks and PostgreSQL queries |
| [backend/socket](backend/socket) and [backend/services](backend/services) | Socket.IO room events, WebRTC signaling, AI and local execution |
| [`__tests__`](__tests__) and [e2e](e2e) | Vitest and Playwright suites |

Created and maintained by [Varun](https://github.com/techvoyager-varun).
