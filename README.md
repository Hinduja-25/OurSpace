# ourSpace

A real-time collaborative whiteboard. Several people can draw, write and arrange diagrams on the same board at once, with live cursors. An AI assistant turns a sentence into an editable diagram.

Everything on the canvas is an object you can select, restyle, move, resize, connect and undo, including templates and AI output. Nothing is a flat image.

## Features

- **Canvas**
  - Tools: pen, eraser, rectangle, circle, ellipse, diamond, line, arrow, text and sticky notes.
  - Arrows that start or end on a shape stay attached when the shape moves.
  - Editing: select, marquee-select, move, resize, rotate, group, lock, layer, duplicate and inline text editing.
  - Style controls for stroke, fill, width, dash, opacity and font.
  - Views: zoom at the cursor, pan, fit to screen, grid and snap.
  - Undo and redo cover only your own changes, so you never revert a collaborator's work.
- **Real-time collaboration**
  - Edits, live drag previews, cursors with names, and avatars for everyone on the board.
  - Field-level conflict handling: edits to different fields merge.
  - Offline edits queue up and replay after reconnecting, and are never applied twice.
- **Sharing and roles**
  - Every board is private. The owner invites people by email (they accept or decline) or with an expiring invitation link. Anyone else can request access, which the owner approves or rejects.
  - Roles are owner, editor and viewer. The server enforces them on every request and socket event. Role changes take effect immediately, even mid-session.
- **Notifications**
  - A bell with an unread count, delivered live over Socket.IO to every open tab and stored in MongoDB for when you're offline.
  - Invitations, answers, new collaborators, access requests and decisions, role changes, removals and deleted boards. Accept, decline, approve and reject right from the notification.
  - Repeated events never pile up duplicates, and canvas edits never notify.
- **Templates**: 10 editable templates. Flowchart, mind map, decision tree, system architecture, UML class, ERD, org chart, brainstorm, kanban and SWOT.
- **AI assistant** (Google Gemini)
  - Create a diagram from a description.
  - Brainstorm ideas onto sticky notes.
  - Edit the selection ("make all boxes the same size").
  - Organize a messy board.
  - Explain a board.
  - Results show as a preview first. Applying one is a single undo step that syncs to everyone.
- **Export and import**: PNG, SVG and JSON export. JSON import is validated by the server.
- **Works on phones and tablets**
  - A bottom tool dock and drawers that fold away.
  - Touch drawing, one-finger moves and two-finger pinch zoom.
  - Long-press opens the context menu (right-click on desktop).

## Tech stack

| Layer | Choices |
| --- | --- |
| Frontend | React 19, Vite, Tailwind CSS v4, react-konva (Konva canvas), Zustand, React Router, Socket.IO client, lucide-react |
| Backend | Node.js 20+, Express 5, Socket.IO, MongoDB with Mongoose, zod, JWT in an httpOnly cookie, helmet, express-rate-limit |
| AI | Google Gemini through `@google/genai`, with JSON-schema output |
| Tests | Vitest, Supertest, socket.io-client |

## Architecture

```
Browser (React + Konva)                       Server (Express + Socket.IO)            MongoDB
 ├─ stores: board, ui, presence, ai            ├─ REST /api/*  (auth, boards, members,  ├─ users
 ├─ sync engine: optimistic ops, queue,  ───►  │   invites, operations, import, AI)     ├─ boards
 │   retry, replay after reconnect        ◄──  ├─ Socket.IO rooms per board             ├─ boardmembers
 └─ history: per-user undo of own ops          └─ operationService  ─────────────────►  ├─ elements
                                                  (validate, authorize, dedupe,         └─ invites
                                                   version, persist)
```

- **One write path.** Every change goes through `Backend/services/operationService.js`. That covers drawing, templates, AI results and imports, whether over REST or Socket.IO. Validation, permissions, de-duplication (`opId`), versioning and persistence all live there.
- **Elements are their own documents.** Each element carries a `version` and per-field versions. An update names the version it was based on. If another user changed the same field first, the server rejects the update and returns the current element, and the client adopts it. Changes to different fields merge.
- **Shared code.** `Backend/shared/` holds:
  - element types and limits,
  - the permission matrix,
  - geometry,
  - the diagram builder and layout engine,
  - the templates.

  The backend imports these directly and the frontend imports them through the `@shared` alias. Templates and AI diagrams go through the same builder, so both produce the same kind of elements.
- **The AI returns structure, not pixels.**
  - Gemini returns a validated spec of nodes, edges, groups and a layout hint, or typed edit actions.
  - The server computes every position and size. Each AI reply is checked with zod.
  - Edit actions may only reference element IDs the model was shown.
- **Security**
  - Passwords are hashed with bcrypt (cost 12).
  - The JWT lives in an httpOnly, SameSite=Lax cookie (Secure in production).
  - A CSRF origin check runs on state-changing requests, and every body is validated with zod.
  - Rate limits apply to auth, the API, AI calls and socket writes.
  - Invitation tokens are stored only as SHA-256 hashes, and a board ID alone never grants access.
- **Performance**
  - Each element is a memoized canvas node that subscribes only to its own data.
  - Boards with 300 or more elements draw only what is on or near the screen.
  - During a drag, the local view updates once per animation frame, and collaborators get throttled previews (about 20 a second, never saved). The change saves once, when the drag ends.
  - The AI panel, templates and share dialog load the first time they are used.

