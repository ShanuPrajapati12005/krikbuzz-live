<div align="center">

<img src="public/icon.svg" width="84" height="74" alt="Krikbuzz Live logo" />

<h1>Krikbuzz Live</h1>

<p><strong>AccioJob India AI Open Hackathon · Round 2 · Full Stack Developer</strong></p>
<p>A mobile-first, always-running simulated T10 cricket match centre with <strong>real-time WebSocket delivery</strong>, <strong>ordered disconnect replay</strong>, <strong>over predictions &amp; leaderboards</strong>, <strong>AI-moderated fan chat</strong>, and <strong>scorecard-grounded Gemini AI commentary &amp; Q&amp;A</strong>.</p>

<p>
  <a href="https://krikbuzz-live-qb78.onrender.com"><strong>🌐 Open Live Demo (<code>demo</code>)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://krikbuzz-live-qb78.onrender.com/?match=rivals"><strong>🏟️ Second Series (<code>rivals</code>)</strong></a>
  &nbsp;·&nbsp;
  <a href="https://krikbuzz-live-qb78.onrender.com/api/health"><strong>💓 Health Check</strong></a>
  &nbsp;·&nbsp;
  <a href="ARCHITECTURE.md"><strong>📐 Architecture</strong></a>
</p>

<p>
  <img src="https://img.shields.io/badge/Node.js-24.14+-0a2148?style=flat-square&logo=node.js&logoColor=white" alt="Node.js 24.14+" />
  <img src="https://img.shields.io/badge/React-19-1d4ed8?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/SQLite-WAL-0a2148?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite WAL" />
  <img src="https://img.shields.io/badge/WebSocket-WSS%20Live-0284c7?style=flat-square" alt="WSS Live" />
  <img src="https://img.shields.io/badge/Gemini-3.5%20Flash--Lite-2563eb?style=flat-square&logo=google&logoColor=white" alt="Gemini 3.5 Flash-Lite" />
  <img src="https://img.shields.io/badge/50%20Clients-p95%20217%20ms-0f766e?style=flat-square" alt="50 Clients p95 217 ms" />
</p>

<br />

<table>
  <tr>
    <th align="center">🚀 Live Link</th>
    <th align="center">What to Try</th>
  </tr>
  <tr>
    <td align="center"><a href="https://krikbuzz-live-qb78.onrender.com"><strong>krikbuzz-live-qb78.onrender.com</strong></a></td>
    <td align="center"><strong>India vs Australia</strong> (<code>demo</code>) · Always-running simulated T10</td>
  </tr>
  <tr>
    <td align="center"><a href="https://krikbuzz-live-qb78.onrender.com/?match=rivals"><strong>/?match=rivals</strong></a></td>
    <td align="center"><strong>England vs South Africa</strong> (<code>rivals</code>) · Separate log, chat &amp; board</td>
  </tr>
  <tr>
    <td align="center"><a href="https://krikbuzz-live-qb78.onrender.com/api/health"><strong>/api/health</strong></a></td>
    <td align="center">Returns <code>{"status":"ok"}</code> (keep-alive via <code>cron-job.org</code>)</td>
  </tr>
</table>

<p><sub><strong>Guest access</strong> works with no login. Use <strong>Sign in → Try as a demo fan</strong> to predict overs, chat and earn points.<br />
<strong>Transparency:</strong> All teams, players, events, win estimates and tracking coordinates are <strong>simulated</strong> (no real-world cricket feed).<br />
<em>Hosting note:</em> Deployed on Render Free (<code>cron-job.org</code> keep-alive). Render Free has no persistent disk, so container restarts/redeploys reset SQLite data.</sub></p>

</div>

---

### 🛠️ Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend & PWA** | React 19, esbuild, Base UI, Lucide Icons, custom responsive CSS (light/dark, mobile-first), Brotli precompression, Service Worker (offline scorecard) |
| **Backend & Realtime** | Node.js 24.14+, Express 5, native `ws` WebSocket hub, `cron-job.org` keep-alive |
| **Persistence** | SQLite (WAL mode) via `node:sqlite`, single-transaction scoring & replay log |
| **AI & Guardrails** | Google Gemini (`gemini-3.5-flash-lite`) with JSON Schema closed-enum validation + deterministic server facts & fail-closed moderation |
| **Scaling & Extras** | Redis Pub/Sub optional 2nd WS gateway (G1), Web Push (`web-push`, VAPID), Web Speech voice input, Playwright + axe WCAG tests |
| **Deployment** | Docker (`node:24-bookworm-slim`, non-root user), Render Web Service, GitHub Actions CI |

