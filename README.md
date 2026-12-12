# NUClearNet.js Jepsen-style Test Harness

Independent test harness for [Fastcode/NUClearNet.js](https://github.com/Fastcode/NUClearNet.js), inspired by the principles of [Jepsen](https://jepsen.io/).

**This repository is completely independent.** It does not submit issues, PRs, comments, or any other contributions to the upstream Fastcode/NUClearNet.js repository.

## Background

Jepsen is a framework for verifying distributed systems by:

1. Setting up a cluster of nodes.
2. Running concurrent client operations against the system.
3. Injecting faults (network partitions, process crashes, etc.) via a *nemesis*.
4. Recording a full history of operation invocations and completions.
5. Checking the history against claimed consistency/safety properties using a *checker*.

See `docs/jepsen-notes.md` for a summary of the relevant Jepsen documentation.

NUClearNet.js is a Node.js native binding to the NUClear networking layer. It provides multicast-based peer discovery and reliable/unreliable packet send/receive (targeted or broadcast). It is not a storage system, so the interesting properties to test are message delivery guarantees, peer discovery correctness, and behavior under concurrency and faults rather than linearizability of a register.

## What this harness tests

The harness runs multiple peer processes (or in-process instances) that use `nuclearnet.js`. It:

- Discovers peers via `nuclear_join` / `nuclear_leave`.
- Generates concurrent send operations (reliable and unreliable, targeted and untargeted).
- Records a history of sends and receives with timestamps.
- Injects simple faults (process kill/restart).
- Checks:
  - All *reliable* targeted messages are eventually delivered exactly once to the intended peer (under connectivity).
  - Targeted messages are not delivered to the wrong peer.
  - Join/leave events correctly reflect process lifecycle.
  - No unexpected crashes or protocol violations.

## Quick start

```bash
# Install the system under test (pinned to a known commit)
npm install

# Run a basic concurrent delivery test (default: 4 peers, 100 ops)
npm test

# Or with options
node harness/runner.js --peers 6 --ops 200 --duration 30
```

Results (history JSON and checker report) are written to `./results/`.

## Architecture

- `harness/peer.js` — Child process that instantiates one `NUClearNet`, connects, handles send commands from the parent, and reports received packets.
- `harness/runner.js` — Parent that spawns peers, generates a workload, collects history, optionally runs a nemesis, and invokes the checker.
- `harness/checker.js` — Analyzes the history for delivery and discovery violations.
- `docs/jepsen-notes.md` — Notes from the Jepsen docs and how they map to this harness.

## Extending to full Jepsen

For a full Jepsen (Clojure) test you would:

- Use Docker or VMs as db nodes.
- Have the Jepsen `db` component install Node.js and the native module, then start the peer process.
- Use SSH for control and a custom client that drives operations.
- Implement a checker (or reuse Knossos-style logic for the specific invariants).

This Node.js harness is a practical, self-contained starting point that follows the same methodology (concurrent history + fault injection + checker) and can be run without a full Jepsen environment.

## License

MIT