## Project structure

```
Backend/
  app.js, server.js        Express app (also serves Frontend/dist in production), HTTP + Socket.IO bootstrap
  config/                  env validation (zod), MongoDB connection
  controllers/ routes/     REST endpoints
  middlewares/             auth, board access, origin check, rate limits, validation, errors
  models/                  User, Board, BoardMember, Element, Invite, BoardInvitation, AccessRequest, Notification
  realtime/                Socket.IO auth, board rooms, presence, rate limiting, per-user notification rooms
  services/                operations, conflicts, import, memberships, notifications (events, inbox, delivery channels), AI
  shared/                  code used by both backend and frontend
  validation/              zod schemas
  tests/                   unit (no database) and integration (needs MONGODB_URI_TEST)
Frontend/
  src/pages/               landing, auth, dashboard, board, join
  src/components/          canvas, workspace, ai, dashboard, ui
  src/canvas/              commands, history, gestures, sync engine, culling, export, AI client
  src/realtime/            Socket.IO board session and notification feed
  src/stores/              Zustand stores
docs/
  API.md                   REST and Socket.IO reference
  TESTING.md               running the tests, manual test checklist
```

## Running locally

Requirements: Node.js 20 or newer and a MongoDB database. A free MongoDB Atlas cluster works.

1. Install dependencies:

   ```bash
   npm ci --prefix Backend
   npm ci --prefix Frontend
   ```

2. Configure the backend. Copy `Backend/.env.example` to `Backend/.env` and fill it in:

   | Variable | Required | Notes |
   | --- | --- | --- |
   | `MONGODB_URI` | yes | Connection string of the app database. |
   | `JWT_SECRET` | yes | At least 32 random characters. |
   | `CLIENT_URL` | yes | Browser origin(s) of the app, comma-separated. Default `http://localhost:5173`. |
   | `JWT_EXPIRES_IN` | no | Session length, default `1d`. |
   | `GEMINI_API_KEY` | for AI | Key from Google AI Studio. Without it the board works and the AI panel says it isn't set up. |
   | `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | no | Default `gemini-3.5-flash`, falling back to `gemini-3.5-flash-lite`. |
   | `MONGODB_URI_TEST` | for integration tests | A separate database whose name contains `test`. |
   | `CLIENT_DIST` | no | Built frontend to serve. Production default is `../Frontend/dist`; set `none` to turn it off. |

   The frontend needs no configuration. See `Frontend/.env.example` for the optional settings.

3. Start both servers in separate terminals:

   ```bash
   npm run dev --prefix Backend    # http://localhost:5000
   npm run dev --prefix Frontend   # http://localhost:5173
   ```

   Open http://localhost:5173. Vite forwards `/api` and `/socket.io` to the backend, so the auth cookie is same-origin.

If the database is unreachable, the backend exits at startup with a clear message rather than running without one.

## Scripts

| Where | Command | What it does |
| --- | --- | --- |
| Backend | `npm run dev` | API and Socket.IO with auto-restart (nodemon). |
| Backend | `npm start` | Production start. |
| Backend | `npm test` | Unit tests. Integration tests also run when `MONGODB_URI_TEST` is set. |
| Backend | `npm run migrate:embedded` | One-off: moves elements stored inside old board documents into the elements collection. |
| Frontend | `npm run dev` | Vite dev server. |
| Frontend | `npm run build` | Production build into `Frontend/dist`. |
| Frontend | `npm test` | Unit tests: sync engine, op queue, history, culling, long press, SVG export, AI client. |
| root | `npm run build` / `npm start` | Install, build the frontend, then start the backend. For one-service deployment. |

## Deployment

The simplest setup is one web service. Express serves the API, Socket.IO and the built frontend from one origin, so cookies stay first-party and no CORS setup is needed.

**Render** (Railway is the same idea):

1. Create a **Web Service** from the repository. Leave the root directory empty.
2. Build command: `npm run build`. Start command: `npm start`.
3. Environment variables:
   - `NODE_ENV=production`
   - `MONGODB_URI`
   - `JWT_SECRET`
   - `CLIENT_URL=https://<your-service>.onrender.com`
   - `GEMINI_API_KEY`
4. In MongoDB Atlas, allow connections from the host. The network access list must include its outbound IPs, or `0.0.0.0/0` together with a strong database password.

Notes:

- The server trusts one reverse proxy in production, which suits Render, Railway and Nginx.
- Socket.IO keeps presence and the duplicate-operation cache in memory, so run **one instance**. Scaling out needs `@socket.io/redis-adapter`, and those maps would move to Redis.
- The Content-Security-Policy includes `upgrade-insecure-requests`, so serve production over HTTPS.
- Health check: `GET /api/health`.

## Testing

See [docs/TESTING.md](docs/TESTING.md). In short:

- `npm test` in each folder runs the unit tests without a database.
- Set `MONGODB_URI_TEST` to also run the REST, Socket.IO and AI-route integration suites. AI routes use a mocked Gemini client.

## Known limitations

- One server instance, as explained in the deployment notes.
- No version history beyond each user's undo stack.
- Rotation is ignored for connector anchor points and for fit-to-screen bounds.
