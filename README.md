# Krikbuzz Live

A mobile match centre for a simulated India vs Australia T10. Every delivery has a permanent sequence number. Predict the next over, watch the leaderboard, chat with fans and ask questions about the scorecard.

## Run locally

Use Node.js 24.14 or later. The database is created on first start. One process serves the React build, API and WebSocket on the same origin.

```sh
npm ci
npm run build
npm test
npm start
```

Open [the match centre](http://127.0.0.1:3000). If dependencies are already installed, `npm run dev` builds and starts the app. Changes to client code need a rebuild. A browser reconnect uses the optional `view=scorecard` WebSocket parameter to request a final sync frame with the matching scorecard. Standard WebSocket clients keep the original protocol. Node may show an experimental SQLite warning.

## Configuration and test logins

Copy [.env.example](.env.example) to `.env` for local overrides. Keep the real file outside version control.

| Variable | Purpose |
| --- | --- |
| HOST and PORT | Defaults to 127.0.0.1 and 3000. For a container bind 0.0.0.0. |
| DB_PATH | Defaults to data/krikbuzz.sqlite. Use a mounted volume in production. |
| TRUST_PROXY | Leave at 0 unless there is exactly one trusted proxy. |
| GEMINI_API_KEY and GEMINI_MODEL | Enable the Gemini adapter on the server. Default model is gemini-3.1-flash-lite. Budget for one request per live delivery (about 32,000 per day at continuous uptime) plus moderation, questions and summaries. |
| ADMIN_EMAIL and ADMIN_PASSWORD | Optional first-run admin provision. Use a new email and a unique password of at least 14 characters. |

- **Guest** — Open the home page directly. Scores, Q&A, recent chat and the leaderboard are public.
- **Test fan** — Choose **Sign in → Try as a demo fan**. Each tester gets a fresh fan account through the normal signup route, so two judges can predict the same over independently. The browser generates a random address under `demo.test` and a disposable password. Only the session token is saved in the browser. Access ends on sign-out or session expiry. The account, chat messages and predictions remain in the demo database.
- **Returning fan** — Choose **Sign in → New here? Create an account** with a display name, unique email and an 8–128 character test password. Sign out and sign back in with the same details to test the login route.
- **Admin** — Set both admin variables before starting. The first boot creates that account. Later restarts preserve the stored credentials. The app refuses to promote an existing fan with that email. Use a local test instance to verify manual simulation. Never put the real admin credentials in a public repo.

## Contract

The simulator serves one match with id `demo`. It emits a ball approximately every 2.7 seconds and starts a new round after the chase. Over numbers in predictions start at 1. The delivery label 2.1 is the first ball of over 3. One over is open for predictions at a time.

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

## Feature status

| Area | Current evidence |
| --- | --- |
| Auth, roles, scoring, chat, predictions, leaderboard, replay | Local server routes implemented. Integration tests exercise the actual HTTP and WS handlers using local IPC. |
| Realtime | Fresh-install run with 50 simultaneous sockets and 250 timed deliveries reached p95 26 ms and max 28 ms on Windows IPC. An independent test recovered 208 deliveries across a round change. The latest localhost TCP probe measured p95 17 ms and max 18 ms on 250 deliveries across 50 sockets. One client rejoined after missing three deliveries and received the next live ball. Public internet latency remains unmeasured. |
| AI | Provider integration with schema-constrained choices, scorecard fallback and mock tests. Live Gemini calls and quota need verification. |
| UI | The match centre includes an interactive over chart, live player strip, innings comparison, match recap and pick history. React rendering tests cover both innings. Chrome checks cover mobile navigation, keyboard focus, prediction scoring, Q&A, chat and offline replay. |
| Extras | Innings highlights, voice input where supported, cached last score and browser notifications while connected. Closed-tab push and Redis scale-out remain open. |
| Deployment | Container build recipe included. Public preview, container run and incognito checks pending. |

## Following a match

- On phones, switch between **Match**, **Predict**, **Ask** and **Chat**. The smaller score at the top returns you to the full match. Tap the trophy for standings.
- While reading older commentary, use the new deliveries button to jump back to the latest ball. **Catch up** holds the last 12 deliveries of the current innings still while the match continues.
- Select a bar in **Runs by over** to see that over's deliveries. A red dot marks an over with a wicket. The score stays live while you review a previous over. Select **Latest** to return. **Wd** is a wide and **Nb** is a no-ball.
- The moon button switches to dark mode. The bell requests wicket notifications. All players and match events are simulated.

## Run in a container

Use one replica with durable storage. The container runs as the non-root Node user. Set admin and provider values through your host’s secrets settings. The following local example uses a named volume and no external AI calls.

```sh
docker build -t krikbuzz-live .
docker run --rm -p 127.0.0.1:3100:3000 -v krikbuzz-data:/data krikbuzz-live
```

## Verify

With Google Chrome installed, `npm run test:ui` builds the client and launches a temporary local match in a fresh browser context. Use `BROWSER_CHANNEL=msedge` for an installed Edge browser. The test uses in-memory SQLite and scripted deliveries. It checks for horizontal page overflow at nine widths from 320 to 1366 CSS pixels, tests both innings, verifies a scored prediction, switches between a demo fan and a returning fan and checks an offline reload followed by a two-delivery replay. It runs automated axe checks on selected views. Manual screen reader and physical mobile tests remain useful.

Run `npm test` for scoring, auth and replay tests. Use a second terminal while the app runs to test the network endpoint.

```sh
npm run test:live -- http://127.0.0.1:3000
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
| Gemini adapter | Per-delivery commentary selection, question routing, moderation and highlight selection | Server calculates numbers. Provider choices are validated against allowed outputs. A malformed provider fixture cannot insert its own numeric answer. Missing credentials use rule-based behaviour only. |

More details in [ARCHITECTURE.md](ARCHITECTURE.md).
