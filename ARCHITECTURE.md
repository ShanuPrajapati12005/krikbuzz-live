# Krikbuzz Live architecture

One process runs two simulated T10 series. India vs Australia keeps the required id `demo`. England vs South Africa uses `rivals`. Each has a durable sequence across innings, rounds and restarts. The pair of match id and sequence identifies a delivery. Accounts are shared. Scores, chat, picks, fan reactions, archives and replay cursors belong to one series.

## Data flow

```mermaid
flowchart TD
  T[Simulator or admin] --> G[Score delivery]
  G --> D[(SQLite transaction)]
  D --> H[WebSocket hub]
  H --> B[Fan browser]
  H --> R1[Redis Pub/Sub]
  R1 --> W[Second WebSocket hub]
  D -->|Read-only replay| W
  W --> B
  B -->|Bearer auth and requests| A[Express API]
  A --> D
  B -->|Reconnect with since| R[Replay ordered log]
  D --> R
  R --> H
  H --> C[Optional commentary task]
  C --> M[Gemini choices]
  A -->|Question or moderation| M
  M --> V[Validate choice and attach stored facts]
  V --> A
  V -->|Commentary update| H
```

## Storage

| Table | Key and purpose |
| --- | --- |
| users | id and unique email. Salted scrypt password hash and server-assigned role. |
| sessions | SHA-256 digest of a random bearer token, user id, seven-day expiry. |
| fan_settings | User id, validated preferences and an optional digest of a one-time recovery code. |
| reports | Unique message and reporter pair. Deleting a message also removes its reports. |
| chat_blocks | Match id and fan id. Only admins can change these rows. |
| matches | id and JSON snapshot with score, batter state, over totals and previous innings. |
| deliveries | Match id, seq, round, innings and JSON delivery. Indexed by match id, round, innings, seq. Delivery facts are fixed. Commentary may be enriched asynchronously. |
| picks | Primary key on match id, user, round, innings, over. Stores bucket, awarded points and actual runs. |
| messages | id, match id, user id, timestamp and accepted text. The latest 50 are shown. |
| push_subscriptions | Unique browser endpoint and push subscription material. The server retires 404 and 410 destinations. These rows are private. |
| summaries | Match id, round and innings, summary and up to three highlights linked to sequence numbers. |
| fan_votes | One choice per match id, round and fan. |
| cheers | One reaction per match id, delivery sequence and fan. |

The first upgrade copies legacy balls, predictions, chat and recaps into the new tables for `demo` in one transaction and advances SQLite's schema version. Original tables stay intact. Earlier picks count towards all-time points. The rolling seven-day board requires a recorded settlement time, so it excludes previously settled picks without one.

## Fan identity and privacy

The bearer token identifies the owner. Preference updates accept a fixed set of fields. Only the public name and user id are sent in a rename event. The server lists session expiry times and marks the current session without returning stored token digests. Password changes and resets revoke every previous session in the same transaction as the credential update. The reset path consumes the recovery digest conditionally so two concurrent requests cannot both succeed. Demo conversion preserves the owner id.

A storage event clears user-specific panels and drafts on account switches in other tabs. Focus, reconnect, a one-minute refresh and protected-route errors reconcile server revocation. The offline cache excludes chat and account data. Personal points use a user-scoped sum. A window query computes personal rank using the same tie-breakers as the public top 100. It runs on profile requests rather than each ball.

Chat submissions check server-side blocks before moderation and again when writing, with a session check after the asynchronous model call. Reports stay in the admin API. An admin block removes the reported message and applies to the same fixture. Client muting only filters rendering.

## How do the graphics relate to the score?

The simulator saves synthetic pitch coordinates and, for scoring shots, direction and distance alongside the outcome. The maps omit deliveries recorded before tracking was available. A player profile aggregates the current round and looks up the last five completed rounds of the same series.

Each tracked ball also stores the first team's win estimate. A reproducible Monte Carlo simulation plays out 600 finishes from the current runs, wickets and legal balls. It samples from the simulator's delivery distribution, gives a tie half credit and displays 1–99% until the chase is decided. It assumes identical outcome probabilities for every player. The largest absolute change between consecutive estimates links to that delivery's pitch location. This describes the simulated score change.

The schedule endpoint serializes the two score summaries once per update and refreshes the results list only after a completed chase. The browser polls this small list every 5.5 seconds. The selected match uses WebSocket delivery throughout.

## What happens when a fan reconnects?

Suppose the last contiguous sequence was 140. The browser connects with since=140. The server marks the socket as replaying, reads the next 100 rows at a time in ascending order and moves that socket’s cursor after each send. Normal broadcasts skip replaying sockets. If 144 arrives during recovery, a later query picks it up. An empty query and the change to live mode execute in one synchronous turn. A new local tick cannot run between them. A gap triggers reconnect, and the browser ignores duplicates. The React client requests an extra sync frame with `view=scorecard`. It buffers the missed deliveries, verifies the final cursor against the supplied state, then displays the score, chat, standings and recovered totals together. A second interruption replays from the previous displayed cursor. A clean first visit starts from a recent HTTP snapshot. The browser keeps the current round for display and temporarily preserves the last 12 recovered deliveries for review even if the next round starts. Offline score snapshots use distinct keys per series. The database retains every delivery.

## What makes a prediction fair?

The score, delivery and over settlement commit in one transaction before broadcast. A prediction transaction reads the current open over and inserts against a unique key. Whichever transaction commits first determines whether the pick beats the first delivery. A wide starts the over even though it does not increment legal balls. A chase ending early settles the played over and removes unplayed picks. The simulator simplifies cricket to runs off the bat, single-run wides and no-balls, and bowler wickets. It does not model every dismissal or free hit.

