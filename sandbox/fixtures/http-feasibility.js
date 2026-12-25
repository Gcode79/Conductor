// Sandbox-local HTTP feasibility probe.
// Binds a loopback HTTP listener INSIDE the sandbox and connects to it, to
// determine whether a Kilo-facing shim could work with Networking disabled.
// No external network is touched. No credentials. No inference.
const http = require('node:http');
const net = require('node:net');

const PORT = 18081;
const results = [];

function log(s) {
  results.push(s);
  console.log(s);
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, method: req.method, url: req.url, received: body.length }));
  });
});

server.on('error', (e) => {
  log(`H0 bind: FAILED ${e.code}`);
  finish();
});

server.listen(PORT, '127.0.0.1', () => {
  log(`H1 bind: OK 127.0.0.1:${PORT}`);

  const payload = JSON.stringify({ model: 'kilo/nvidia/nemotron-3.5-super-vl:free', messages: [{ role: 'user', content: 'ping' }] });

  const req = http.request(
    { host: '127.0.0.1', port: PORT, path: '/v1/chat/completions', method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } },
    (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        log(`H2 http-roundtrip: status=${res.statusCode} bodyChars=${data.length}`);
        try {
          const j = JSON.parse(data);
          log(`H3 parsed: ok=${j.ok} method=${j.method} url=${j.url} received=${j.received}`);
          log('H4 VERDICT: SANDBOX-LOCAL HTTP WORKS (shim viable)');
        } catch (e) {
          log(`H4 VERDICT: INCONCLUSIVE parse failed ${e.message}`);
        }
        finish();
      });
    }
  );
  req.on('error', (e) => {
    log(`H2 http-roundtrip: FAILED ${e.code}`);
    log('H4 VERDICT: SANDBOX-LOCAL HTTP BLOCKED (shim not viable)');
    finish();
  });
  req.write(payload);
  req.end();
});

// Also confirm a raw TCP connect to the same loopback port, separating
// "HTTP layer broken" from "loopback blocked".
setTimeout(() => {
  const s = net.connect(PORT, '127.0.0.1');
  s.on('connect', () => { log('H5 raw-tcp-loopback: CONNECTED'); s.destroy(); });
  s.on('error', (e) => { log(`H5 raw-tcp-loopback: FAILED ${e.code}`); });
  setTimeout(() => { try { s.destroy(); } catch {} }, 1500);
}, 300);

let done = false;
function finish() {
  if (done) return;
  done = true;
  setTimeout(() => {
    try { server.close(); } catch {}
    const fs = require('node:fs');
    fs.writeFileSync('C:\\Conductor\\results\\http-feasibility.txt', results.join('\n') + '\n', 'utf8');
    process.exit(0);
  }, 800);
}

setTimeout(() => { log('H9 timeout'); finish(); }, 20000);
