#!/usr/bin/env node
/**
 * peer.js — A single NUClearNet peer process.
 *
 * Communicates with the parent via process IPC:
 *   - Receives { cmd: 'send', ... } messages and performs the send.
 *   - Sends { type: 'join' | 'leave' | 'packet' | 'ready' | 'error', ... } back.
 *
 * Usage (spawned by runner):
 *   node peer.js --name peer-0 --port 7447
 */

const { NUClearNet } = require('nuclearnet.js');

const args = process.argv.slice(2);
const name = getArg('--name') || `peer-${process.pid}`;
const address = getArg('--address') || '239.226.152.162';
const port = parseInt(getArg('--port') || '7447', 10);

function getArg(flag) {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
}

const net = new NUClearNet();

net.on('nuclear_join', (peer) => {
  process.send({ type: 'join', peer, from: name, ts: Date.now() });
});

net.on('nuclear_leave', (peer) => {
  process.send({ type: 'leave', peer, from: name, ts: Date.now() });
});

net.on('nuclear_packet', (packet) => {
  process.send({
    type: 'packet',
    from: name,
    peer: packet.peer,
    packetType: packet.type,
    hash: packet.hash ? packet.hash.toString('hex') : null,
    payload: packet.payload ? packet.payload.toString('base64') : null,
    reliable: packet.reliable,
    ts: Date.now(),
  });
});

net.on('disconnect', () => {
  process.send({ type: 'disconnect', from: name, ts: Date.now() });
});

// Handle commands from parent
process.on('message', (msg) => {
  if (!msg || !msg.cmd) return;

  try {
    if (msg.cmd === 'send') {
      const payload = msg.payload ? Buffer.from(msg.payload, 'base64') : Buffer.alloc(0);
      net.send({
        type: msg.type || 'jepsen',
        payload,
        target: msg.target || undefined,
        reliable: !!msg.reliable,
      });
      process.send({
        type: 'send-ack',
        from: name,
        id: msg.id,
        ts: Date.now(),
      });
    } else if (msg.cmd === 'disconnect') {
      net.disconnect();
    } else if (msg.cmd === 'destroy') {
      net.destroy();
      process.exit(0);
    }
  } catch (err) {
    process.send({ type: 'error', from: name, error: err.message, ts: Date.now() });
  }
});

// Connect
try {
  net.connect({ name, address, port });
  process.send({ type: 'ready', from: name, ts: Date.now() });
} catch (err) {
  process.send({ type: 'error', from: name, error: err.message, ts: Date.now() });
  process.exit(1);
}

process.on('SIGTERM', () => {
  try { net.destroy(); } catch (_) {}
  process.exit(0);
});
