'use strict';

// Sandbox-local HTTP-to-file shim.
//
// Runs INSIDE Windows Sandbox with Networking disabled. Kilo speaks HTTP, so it
// cannot reach the host file broker directly. This shim accepts Kilo's HTTP
// request on loopback, writes it into the broker's file queue on the mapped
// results folder, waits for the host broker's reply, and returns it as HTTP.
//
// The shim performs NO authorization. It is a transport adapter only: the host
// broker remains the sole authority and independently enforces model, budget,
// token and fallback limits. Any authorization field the caller supplies is
// forwarded untouched so the broker can refuse it.
//
// Usage: node http-shim.js [--port 18081] [--broker C:\Conductor\results\broker]

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const PORT = Number(arg('--port', '18081'));
const BROKER = arg('--broker', 'C:\\Conductor\\results\\broker');
const IN_DIR = path.join(BROKER, 'in');
const OUT_DIR = path.join(BROKER, 'out');
const WAIT_MS = Number(arg('--wait', '25000'));

fs.mkdirSync(IN_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

let seq = 0;

function nextId() {
  seq += 1;
  return `shim-${process.pid}-${Date.now()}-${seq}`;
}

function writeRequest(id, body) {
  const p = path.join(IN_DIR, `${id}.json`);
  fs.writeFileSync(p, JSON.stringify(body), { encoding: 'utf8' });
  return p;
}

function waitForReply(id) {
  const p = path.join(OUT_DIR, `${id}.json`);
  const deadline = Date.now() + WAIT_MS;
  while (Date.now() < deadline) {
    if (fs.existsSync(p)) {
      try {
        let raw = fs.readFileSync(p, 'utf8');
        if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
        return JSON.parse(raw);
      } catch {
        // partially written; retry
      }
    }
    // Busy-wait with a short sleep to keep the shim dependency-free.
    const until = Date.now() + 50;
    while (Date.now() < until) { /* spin */ }
  }
  return null;
}

const server = http.createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    let body;
    try {
      body = raw.length ? JSON.parse(raw) : {};
    } catch (e) {
      res.writeHead(400, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'MALFORMED_REQUEST', detail: 'shim could not parse body' }));
      return;
    }

    const id = nextId();
    // Forward the caller's fields verbatim, including any authorization claim,
    // so the broker — not the shim — decides. Only id is set by the shim.
    const forwarded = Object.assign({}, body, { id });
    writeRequest(id, forwarded);

    const reply = waitForReply(id);
    if (reply === null) {
      res.writeHead(504, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'BROKER_TIMEOUT', detail: 'no broker reply', id }));
      return;
    }
    const status = reply.ok ? 200 : 403;
    // Kilo speaks the OpenAI chat-completions protocol, so an authorized reply is
    // wrapped in that envelope. The broker's decision fields are preserved
    // alongside so the audit trail survives the translation. Denials are
    // returned verbatim with a 403 so the caller sees the broker's code.
    const wantsStream = body && body.stream === true;
    let payload = reply;
    if (reply.ok && req.url && req.url.indexOf('/chat/completions') !== -1) {
      const message = { role: 'assistant', content: reply.content };
      if (Array.isArray(reply.tool_calls) && reply.tool_calls.length) {
        message.tool_calls = reply.tool_calls;
        message.content = null;
      }
      const finish = reply.finish_reason || (message.tool_calls ? 'tool_calls' : 'stop');
      const created = Math.floor(Date.now() / 1000);
      const cmplId = `chatcmpl-${reply.id}`;

      if (wantsStream) {
        // Server-sent events, the shape Kilo's client parses.
        res.writeHead(200, {
          'content-type': 'text/event-stream',
          'cache-control': 'no-cache',
          connection: 'keep-alive'
        });
        const chunk = (delta, finishReason) => ({
          id: cmplId,
          object: 'chat.completion.chunk',
          created,
          model: reply.model,
          choices: [{ index: 0, delta, finish_reason: finishReason }]
        });
        res.write(`data: ${JSON.stringify(chunk({ role: 'assistant', content: message.tool_calls ? null : message.content }, null))}\n\n`);
        if (message.tool_calls) {
          res.write(`data: ${JSON.stringify(chunk({ tool_calls: message.tool_calls.map((t, i) => Object.assign({ index: i }, t)) }, null))}\n\n`);
        }
        res.write(`data: ${JSON.stringify(chunk({}, finish))}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
        return;
      }

      payload = {
        id: cmplId,
        object: 'chat.completion',
        created,
        model: reply.model,
        choices: [{ index: 0, message, finish_reason: finish }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        conductor: {
          decision: reply.code,
          purpose: reply.purpose,
          deterministic: reply.deterministic,
          providerContacted: reply.providerContacted
        }
      };
    }
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(payload));
  });
});

server.on('error', (e) => {
  console.error(`shim bind failed: ${e.code}`);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`shim listening 127.0.0.1:${PORT} broker=${BROKER}`);
});
