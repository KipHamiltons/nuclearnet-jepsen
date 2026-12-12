# Notes from the Jepsen Documentation

## What is Jepsen?

From the [Jepsen README](https://github.com/jepsen-io/jepsen):

> Jepsen is a Clojure library. A test is a Clojure program which uses the Jepsen library to set up a distributed system, run a bunch of operations against that system, and verify that the history of those operations makes sense.

It has been used to verify eventually-consistent databases, linearizable coordination systems, and distributed task schedulers.

### Core Components

- **Control node**: Runs the Clojure test. Uses SSH to manage the remote nodes.
- **DB nodes**: Machines where the system under test is installed and run (via pluggable `os` and `db`).
- **Generators**: Produce the stream of operations that clients execute.
- **Clients**: Perform the actual operations (reads, writes, etc.) and record invocation/completion into the history.
- **Nemesis**: A special process that injects faults (network partitions, crashes, clock skew, etc.), also scheduled by the generator.
- **Checker**: Analyzes the completed history to determine whether it is legal under the claimed consistency model, and produces reports/graphs.
- **History**: An ordered log of `:invoke` and `:ok`/`:fail`/`:info` events, each with a process id, operation type, and value.

## Consistency Models

See [jepsen.io/consistency/models](https://jepsen.io/consistency/models).

Key models (stronger → weaker):

- Strict serializability
- Serializability / Linearizability
- Sequential consistency
- Causal consistency
- etc.

Linearizability is the most common single-object model tested: every operation appears to take effect at a single instant between its invocation and completion, and the resulting order respects real-time precedence.

For a messaging library the relevant "model" is usually defined by the protocol's own delivery guarantees (reliable = at-least-once or exactly-once under certain conditions, ordering, etc.) rather than a classic consistency model.

## How a test is structured

1. Set up nodes.
2. Start the system under test.
3. Run concurrent clients that execute a generated workload.
4. Concurrently, the nemesis injects faults.
5. Collect the full history.
6. Tear down.
7. Run checkers on the history.

Results are stored under `store/<test>/<timestamp>/`.

## Mapping to this harness

| Jepsen concept     | This harness                          |
|--------------------|---------------------------------------|
| Control node       | `runner.js` (parent process)          |
| DB nodes           | Child `peer.js` processes             |
| Generator          | Random/scheduled send operations in runner |
| Client             | IPC commands to peers + network traffic |
| Nemesis            | Process kill / restart in runner      |
| History            | JSON log of send/receive events       |
| Checker            | `checker.js` (delivery & discovery)   |

This is a lightweight realization of the same ideas, suitable for local or containerized runs of a Node.js native networking library.
