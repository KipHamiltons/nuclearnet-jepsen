/**
 * checker.js — Analyzes a NUClearNet Jepsen-style history.
 *
 * Looks for:
 * - Reliable targeted sends that were never received by the intended peer.
 * - Targeted messages received by the wrong peer.
 * - Basic discovery sanity (optional).
 */

function check(history) {
  const sends = new Map(); // id -> { process, target, payload, reliable, receivedBy: Set }
  const violations = [];

  for (const ev of history) {
    if (ev.type === 'invoke' && ev.op === 'send') {
      sends.set(ev.id, {
        id: ev.id,
        process: ev.process,
        target: ev.target,
        payload: ev.payload,
        reliable: ev.reliable,
        receivedBy: new Set(),
        invokeTs: ev.ts,
      });
    } else if (ev.type === 'receive') {
      // Match by payload (simple; in a real system use message ids)
      for (const [id, send] of sends) {
        if (send.payload === ev.payload) {
          send.receivedBy.add(ev.process);
          // Targeted check
          if (send.target && ev.process !== send.target) {
            violations.push({
              type: 'wrong-target',
              sendId: id,
              expected: send.target,
              actual: ev.process,
              payload: send.payload,
            });
          }
        }
      }
    }
  }

  // Reliable targeted must be received by the target
  for (const [id, send] of sends) {
    if (send.reliable && send.target) {
      if (!send.receivedBy.has(send.target)) {
        violations.push({
          type: 'reliable-not-delivered',
          sendId: id,
          from: send.process,
          target: send.target,
          payload: send.payload,
        });
      }
    }
  }

  return {
    valid: violations.length === 0,
    totalSends: sends.size,
    violations,
    summary: violations.length === 0
      ? 'All checked invariants held.'
      : `${violations.length} violation(s) found.`,
  };
}

module.exports = { check };
