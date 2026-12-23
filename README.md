# Krikbuzz Live

A mobile match centre with two always-running simulated T10s, India vs Australia and England vs South Africa. Each match has an independent, permanent sequence of deliveries. Predict the next over, watch the leaderboard, chat with fans and ask questions about the scorecard.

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
| Realtime | A standalone localhost probe delivered 250 updates to 50 clients on `demo` at p95 81 ms, maximum 99 ms. With browser and server tests competing for resources, the same probe reached p95 1,393 ms and maximum 1,734 ms, above the 1 s target. Both runs recovered three missed deliveries in order and continued live. Repeat on the deployed host with representative load. An independent test recovered 208 deliveries across a round change. Public internet latency remains unmeasured. |
| AI | Live Gemini 3.5 Flash-Lite checks passed for commentary, top scorer, moderation of a positive and an abusive post, and a three-highlight recap. Some requests failed during continuous play, which used the scorecard fallback. The admin panel reports failures and skipped requests. Check quota before deployment. |
| UI | The match centre includes an interactive over chart, live player strip, innings comparison, match recap and pick history. React rendering tests cover both innings. Chrome checks cover mobile navigation, keyboard focus, prediction scoring, Q&A, chat and offline replay. |
| Two WebSocket hubs | Redis 7 CI exercises 25 sockets per hub, ordered replay, sync and fan chat. Both processes use one local database. |
| Extras | Voice input in supported browsers, cached offline scorecard, background Web Push and connected-tab alerts. Automated tests cover encrypted push construction and the worker handler. Physical phone delivery and microphone input still need device tests. |
| Deployment | Container build recipe included. Public preview, container run and incognito checks pending. |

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

More details in [ARCHITECTURE.md](ARCHITECTURE.md).
