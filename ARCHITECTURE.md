# Krikbuzz Live architecture

The process serves one always-running simulated T10 with a durable ball log. The public match id stays `demo`. A round number distinguishes repeated fixtures. The sequence continues across innings, subsequent fixtures and process restarts.

## Data flow

```mermaid
flowchart TD
  T[Simulator or admin] --> G[Score delivery]
  G --> D[(SQLite transaction)]
  D --> H[WebSocket hub]
  H --> B[Fan browser]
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
| matches | id and JSON snapshot with score, batter state, over totals and previous innings. |
| balls | seq, round, innings and JSON delivery. Indexed by round, innings, seq. Delivery facts are fixed. Commentary may be enriched asynchronously. |
| predictions | Primary key on user, round, innings, over. Stores bucket, awarded points and actual runs. |
| chat | id, user id, timestamp and accepted text. The latest 50 are shown. |
| recaps | round and innings, summary and up to three highlights linked to sequence numbers. |

## What happens when a fan reconnects?

Suppose the last contiguous sequence was 140. The browser connects with since=140. The server marks the socket as replaying, reads the next 100 rows at a time in ascending order and moves that socket’s cursor after each send. Normal broadcasts skip replaying sockets. If 144 arrives during recovery, a later query picks it up. An empty query and the change to live mode execute in one synchronous turn. A new local tick cannot run between them. A gap triggers reconnect, and the browser ignores duplicates. The React client requests an extra sync frame with `view=scorecard`. It buffers the missed deliveries, verifies the final cursor against the supplied state, then displays the score, chat, standings and recovered totals together. A second interruption replays from the previous displayed cursor. A clean first visit starts from a recent HTTP snapshot. The browser retains the current round for display, while the database retains every delivery.

## What makes a prediction fair?

The score, delivery and over settlement commit in one transaction before broadcast. A prediction transaction reads the current open over and inserts against a unique key. Whichever transaction commits first determines whether the pick beats the first delivery. A wide starts the over even though it does not increment legal balls. A chase ending early settles the played over and removes unplayed picks. The simulator simplifies cricket to runs off the bat, single-run wides and no-balls, and bowler wickets. It does not model every dismissal or free hit.

## How is AI grounded?

The server uses recorded facts to compute player totals, run rate, target and remaining balls. Gemini can choose a supported question intent. It cannot supply arbitrary figures. Unknown questions receive a refusal. Model classification can still select a wrong intent, so test unsupported, ambiguous and multilingual questions. Commentary starts as a fact-based line. A later valid model selection can change the lead phrase without blocking delivery. The summary uses stored events. A local abuse check runs before an optional model decision. If the configured provider is unavailable, chat submission fails closed. With no key the app uses local checks and scorecard templates.

To reduce load, a validated lead is reused for the same delivery outcome for one hour. Identical pending requests share a promise. The cache never contains a player's name, scores or completed commentary. Each ball still gets its own server-generated fact line. A warm process seeing all nine outcomes needs roughly nine successful lead selections per hour. Questions, moderation and summary requests are separate. Confirm real provider quota and failure behaviour before a public release.

## What breaks at 100,000 fans?

A single Node process has finite file descriptors, CPU, memory and outbound bandwidth. Full match snapshots per event increase fan-out cost. Slow sockets are dropped above a buffer threshold and recover using the log. A single SQLite writer and process-local rate limiter fit one host. Horizontal scaling needs a shared durable store, one simulator leader, a distributed rate limiter and WebSocket gateways. Compact ball deltas reduce bandwidth. With Redis Pub/Sub, each gateway must check sequence gaps against the durable log after a subscription interruption. A distributed version also needs a replay high-water mark and live-event buffer. The current build does not claim that capacity.

## Deployment constraints

Use one persistent web service with HTTPS, WebSocket upgrades and a mounted durable disk. Avoid an idle-sleeping host for the continuous demo. Review the trusted proxy count and disk growth, verify database recovery after restart and test /ws through the actual public domain. Public read routes stay accessible without sign-in.

## References

- [Redis Pub/Sub delivery semantics](https://redis.io/docs/latest/develop/pubsub/)
- [Gemini structured outputs](https://ai.google.dev/gemini-api/docs/structured-output)
- [Gemini project rate limits](https://ai.google.dev/gemini-api/docs/rate-limits)
- [Render free service limitations](https://render.com/docs/free)
- [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