## How it works (Architecture & Workflows)

### 1. System architecture

One Node 24.14+ process serves the React PWA, REST API, match-scoped WebSocket hub, continuous T10 simulator (~2.7 s per ball), SQLite WAL persistence, optional Gemini AI adapter, and Web Push alerts on a single origin.

```mermaid
flowchart TD
  Client["Mobile / Desktop Browser (React PWA + SW)"]
  Sim["T10 Simulator (~2.7s tick)"]
  API["Express 5 REST API (Auth, Picks, Chat, Ask, Admin)"]
  Game["Scoring Engine (server/game.js)"]
  DB[("SQLite WAL (deliveries, picks, chat, users, summaries)")]
  Hub["Primary WebSocket Hub (/ws)"]
  AI["Gemini 3.5 Flash-Lite Adapter (Enum Schema)"]
  Push["Web Push Worker (VAPID, demo wickets)"]
  Redis["Optional Redis Pub/Sub (G1)"]
  GW["Optional Read-Only WS Gateway (server/gateway.js)"]

  Sim --> Game
  API -->|"Admin simulate"| Game
  Game -->|"BEGIN IMMEDIATE tx"| DB
  DB --> Hub
  Hub -->|"ball / chat / commentary / summary"| Client
  Client -->|"HTTPS + Bearer token"| API
  API --> DB
  Client <-->|"WSS /ws?matchId=...&since=..."| Hub
  DB -.->|"Ordered replay"| Hub
  Game -.->|"Async commentary & recap"| AI
  API -->|"Grounded Q&A & moderation"| AI
  AI -->|"Validated choice only"| DB
  AI -->|"commentary / summary frame"| Hub
  Game -.->|"setImmediate on wicket"| Push
  Hub -.-> Redis
  Redis -.-> GW
  DB -.->|"Read-only WAL replay"| GW
  GW -.->|"WSS fans"| Client
```

- **Single source of truth:** Every score update, delivery log row, over settlement and innings summary commits in one SQLite transaction before any WebSocket frame is sent.
- **No AI blocking live play:** Clients get the factual scorecard line immediately; Gemini commentary and innings recaps arrive asynchronously as separate `commentary` / `summary` frames.
- **Optional horizontal WS extension (G1):** The primary publishes events to Redis Pub/Sub so a read-only gateway can serve extra WebSocket clients from the same local WAL disk (verified in CI with 25 sockets per hub).

### 2. Live delivery & reconnect replay workflow

When a fan drops off the network and returns, they recover **every missed delivery strictly in order** with no gaps, no duplicates and no cross-match leakage.

```mermaid
sequenceDiagram
  participant S as "Simulator / Engine"
  participant DB as "SQLite WAL"
  participant H as "WebSocket Hub"
  participant C as "Fan Browser (client/replay.js)"

  S->>DB: Commit ball #141 (tx)
  DB-->>H: Broadcast ball #141
  H-->>C: {"type":"ball","seq":141,...}
  Note over C: Browser saves cursor seq=141
  Note over C: Network drops (balls #142, #143, #144 occur)
  C->>H: Reconnect /ws?matchId=demo&since=141&view=scorecard
  Note over H: Socket enters replaying=true (skips live broadcasts)
  H->>DB: Read batch seq > 141 (limit 100)
  DB-->>H: Balls #142, #143, #144
  H-->>C: Stream #142, #143, #144 in ascending seq
  H->>DB: Check empty tail + snapshot (same read tx)
  Note over H: Send optional sync frame & flip replaying=false (no await)
  H-->>C: {"type":"sync", match, chat, leaderboard, recap}
  S->>DB: Commit ball #145
  H-->>C: Live {"type":"ball","seq":145,...}
```

