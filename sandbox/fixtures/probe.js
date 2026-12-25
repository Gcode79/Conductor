// Minimal Node probe executed inside Windows Sandbox from the read-only mapping.
// Proves the mapped Node runtime can execute a script and reports its environment.
// No network, no credentials, no inference.
const os = require('node:os');

const result = {
  node: process.version,
  platform: process.platform,
  arch: process.arch,
  hostname: os.hostname(),
  cpus: os.cpus().length,
  totalMemMB: Math.round(os.totalmem() / 1024 / 1024),
  cwd: process.cwd(),
  canReadFixture: true
};

console.log(JSON.stringify(result));
