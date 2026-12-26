# Krikbuzz Live

A real-time cricket match centre with AI commentary, grounded match Q&A, over predictions, live leaderboard, moderated fan chat, and offline PWA support.

## Highlights

- **Real-time WebSocket Hub (`/ws`)**: Fans out every ball in **< 10 ms** locally across 50+ concurrent clients, with **replay-before-live catch-up** (`?matchId=demo&since=<seq>`) so reconnecting fans never miss or duplicate a ball.
- **Always-Live Demo Match (`demo`)**: Realistic T5 match simulator (India vs Australia) bowling every 2.5 seconds, looping endlessly while keeping sequence numbers (`seq`) **strictly monotonically increasing**.
- **Auth & Roles (M1)**: `scrypt` password hashing with per-user salts, HS256 JWT Bearer tokens, public signup strictly forced to `fan` role, server-enforced `admin` role on `POST /api/matches/:id/simulate`.
- **Accurate Ball-by-Ball Scorecard (M2)**: Computes runs, wickets, legal-ball overs, run rate, required rate, extras (wides/no-balls/byes/leg-byes), batting & bowling cards, over-by-over breakdown, and fall of wickets from persisted deliveries.
- **Over Predictions & Leaderboard (M4)**: Predict `0-5`, `6-10`, or `11+` before an over begins. Locked automatically once the first ball of that over is bowled; unique DB constraint prevents double predictions; scored immediately on over completion (**10 pts exact, 3 pts adjacent, 0 pts miss**).
- **Moderated Fan Chat (M5)**: Real-time broadcast, per-user **5 messages / 10 seconds** sliding-window rate limit (`HTTP 429`), and AI + deterministic abuse/harassment moderation (`HTTP 422`).
- **Grounded AI (M6 & G2)**:
  - One-line AI ball commentary generated asynchronously after ball broadcast (never blocks live delivery).
  - "Ask the Match" answers strictly from stored database facts, runs a numeric verification guardrail on LLM responses, and refuses out-of-scope questions (weather, career stats, future winners, trivia).
  - Automatic **AI Innings Summary with 3 highlights** when an innings completes (G2).
  - Works out of the box with zero API key (deterministic grounded engine) and automatically upgrades to **Gemini, Groq, OpenRouter, or OpenAI** when configured in `.env`.
- **Scale Out with Redis Pub/Sub (G1)**: Set `REDIS_URL` to fan out WebSocket events across multiple server instances seamlessly.
- **Bonus Features**:
  - **Wicket Push Notifications** (opt-in browser/Service Worker notifications).
  - **Offline PWA Scorecard** (installable manifest, service worker app shell cache, and `localStorage` latest scorecard snapshot).
  - **Voice "Ask the Match"** (Web Speech API microphone input).

## Quick Start

```bash
# 1. Install dependencies
npm install
npm --prefix client install

# 2. Build the React PWA client
npm run build

# 3. Start Krikbuzz Live (API + WebSocket hub + Simulator + Web Client)
npm start
```

Open **http://localhost:3000** in your browser.

### Optional: Environment Variables

Copy `.env.example` to `.env` to customize:

- `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OPENAI_API_KEY` for live LLM commentary, moderation, summaries, and Q&A.
- `REDIS_URL=redis://localhost:6379` to scale the WebSocket hub across multiple instances (`PORT=3001 INSTANCE_ID=a` and `PORT=3002 INSTANCE_ID=b`).
- `SIMULATOR_ONE_RUN_DELAY_MS=10000`, `SIMULATOR_TWO_RUN_DELAY_MS=15000`, `SIMULATOR_THREE_RUN_DELAY_MS=20000`
- `SIMULATOR_BOUNDARY_DELAY_MS=25000`, `SIMULATOR_WICKET_DELAY_MS=45000`

### Demo Credentials

- **Fan**: `fan@krikbuzz.live` / `Fan@123`
- **Admin**: `admin@krikbuzz.live` / `Admin@123`

(You can also sign up any new fan account directly in the app — new accounts are always assigned `role: "fan"` server-side.)

## Vercel Deployment

The repository includes a Vercel serverless API entrypoint and frontend build configuration.

1. Import `Manoj3663/Krikbuzz` into Vercel.
2. Set `MYSQL_URL` (or `DATABASE_URL`) to a hosted MySQL connection string.
3. Set a strong `JWT_SECRET`.
4. Optionally configure an AI provider key.
5. Deploy normally; `vercel.json` builds the client and routes `/api/*` to `api/index.js`.

`MYSQL_URL` or `DATABASE_URL` enables the MySQL store. Without either variable, local runs continue using SQLite. TLS certificate verification is enabled by default for hosted MySQL; if your provider uses a private or self-signed CA, set `MYSQL_SSL_CA` to its PEM certificate. `MYSQL_SSL=false` disables TLS and should only be used for local development.