- **Zero race window:** Checking for an empty replay tail and flipping `replaying = false` happen in one synchronous event-loop turn — a new ball cannot slip between replay and live mode.
- **Client safety:** Duplicates are ignored and any sequence gap triggers a fresh replay reconnect. Standard `/ws` clients receive the exact original protocol without needing `view=scorecard`.

### 3. Fan & admin workflow

```mermaid
flowchart LR
  Open["Open / or /?match=rivals"] --> Guest["Guest Access: Live score, Scorecard, Insights, Players, Q&A, Leaderboard"]
  Guest --> Auth{"Sign in"}
  Auth --> Demo["Try as a demo fan (unique fan account)"]
  Auth --> Return["Signup / Login (scrypt + opaque Bearer token)"]
  Auth --> Admin["Admin Account (server-assigned role)"]

  Demo --> FanActions
  Return --> FanActions
  FanActions["Fan Actions"] --> Predict["Predict upcoming over (0-5 / 6-10 / 11+)"]
  Predict --> Lock["Locks on 1st ball (even Wd/Nb)"]
  Lock --> Settle["Over ends: 10 exact / 3 adjacent / 0 other"]
  Settle --> Board["Live Leaderboard update"]

  FanActions --> Chat["Fan Chat (per match)"]
  Chat --> Rate{"5 msgs / 10s?"}
  Rate -->|"6th"| R429["HTTP 429"]
  Rate -->|"Within limit"| Mod{"Local + AI Moderation"}
  Mod -->|"Abuse"| R422["HTTP 422"]
  Mod -->|"Provider down"| R503["HTTP 503 (fail-closed)"]
  Mod -->|"Clean"| Broadcast["Save & broadcast to match"]

  Admin --> Panel["Admin Panel: watching count, AI status, votes, reports"]
  Admin --> SimBtn["POST /simulate (Fan gets 403)"]
  Admin --> ModBtn["Dismiss / Remove / Block chat"]
```

### 4. Grounded AI & guardrail flow

The model **never owns or invents a number**. All stats are computed deterministically by the server from stored deliveries.

```mermaid
flowchart TD
  Q["Fan question or ball event"] --> Local["Server intent check & deterministic facts (getFacts)"]
  Local -->|"Unsupported / unknown player / prompt injection"| Refuse["Immediate refusal (supported: false)"]
  Local -->|"Supported intent or ball candidates"| Schema["Gemini JSON Schema (closed enum / candidate IDs)"]
  Schema --> Validate{"Matches allowed enum / distinct IDs?"}
  Validate -->|"Yes"| Attach["Attach server-computed facts & mark source: gemini"]
  Validate -->|"No / Timeout / 429"| Fallback["Commentary/Ask: scorecard fallback | Chat: fail-closed 503"]
```

## Hackathon requirements map (M1–M7, G1–G2, Bonuses)

| ID | Requirement | Status & Evidence |
| --- | --- | --- |
| **M1** | Auth & roles | Salted `scrypt`, hashed opaque Bearer tokens, server-enforced `fan`/`admin` roles (fan `simulate` returns `403`). |
| **M2** | Live feed & data model | Continuous `demo` T10 (~2.7 s) + separate `rivals` series, SQLite WAL, legal-ball overs, wides/no-balls/wickets/innings rollover without resetting `seq`. |
| **M3** | Realtime & replay | Match-scoped `/ws`, ordered replay before live. **Verified live on Render:** `50` simultaneous WSS clients, `250/250` deliveries, `min 145 ms`, `p95 217 ms`, `max 221 ms`, `3` missed replayed in order, live resumed. |
| **M4** | Predictions & leaderboard | One pick per fan per upcoming over (`0-5`, `6-10`, `11+`), locks on first ball (even extra), `10/3/0` scoring, live all-time & 7-day standings. **Verified live:** create `201`, duplicate `409`, locked over `409`. |
| **M5** | Fan chat & moderation | Per-match real-time chat, rolling `5/10s` (`429`), English/Hindi/Hinglish abuse check (`422`), fail-closed `503` on provider outage, report/block tools. **Verified live:** clean `201`, burst `422×5 + 429`. |
| **M6** | Grounded AI | Async per-ball commentary, grounded Q&A refusing unknown/adversarial queries. **Verified live on Render:** Gemini 3.5 Flash-Lite returned `AI + scorecard` on Ask, `27` provider successes and `20/77` Gemini-commented balls in one round (*4 rate-limit errors / 23 skipped under free quota; scorecard fallback kept feed unblocked*). |
| **M7** | Product quality | Mobile-first responsive UI (320–1366 px), keyboard nav, visible focus, light/dark themes, dedicated routes, Brotli bundles, axe WCAG checks (`0` violations in automated suite). **Verified live** guest UI on both fixtures (`0` error banners / console errors). |
| **G1** | Redis Pub/Sub (2 hubs) | CI-verified (`npm run test:redis`) with 25 sockets per hub sharing one local WAL file. *Not a multi-host production deployment.* |
| **G2** | AI innings summary | **Verified live on Render:** `recapSource=gemini`, `3` distinct verified highlight IDs ranked per innings. |
| **Bonus** | Push, PWA offline, Voice | `VAPID` public key exposed live; offline scorecard & SW tested in Chrome. *Physical-phone background Web Push & mic voice input still need device verification.* |

