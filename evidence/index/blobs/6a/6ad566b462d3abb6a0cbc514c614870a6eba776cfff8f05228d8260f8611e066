'use strict';
// End-to-end proof of the REAL kill path: a real opencode.cmd shim spawns a real
// descendant node process; the transport's deadline path must terminate the
// trial's tree (taskkill /PID .. /T /F) while an unrelated sentinel survives.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createLiveTransport } = require('../../scripts/iso/opencode-transport');

const base = path.join(__dirname, '..', 'evidence', 'sentinel-test');
fs.rmSync(base, { recursive: true, force: true });
const binDir = path.join(base, 'bin');
const ws = path.join(base, 'ws');
fs.mkdirSync(binDir, { recursive: true });
fs.mkdirSync(ws, { recursive: true });
const descendantPidFile = path.join(base, 'descendant.pid');

// Shim: the "opencode" the transport will really spawn (cmd -> node descendant).
fs.writeFileSync(
  path.join(binDir, 'opencode.cmd'),
  `@echo off\r\nnode -e "require('fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(()=>{}, 60000)" "${descendantPidFile}"\r\n`
);

const sentinel = spawn(process.execPath, ['-e', 'setTimeout(()=>{}, 60000)'], { stdio: 'ignore' });
process.env.PATH = `${binDir};${process.env.PATH}`;

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

const transport = createLiveTransport({
  model: 'openrouter/nvidia/nemotron-3.5-super-vl:free',
  limits: { deadlineMs: 400 }
});

transport.run({ task: 'sentinel test', workspace: ws }).then((res) => {
  setTimeout(() => {
    const descendantPid = fs.existsSync(descendantPidFile) ? Number(fs.readFileSync(descendantPidFile, 'utf8')) : null;
    const report = {
      killed: res.killed,
      descendantPid,
      descendantAlive: descendantPid ? alive(descendantPid) : 'never-started',
      sentinelPid: sentinel.pid,
      sentinelAlive: alive(sentinel.pid)
    };
    fs.writeFileSync(path.join(base, 'result.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
    sentinel.kill();
    process.exit(report.descendantAlive === false && report.sentinelAlive === true && /deadline/.test(String(res.killed)) ? 0 : 1);
  }, 1200);
});