Vercel functions cannot run a permanent WebSocket or simulator process. The browser therefore uses the existing `/api/matches/:id/balls?since=<seq>` endpoint as a fallback when WebSocket connections are unavailable. Keep a separate persistent worker for scheduled automatic deliveries if continuous autonomous match progression is required; manual `POST /api/matches/:id/simulate` actions remain available to admins.

## API Contract

| Method & Path | Auth | Description |
| --- | --- | --- |
| `GET /api/health` | Public | Returns `{ "status": "ok", ... }` |
| `POST /api/auth/signup` | Public | `{ email, password, name }` → `{ token, user }` (`role: "fan"`) |
| `POST /api/auth/login` | Public | `{ email, password }` → `{ token, user }` |
| `GET /api/auth/me` | Bearer | Returns authenticated user |
| `GET /api/matches` | Public | Lists matches with full computed scorecards |
| `GET /api/matches/:id` | Public | Full match scorecard & innings summaries |
| `GET /api/matches/:id/balls?since=<seq>` | Public | `{ balls: [...] }` strictly after `seq` in ascending order |
| `WS /ws?matchId=<id>&since=<seq>` | Public | Replays missed balls in order, then streams live `{ type: "ball", seq, ... }` |
| `POST /api/matches/:id/predictions` | Bearer | `{ innings, over, bucket }` (`0-5`, `6-10`, `11+`); locks when over starts |
| `GET /api/matches/:id/predictions/me` | Bearer | Authenticated user's predictions & scores |
| `GET /api/matches/:id/leaderboard` | Public | Live ranked prediction leaderboard |
| `GET /api/matches/:id/chat?limit=50` | Public | Recent fan chat history |
| `POST /api/matches/:id/chat` | Bearer | `{ text }` — 5 msgs/10s (`429`), AI moderation (`422`) |
| `POST /api/matches/:id/ask` | Optional | `{ question }` → `{ answer, grounded, refused, asOfSeq }` |
| `POST /api/matches/:id/simulate` | **Admin only** | Bowl ball (or optional `action: "pause" \| "resume" \| "reset" \| "over"`, `outcome`) |

## Running Tests

```bash
npm test
```

Runs:
- **Unit tests** (`tests/unit.test.js`): scorecard math (wides/no-balls/byes/wickets/RR), prediction locking & scoring, JWT tamper rejection, rate limiter, moderation, grounded Q&A & refusals.
- **Contract & load tests** (`tests/contract.test.js`): every API contract endpoint, **50 concurrent WebSocket clients** latency check (< 1 s), disconnect + missed balls + **reconnect replay-before-live** ordering, predictions scoring, chat 422/429, G2 innings summary, and AI Q&A guardrails.

## Architecture Walkthrough Notes

### How a reconnecting fan never misses a ball
1. Every delivery is written atomically inside a SQLite `BEGIN IMMEDIATE` transaction with a strictly increasing integer `seq`.
2. The client tracks `lastSeq` from every received ball.
3. On reconnect, it connects to `/ws?matchId=demo&since=<lastSeq>`.
4. In `server/wsHub.js`, the socket enters `replaying` mode with a per-client `pendingQueue`. The hub streams every persisted ball where `seq > since` in ascending order, drains `pendingQueue` deduplicating any `seq <= lastSentSeq`, switches the socket to `live`, and emits `{ type: "synced" }`.

### How we stop the AI from inventing stats
1. All match stats are deterministically aggregated from the stored `balls` table into a structured `factSheet`.
2. Clearly out-of-scope questions (weather, toss, career stats, future winners, trivia) are refused immediately.
3. When an external LLM is enabled, it receives ONLY the `factSheet` JSON with strict grounding instructions, and a **post-generation numeric guardrail** extracts every number in the reply and verifies it exists in the `factSheet` — falling back to the deterministic verified solver if any unverified number appears.

### What breaks first at 100,000 fans (and how we scale it)
1. **Single-process WebSocket memory & event-loop saturation**: One Node process handles ~10k–25k sockets cleanly; at 100k, scale horizontally behind an L7 load balancer (sticky optional, stateless JWT) with **Redis pub/sub** (already supported via `REDIS_URL`) fanning out once to each hub node.
2. **SQLite write lock & local disk sharing**: Use **MySQL** (with read replicas for replay queries) and cache recent balls (`seq > N`) in **Redis Streams** so 100k simultaneous reconnects after a brief outage don't stampede the primary DB.
3. **Thundering-herd reconnects & HTTP polling**: Use jittered exponential backoff on client reconnects (implemented in `useMatchSocket.ts`) and serve static scorecards/snapshots through a CDN with 1-second micro-caching.
4. **Broadcast serialization**: Pre-serialize each ball JSON once per match event (already done in `wsHub.js`) and batch/drop non-critical fan chat fan-out before ever delaying ball delivery.