## Run locally

Use Node.js 24.14 or later. The database is created on first start. One process serves the React build, API and WebSocket on the same origin.

```sh
npm ci
npm run build
npm test
npm start
```

Open [India vs Australia](http://127.0.0.1:3000) or [England vs South Africa](http://127.0.0.1:3000/?match=rivals). If dependencies are already installed, `npm run dev` builds and starts the app. Changes to client code need a rebuild. A browser reconnect uses the optional `view=scorecard` WebSocket parameter to request a final sync frame with the matching scorecard. Standard WebSocket clients keep the original protocol. Node may show an experimental SQLite warning.

## Configuration and test logins

Run `npm run setup:local` after `npm ci` to create an ignored `.env` with a random local admin password and Web Push keys. It leaves an existing file unchanged. Alternatively copy [.env.example](.env.example) and supply your own values. Use a real contact address for VAPID on a live host. Keep secrets in the hosting provider's environment settings.

| Variable | Purpose |
| --- | --- |
| HOST and PORT | Defaults to 127.0.0.1 and 3000. For a container bind 0.0.0.0. |
| PUBLIC_URL | Set the deployed HTTPS origin, without a path, to enable canonical links, the Open Graph stadium image and the sitemap at `/sitemap.xml`. Leave empty for local development. |
| DB_PATH | Defaults to data/krikbuzz.sqlite. Use a mounted volume in production. |
| TRUST_PROXY | Leave at 0 unless there is exactly one trusted proxy. |
| GEMINI_API_KEY and GEMINI_MODEL | Enable the Gemini adapter on the server. Default model is gemini-3.5-flash-lite. Budget for one request per live delivery (about 32,000 per day per continuously covered fixture) plus moderation, questions and summaries. |
| AI_WHILE_WATCHING | Local setup sets 1 to save quota while nobody is connected. The simulator still stores a factual line on every delivery. Set 0 for continuous Gemini calls on `demo`. The second fixture uses Gemini when watched. A Redis publisher enables calls for both fixtures because viewers may connect to the other hub. |
| VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY | Enable background wicket notifications. Keep the same key pair between restarts. |
| REDIS_URL, REDIS_CHANNEL, GATEWAY_PORT | Optional second WebSocket hub on the same host. The gateway defaults to port 3001. |
| ADMIN_EMAIL and ADMIN_PASSWORD | Optional first-run admin provision. Use a new email and a unique password of at least 14 characters. |

- **Guest** — Open the home page directly. Scores, Q&A, recent chat and the leaderboard are public.
- **Test fan** — Choose **Sign in → Try as a demo fan**. Each tester gets a fresh fan account through the normal signup route, so two judges can predict the same over independently. The browser generates a random address under `demo.test` and a disposable password. Only the session token is saved in the browser. Use **Account → Save demo account** to keep the same fan id, picks and points with your own credentials. Without conversion, access ends on sign-out or session expiry. The account, chat messages and predictions remain in the demo database.
- **Returning fan** — Choose **Sign in → New here? Create an account** with a display name, unique email and an 8–128 character test password. Sign out and sign back in with the same details to test the login route.
- **Admin** — For local setup sign in with `admin@krikbuzz.test` and the generated `ADMIN_PASSWORD` from your private `.env`. Open the profile menu for the admin panel, connection count, model status, next-over votes and simulation control. For a live deployment set both admin variables before starting. The first boot creates that account. Later restarts preserve the stored credentials. The app refuses to promote an existing fan with that email. Use a local test instance to verify manual simulation. Never put the real admin credentials in a public repo.

## Contract

The required public match is `demo`. The second match is `rivals`. Each emits a ball approximately every 2.7 seconds and starts a new round after the chase. Over numbers in predictions start at 1. The delivery label 2.1 is the first ball of over 3. One over is open for predictions at a time.

| Method and route | Body or result |
| --- | --- |
| GET /api/health | `{"status":"ok"}` |
| POST /api/auth/signup | email, password, name → token, user |
| POST /api/auth/login | email, password → token, user |
| GET /api/matches | matches array with current state and nextOver |
| GET /api/matches/:id/balls?since=42 | balls after 42 in ascending sequence order |
| WS /ws?matchId=demo&since=42 | JSON frames with type ball and increasing seq. Chat and commentary use distinct types. |
| POST /api/matches/:id/predictions | innings, over, bucket. Optional round prevents stale picks after rollover. |
| GET /api/matches/:id/leaderboard | leaderboard ordered by points, exact picks and fan id |
| POST /api/matches/:id/chat | text. Abuse returns 422. Sixth attempt in a rolling ten seconds returns 429. |
| POST /api/matches/:id/ask | question → answer with the supporting sequence |
| POST /api/matches/:id/simulate | Admin only. Adds one delivery. |

Use `Authorization: Bearer <token>` on protected requests. The three legal bucket values are `0-5`, `6-10` and `11+`. Picks lock on the first delivery, including a wide. Exact range earns 10 points, adjacent range earns 3, otherwise 0. If the match ends before the selected over begins, the pick is cancelled.

### Additional routes

| Method and route | Purpose |
| --- | --- |
| GET /api/auth/me | Current user, preferences, demo status and session expiry times. |
| POST /api/account/preferences | Update display name, avatar, team, player, theme, language or in-app events. |
| POST /api/account/upgrade | Save a demo account with email and password. |
| POST /api/account/password | Change password with currentPassword and password. |
| POST /api/account/recovery | Generate one recovery code after checking currentPassword. |
| POST /api/auth/recover | Redeem email, code and new password to reset credentials. |
| POST /api/account/sessions | End other sessions or all sessions with scope `others` or `all`. |
| POST /api/matches/:id/chat/report and /chat/delete | Report another fan's message or delete your own by id. |
| POST /api/matches/:id/admin/moderate | Admin actions dismiss and block use the message id. Unblock uses the user id. |
| GET /api/schedule | Live scores and up to six results per series. The next round follows the current chase. |
| GET /api/matches/:id/rounds/:round | Completed round with deliveries and highlights. |
| GET /api/matches/:id/form | Figures from the last five completed rounds. |
| POST /api/matches/:id/catchup | Send after and through sequence numbers to review up to 12 deliveries ending in one innings. |
| POST /api/matches/:id/support | Signed-in fan sends round and choice to back a team, or round, seq and kind to react to the current ball. |
| GET /api/matches/:id/profile | Your points, all-time rank, weekly standing, streaks and 10 most recent picks for this series. |
| GET /api/matches/:id/leaderboard?period=week | Points settled in the last seven days. |
| POST /api/matches/:id/admin/remove | Admin supplies a message id to remove a chat post in this match. |

## Feature status

| Area | Current evidence |
| --- | --- |
| Auth, roles, scoring, chat, predictions, leaderboard, replay | Local server routes implemented. Integration tests exercise the actual HTTP and WS handlers using local IPC. |
| Realtime | **Live Render (free tier):** 50 simultaneous public WSS clients received `250/250` deliveries at `min 145 ms`, `p95 217 ms`, `max 221 ms`, replayed 3 missed deliveries in order and resumed live. Localhost standalone probe: `p95 26 ms`, `max 27 ms`. Earlier competing local load reached `1,734 ms`. |
| AI | **Live Render Gemini 3.5 Flash-Lite:** `27` successes, `AI + scorecard` Ask answer, `recapSource=gemini` with `3` highlights and `20/77` Gemini-commented balls in one round. `4` rate-limit errors / `23` skipped occurred under free quota; scorecard fallback kept live delivery unblocked. |
| UI | The match centre includes an interactive over chart, live player strip, innings comparison, match recap and pick history. React rendering tests cover both innings. Chrome checks cover mobile navigation, keyboard focus, prediction scoring, Q&A, chat and offline replay. |
| Two WebSocket hubs | Redis 7 CI exercises 25 sockets per hub, ordered replay, sync and fan chat. Both processes use one local database. |
| Extras | Voice input in supported browsers, cached offline scorecard, background Web Push and connected-tab alerts. Automated tests cover encrypted push construction and the worker handler. Physical phone delivery and microphone input still need device tests. |
| Deployment | Live on Render Free (`https://krikbuzz-live-qb78.onrender.com`) with `cron-job.org` keep-alive. Container restarts wipe SQLite (no persistent disk on free tier). Set `PUBLIC_URL` on Render to enable `/sitemap.xml` and canonical tags. |

## Fan accounts

- Tap your avatar or **Menu → My profile**. Edit your public name, choose a team to see its fixture first in Matches and star a player in the playing XI. **Preferences** controls theme, commentary language and the in-app events shown under **Match updates**. Hindi and Hinglish use delivery facts. English can use the model.
- **My predictions** shows your rank even outside the top 100. Seven-day standings use the settlement time. Updates show up to 24 recent events from the current game, last result and recent picks. Read position and chat mutes are local to this browser, fan and fixture. Device wicket notifications are separate.
- Save a recovery code in **Security** before signing out. Keep it private. **Forgot password?** accepts that code once. There is no email delivery or email ownership verification. Changing a password revokes other sessions and invalidates the previous code. Generate a fresh code afterward.
- Use the menu beside a chat message to mention a fan, mute them locally, report a message or delete your own. Admins can dismiss reports, remove messages or pause chat access in that fixture. A chat block leaves score viewing and predictions available.

## Following a match

- On a phone, tap **Matches** in the header to switch games, see upcoming rounds or open results. On desktop use the match strip or **All matches**. A result opens its highlights and every delivery. The selected match streams over WebSocket. The other score refreshes every 5.5 seconds.
- Open **Insights** to see momentum and the win estimate. Use **View ball on pitch map** to inspect the biggest change. Filter the wagon wheel by batter or the pitch map by bowler. Coordinates are simulated. Select a name under **Players** for current figures and recent form.
- Switch **हिंदी** on the commentary feed for factual Hindi lines generated from stored deliveries. Use **Find key moments with AI** inside **Catch up** to request a ranked recap. The screen labels scorecard fallbacks separately.
- In **Fan chat**, vote once per round and react once per ball. Changing your choice replaces it. The profile shows prediction streaks and badges. The trophy opens all-time and seven-day standings.
- On phones, tap **Commentary**, **Scorecard**, **Insights** or **Players** in the rounded strip above the bottom navigation. It stays available while reading match details and hides on Predict, Ask and Chat. Tap the small score or **Match** to return to the full scoreboard. **Predict**, **Ask**, **Chat** and **Menu** stay at the bottom. **Menu** includes standings, catch-up, prediction rules, profile or sign-in, theme and wicket alerts.
- While reading older commentary, use the new deliveries button to jump back to the latest ball. **Catch up** holds the last 12 deliveries of the current innings still while the match continues.
- Select a bar in **Runs by over** to see that over's deliveries. A red dot marks an over with a wicket. The score stays live while you review a previous over. Select **Latest** to return. **Wd** is a wide and **Nb** is a no-ball.
- The desktop header links to **Match centre**, **Predict**, **Ask the match**, **Fan chat** and **Leaderboard**. The scoreboard and over chart span the available width of Match centre. Each feature opens its own page with a live score. The prediction page includes the top three fans. When reading older deliveries, switch views with the sticky match tabs or return to the full score by clicking the compact score.
- Share or refresh a section directly at `/commentary`, `/scorecard`, `/insights`, `/players`, `/predict`, `/ask`, `/chat` or `/leaderboard`. Add `?match=rivals` for England vs South Africa. In-app navigation keeps one live socket open. Once the offline shell is cached, a scorecard link can reopen the most recent score saved on this device.
- On desktop, the moon button switches to dark mode and the bell requests wicket notifications on `demo`. On mobile these controls live in **Menu**. Wicket alerts are available for `demo` only. All players and match events are simulated.

## Optional second WebSocket hub

Start the primary first, then run `npm run gateway` with the same local `DB_PATH`, `REDIS_URL` and `REDIS_CHANNEL`. Keep HTTP and the simulator on the primary. Balance only upgrades to `/ws` across both ports. The gateway's `/api/health` reports readiness. Both processes must share a local disk that supports SQLite WAL. Never run a second simulator on this file.

## Run in a container

Use one replica with durable storage. The container runs as the non-root Node user. Set admin and provider values through your host’s secrets settings. The following local example uses a named volume and no external AI calls.

```sh
docker build -t krikbuzz-live .
docker run --rm -p 127.0.0.1:3100:3000 -v krikbuzz-data:/data krikbuzz-live
```

## Verify

With Google Chrome installed, `npm run test:ui` builds the client and launches a temporary local match in a fresh browser context. Use `BROWSER_CHANNEL=msedge` for an installed Edge browser. The test uses in-memory SQLite and scripted deliveries. It covers account preferences, password errors, cross-tab sign-out and draft isolation. It checks for horizontal page overflow at eleven widths from 320 to 1366 CSS pixels, tests both innings, verifies a scored prediction, switches between a demo fan and a returning fan and checks an offline reload followed by a two-delivery replay. It also checks language switching, both tracking views, the turning point, a player profile, votes and reactions, admin removal, archives, a second match and highlighted deliveries. It runs automated axe checks on selected views. Manual screen reader and physical mobile tests remain useful.

Run `npm run test:redis` with a test Redis URL to use temporary match storage and an isolated channel. Run `npm run test:ai` for a bounded live provider check that uses up to five requests. This consumes provider quota. The CI suite uses model fixtures and requires no Gemini credentials.

Run `npm test` for scoring, auth and replay tests. Use a second terminal while the app runs to test the network endpoint.

```sh
npm run test:live -- http://127.0.0.1:3000
npm run verify:contract -- http://127.0.0.1:3000
```

The development suite includes React rendering, innings-scoped answers, a delayed model, one replay across rounds and explicit checks against duplicate frames. The probe opens 50 standard WebSockets, checks a common five-ball window, reconnects one client after three missed deliveries and verifies the next live event. Test only your own running service. For the live test replace the local URL with the HTTPS origin. Compare synchronized clocks because timestamps come from the server. An IPC test does not establish live-link performance.

## AI usage log

| Tool | Use | Checks and limitations |
| --- | --- | --- |
| ChatGPT / Codex | Brief review, API design, first implementation, test cases, UI draft and documentation | Reviewed the round rules and translated the rubric into tests. Local socket test exposed the Windows pending-connection limit. Staggered connection setup, then timed the full group. Real provider checks pending. |
| ChatGPT / Codex, 22 Dec | Mobile navigation, score hierarchy, light and dark themes, Base UI tabs and browser tests. Consulted Taste Skill and Vercel web interface guidance. | Inspected Chrome screenshots. Fixed focus restoration and accessible names flagged during browser checks. |
| OpenAI image generation | Created a stadium backdrop for the first design. | Removed the image from the build and offline cache when the over chart replaced it. |
| ChatGPT / Codex, 22 Dec | Reviewed the ChaiUI page layout and built a custom scoreboard, over selector and end-of-over commentary rows. | Tested over selection by keyboard and pointer, live updates during review, a change of innings and accessible labels in Chrome. |
| ChatGPT / Codex, 22 Dec | Changed commentary to request a fresh choice for every live ball and restricted unsupported questions. | Simulated out-of-order replies, rate limits and irrelevant model selections. Live credentials are still required. |
| ChatGPT / Codex, 22 Dec | Added an individual demo fan sign-in for reviewers. | Verified session restoration, a locked prediction, sign-out and returning to the original fan through password login in Chrome. |
| ChatGPT / Codex, 22 Dec | Fixed input focus, added the admin panel, Redis gateway, push subscriptions, provider probe and recap ranking. | Checked role denials, both themes, simulated disconnections, malformed highlight IDs, Redis 7 CI and five live provider responses. |
| ChatGPT / Codex, 22 Dec | Built the second simulation, archive, per-match fan features, statistical estimate, simulated tracking, player form, Hindi feed and on-demand recap. | Tested migration, isolation, new browser flows and replay without poll data. Gemini sometimes timed out during the local socket test. Score updates continued independently. |
| ChatGPT / Codex, 22 Dec | Restored the original stadium artwork and blue cricket-ball logo. Updated both themes, the over chart and ball markers. | Checked mobile and desktop layouts. Added a browser test for the stadium image with and without a network connection. |
| ChatGPT / Codex, 22 Dec | Moved phone match sections above the score and added a persistent bottom menu. | Tested 44 px navigation targets, one-tap switching at 320 × 568, sticky score placement, chat clearance and the offline batting table. |
| ChatGPT / Codex, 22 Dec | Added account settings, session management, recovery, independent personal standings, in-app updates, chat reports and extra scorecard questions. | Added isolated tests for rank 101, recovery reuse, demo conversion, match-scoped moderation, Q&A boundaries and account changes across tabs. |
| ChatGPT / Codex, 22 Dec | Replaced the second phone navigation bar with a rounded text strip and arranged the desktop match centre around the score and participation tools. | Added browser coverage for the four phone shortcuts, desktop navigation, keyboard focus and switching views deep in the feed. |
| ChatGPT / Codex, 23 Dec | Moved the phone shortcuts above the bottom menu and split the desktop experience into a full-width match centre and dedicated pages. | Added checks for desktop page isolation, browser history, direct links, offline scorecard refresh and contextual phone shortcuts. |
| ChatGPT / Codex, 23 Dec | Added fixture-specific page previews, a first screen before React loads and precompressed JS and CSS. | Tested metadata for both matches, canonical links after navigation and equivalent compressed and uncompressed responses. |
| Gemini adapter | Per-delivery commentary selection, question routing, moderation and highlight selection | Server calculates numbers. Provider choices are validated against allowed outputs. A malformed provider fixture cannot insert its own numeric answer. Missing credentials use rule-based behaviour only. |
| Antigravity (Gemini Helium), 23 Dec | Baseline audit, standalone 50-client and restart persistence verification, Q&A intent fix for team boundary and team run questions across both fixtures | Reproduced `rivals` team boundary miss and fixed `server/intelligence.js` with regression tests in `test/grounding.test.js`. Verified 48/48 tests, Chrome UI suite and standalone localhost probe (`p95 26 ms`, `max 27 ms`). Live public deployment, Gemini provider run and physical-device checks still pending. |
| Antigravity (Gemini Helium), 23 Dec | Live Gemini IPv4-first verification, local startup, and README architecture/workflow Mermaid diagrams | Diagnosed local IPv6 connect timeout (`UND_ERR_CONNECT_TIMEOUT`) and verified 5/5 HTTP 200 Gemini 3.5 Flash-Lite checks with `--dns-result-order=ipv4first`. Added system architecture, replay sequence, user/admin workflow, AI grounding diagrams and M1–M7/G1–G2/Bonus matrix to `README.md`. |
| Antigravity (Gemini Helium), 23 Dec | Live Render deployment verification & README polish | Verified `https://krikbuzz-live-qb78.onrender.com` (public 50-client WSS probe `p95 217 ms` / `max 221 ms`, auto-advance, `403`/`409`/`422`/`429`, live Gemini Ask & 3-highlight recap, guest browser UI on both matches). Added Live Demo box, Tech Stack table and verified live evidence to `README.md`. |
| Antigravity (Gemini Hydrogen), 25 Dec | Grounded `topBowler` Q&A + one-command contract verifier (`verify:contract`) | Added `topBowler` / `firstBowler` support in `server/intelligence.js` with tests in `test/grounding.test.js`, plus `scripts/verify-contract.js` checking all 11 required HTTP/WS contract routes. |

More details in [ARCHITECTURE.md](ARCHITECTURE.md).
