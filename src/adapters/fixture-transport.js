'use strict';

// Deterministic fixture transport for the OpenCode adapter (offline only).
// Reproduces the REAL interface contract: run() returns a Promise. Reads a
// recorded `opencode run --format json` event stream from a JSONL file.
// Optional delayMs exercises delayed completion; lastRequest records exactly
// what the adapter passed (workspace, role, deadline) for assertions.

const fs = require('node:fs');

function createFixtureTransport({ file, delayMs = 0, eventsOverride }) {
  if (!file && !eventsOverride) throw new Error('fixture transport requires a file or eventsOverride');
  const transport = {
    id: 'fixture',
    lastRequest: null,
    run(request) {
      transport.lastRequest = request;
      const events = eventsOverride || fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
      const result = { exitCode: 0, events };
      if (delayMs > 0) return new Promise((resolve) => setTimeout(() => resolve(result), delayMs));
      return Promise.resolve(result);
    }
  };
  return transport;
}

module.exports = { createFixtureTransport };
