#!/usr/bin/env node
/**
 * runner.js — Jepsen-style test runner for NUClearNet.js
 *
 * Spawns multiple peer processes, generates concurrent send operations,
 * optionally injects faults, collects a history, and runs the checker.
 */

const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { check } = require('./checker');

const args = process.argv.slice(2);
const numPeers = parseInt(getArg('--peers') || '4', 10);
const numOps = parseInt(getArg('--ops') || '50', 10);
const durationSec = parseInt(getArg('--duration') || '15', 10);
const withNemesis = args.includes('--nemesis');

function getArg(flag) {
  const i = args.indexOf(flag);
  return i >= 0 && args[i + 1] ? args[i + 1] : null;
}

const resultsDir = path.join(__dirname, '..', 'results');
fs.mkdirSync(resultsDir, { recursive: true });

const history = [];
const peers = [];
let opId = 0;

function log(event) {
  event.ts = event.ts || Date.now();
  history.push(event);
}

function spawnPeer(index) {
  const name = `peer-${index}`;
  const child = spawn('node', [
    path.join(__dirname, 'peer.js'),
    '--name', name,
  ], {
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });

  child.stdout.on('data', (d) => process.stdout.write(`[${name}] ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`[${name}] ${d}`));

  child.on('message', (msg) => {
    if (msg.type === 'ready') {
      log({ type: 'ready', process: name, ...msg });
    } else if (msg.type === 'join') {
      log({ type: 'join', process: name, peer: msg.peer, ts: msg.ts });
    } else if (msg.type === 'leave') {
      log({ type: 'leave', process: name, peer: msg.peer, ts: msg.ts });
    } else if (msg.type === 'packet') {
      log({
        type: 'receive',
        process: name,
        from: msg.peer.name,
        packetType: msg.packetType,
        payload: msg.payload,
        reliable: msg.reliable,
        ts: msg.ts,
      });
    } else if (msg.type === 'send-ack') {
      log({ type: 'send-ok', process: name, id: msg.id, ts: msg.ts });
    } else if (msg.type === 'error') {
      log({ type: 'error', process: name, error: msg.error, ts: msg.ts });
    }
  });

  child.on('exit', (code) => {
    log({ type: 'exit', process: name, code });
  });

  return { name, child };
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log(`Starting ${numPeers} peers...`);

  for (let i = 0; i < numPeers; i++) {
    peers.push(spawnPeer(i));
  }

  // Wait for peers to become ready and discover each other
  await sleep(2000);

  console.log('Generating workload...');
  const start = Date.now();
  const end = start + durationSec * 1000;

  while (Date.now() < end && opId < numOps) {
    const sender = peers[Math.floor(Math.random() * peers.length)];
    const target = Math.random() < 0.7
      ? peers[Math.floor(Math.random() * peers.length)].name
      : null; // null = broadcast
    const reliable = Math.random() < 0.6;
    const payload = Buffer.from(`msg-${opId}-${Date.now()}`).toString('base64');
    const id = opId++;

    log({
      type: 'invoke',
      op: 'send',
      id,
      process: sender.name,
      target,
      reliable,
      payload,
    });

    if (sender.child.connected) {
      sender.child.send({
        cmd: 'send',
        id,
        type: 'jepsen',
        payload,
        target,
        reliable,
      });
    }

    await sleep(20 + Math.random() * 80);
  }

  if (withNemesis) {
    console.log('Nemesis: killing one peer...');
    const victim = peers[Math.floor(Math.random() * peers.length)];
    victim.child.kill('SIGTERM');
    log({ type: 'nemesis', action: 'kill', process: victim.name });
    await sleep(1000);
    // Restart
    const idx = peers.indexOf(victim);
    peers[idx] = spawnPeer(idx);
    log({ type: 'nemesis', action: 'restart', process: peers[idx].name });
    await sleep(2000);
  }

  // Drain
  await sleep(2000);

  // Shutdown
  for (const p of peers) {
    if (p.child.connected) {
      p.child.send({ cmd: 'destroy' });
    }
  }
  await sleep(500);
  for (const p of peers) {
    try { p.child.kill(); } catch (_) {}
  }

  const historyPath = path.join(resultsDir, `history-${Date.now()}.json`);
  fs.writeFileSync(historyPath, JSON.stringify(history, null, 2));
  console.log(`History written to ${historyPath}`);

  const report = check(history);
  const reportPath = path.join(resultsDir, `report-${Date.now()}.json`);
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));

  console.log('\n=== Checker Report ===');
  console.log(JSON.stringify(report, null, 2));

  if (!report.valid) {
    console.error('\nFAIL: Violations detected');
    process.exit(1);
  } else {
    console.log('\nPASS: No violations detected');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