## How is AI grounded?

The server uses recorded facts to compute player totals, run rate, target and remaining balls. Gemini can choose a supported question intent. It cannot supply arbitrary figures. Unknown questions receive a refusal. Model classification can still select a wrong intent, so test unsupported, ambiguous and multilingual questions. Commentary starts as a fact-based line. For each new simulated delivery the model chooses among complete one-line calls built from that delivery and its chase context. The server saves a valid selection by sequence number and sends a separate commentary frame. No model call gates the live ball. The summary ranks up to three distinct sequence IDs from this innings. The model sees the final delivery and up to eight other high-impact plays. Only IDs in the candidate list are accepted. A very short chase can have fewer than three events. The server restores the recorded text and orders the highlights by sequence. A local abuse check runs before an optional model decision. If the configured provider is unavailable, chat submission fails closed. With no key the app uses local checks and scorecard templates.

There is one commentary request per live ball while the provider is available, regardless of fan count. The simulator runs every 2.7 seconds, so continuous use can reach roughly 32,000 commentary requests per day. The initial seed history is local. Check budget and quota before enabling the provider. A 429 pauses only the affected task for 30 seconds. Authentication failures pause the provider. Overload and timeouts leave the factual line in place. Questions, moderation and summary requests are separate.

The optional catch-up request freezes a window through a specific delivery. The server reads at most 12 deliveries, filters to the ending innings and runs the same validated highlight selection. Without a valid model choice, the user sees scorecard highlights. The Hindi toggle uses local templates from recorded ball fields. It adds no model traffic.

## How do both hubs stay in sync?

One primary process owns simulation, writes, HTTP rate limits, AI calls and notification delivery. It broadcasts locally and publishes event frames with a match id to a dedicated Redis channel. Both hubs route each frame only to subscribers to that fixture. The optional gateway subscribes and reads the same SQLite file in read-only mode. A read transaction pins an empty replay tail and its final score snapshot together. Late duplicate frames are skipped. A gap, lost subscription or lag behind the log closes affected sockets so clients replay from their saved sequence. Redis carries live signals. SQLite retains the durable delivery history.

The optional local setting `AI_WHILE_WATCHING=1` skips external commentary and summary requests when there are no sockets on a standalone server. Enabling Redis disables that optimization because viewers may connect to the other hub. The deployed default requests model choices for every delivery. The 14-second model deadline runs independently of the ball clock.

## How do wicket notifications work?

For `demo`, after broadcasting the live wicket, the server queues Web Push with a 60-second lifetime. Only HTTPS endpoints on supported browser push services are accepted. Subscribers can unregister from the bell. A service worker displays the notification using the delivery sequence as a tag. A connected browser falls back to local notifications when push registration fails. Real background delivery depends on the device, browser permission, an active subscription and a secure origin.

## What breaks at 100,000 fans?

A single Node process has finite file descriptors, CPU, memory and outbound bandwidth. Full match snapshots per event increase fan-out cost. Slow sockets are dropped above a buffer threshold and recover using the log. A single SQLite writer and process-local rate limiter fit one host. Scaling beyond one machine needs a networked durable store, one simulator leader, a distributed rate limiter and WebSocket gateways. Compact ball deltas reduce bandwidth. With Redis Pub/Sub, each gateway must check sequence gaps against the durable log after a subscription interruption. A distributed version also needs a replay high-water mark and live-event buffer. The current build does not claim that capacity.

## Deployment constraints & final live trade-offs

The live submission runs as a single Dockerized Node 24 service on Render (`https://krikbuzz-live-qb78.onrender.com`, `HOST=0.0.0.0`, `TRUST_PROXY=1`) with an external `cron-job.org` `GET /api/health` check every 5 minutes to prevent 15-minute idle spin-down. Overnight verification on 24 December 2026 confirmed continuous progression through `round 181` (`seq 22518`) with zero connected viewers (`watching=0`), plus live recovery of `ask` (`source: gemini`) and moderated `chat` (`201`/`422`) after the daily Gemini free-tier reset.

### Key engineering trade-offs

| Decision | Benefit | Trade-off / Known Limit |
| --- | --- | --- |
| **Single Node + SQLite WAL** | Atomic scoring, picks, settlement and replay cursors in one `BEGIN IMMEDIATE` transaction; zero external DB latency. | Single writer limits vertical scale; moving past one host requires Postgres/networked log + distributed rate limits. |
| **Render Free + `cron-job.org`** | Zero hosting spend with HTTPS/WSS (`50` public WSS clients measured at `p95 217 ms`, `max 221 ms`) and continuous uptime between redeploys. | Render Free provides **no persistent disk** — container restarts or auto-redeploys reset `/data/krikbuzz.sqlite`. Production durability needs a mounted `/data` volume (Render Starter, Railway or Fly.io). |
| **Closed-enum Gemini validation** | Prevents hallucinated statistics and keeps live ball delivery non-blocking via `scorecard` fallback. | Free-tier Gemini RPM/RPD limits can trigger `429` under continuous 2.7s ticks; `AI_WHILE_WATCHING=1` saves quota when idle, and chat moderation fails closed (`503`) if the provider is rate-limited. |
| **Full match snapshot on ball frame** | Browser clients stay self-consistent with simple state reduction. | Increases per-fan outbound bandwidth; compact event deltas are the first optimization for high fan counts. |

## References

- [Redis Pub/Sub delivery semantics](https://redis.io/docs/latest/develop/pubsub/)
- [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output)
- [Gemini project rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [Render free service limitations](https://render.com/docs/free)
- [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
