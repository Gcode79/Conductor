// Fixture-only native Kilo catalog witness. Never register this in a normal
// profile. Its process-local opt-in is NOT proof of network/OS isolation.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const PHASES = new Set(['baseline', 'loaded', 'removed']);
const DEADLINE_MS = 5000;

function refuse(code) { throw new Error(code); }
function samePath(a, b) {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}
function exactDirectory(dir) {
  const stat = fs.lstatSync(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink() || !samePath(fs.realpathSync(dir), dir)) {
    refuse('WITNESS_FIXTURE_PATH_REFUSED');
  }
}

function fixture(input, options) {
  if (process.env.CONDUCTOR_NATIVE_WITNESS !== '1') refuse('WITNESS_MODE_REQUIRED');
  if (!options || Object.getPrototypeOf(options) !== Object.prototype ||
      Reflect.ownKeys(options).length !== 2) refuse('WITNESS_OPTIONS_REFUSED');
  const id = Object.getOwnPropertyDescriptor(options, 'fixtureId')?.value;
  const phase = Object.getOwnPropertyDescriptor(options, 'phase')?.value;
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || !PHASES.has(phase)) {
    refuse('WITNESS_OPTIONS_REFUSED');
  }
  const base = path.join(ROOT, 'evidence', 'reconciliation', 'kilo-native-' + id);
  const workspace = path.join(base, 'workspace');
  exactDirectory(base);
  exactDirectory(workspace);
  if (typeof input?.directory !== 'string' || typeof input?.worktree !== 'string' ||
      !samePath(input.directory, workspace) || !samePath(input.worktree, workspace)) {
    refuse('WITNESS_FIXTURE_IDENTITY_REFUSED');
  }
  const url = input.serverUrl;
  if (!(url instanceof URL) || url.protocol !== 'http:' ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || !url.port ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    refuse('WITNESS_LOCAL_HOST_REQUIRED');
  }
  const client = input.client?.tool;
  if (typeof client?.ids !== 'function') refuse('WITNESS_CLIENT_UNAVAILABLE');
  const output = path.join(base, 'witness-' + phase + '.json');
  if (fs.existsSync(output)) refuse('WITNESS_OUTPUT_EXISTS');
  return { base, workspace, phase, client, output };
}

function validIds(ids) {
  return Array.isArray(ids) && ids.length > 0 && ids.length <= 4096 &&
    ids.every(id => typeof id === 'string' && id.length > 0 && id.length <= 512 &&
      id.trim() === id && !/[\x00-\x1f\x7f]/.test(id)) && new Set(ids).size === ids.length &&
    Buffer.byteLength(JSON.stringify(ids), 'utf8') <= 256 * 1024;
}

export default {
  id: 'conductor-qualification-witness',
  async server(input, options) {
    const { base, workspace, phase, client, output } = fixture(input, options);
    let disposed = false;
    let pending;
    const cancellation = new AbortController();

    async function capture() {
      const timer = setTimeout(() => cancellation.abort(), DEADLINE_MS);
      let result = { phase, code: 'WITNESS_CATALOG_UNAVAILABLE' };
      try {
        // Use only the host-provided authenticated client. No direct fetch,
        // credential lookup, provider call, or server/endpoint override.
        const abort = new Promise(resolve => cancellation.signal.addEventListener('abort',
          () => resolve(null), { once: true }));
        const response = await Promise.race([abort,
          client.ids({ directory: workspace }, { signal: cancellation.signal, throwOnError: true })]);
        if (cancellation.signal.aborted) result.code = 'WITNESS_CATALOG_ABORTED';
        else if (validIds(response?.data)) result = { phase, code: 'WITNESS_CATALOG_CAPTURED', ids: response.data };
        else result.code = 'WITNESS_CATALOG_INVALID';
      } catch {
        if (cancellation.signal.aborted) result.code = 'WITNESS_CATALOG_ABORTED';
      } finally {
        clearTimeout(timer);
      }
      if (disposed) return { phase, code: 'WITNESS_DISPOSED' };
      try {
        exactDirectory(base);
        fs.writeFileSync(output, JSON.stringify(result) + '\n', { flag: 'wx', encoding: 'utf8' });
        return { phase, code: result.code };
      } catch {
        return { phase, code: 'WITNESS_EVIDENCE_WRITE_REFUSED' };
      }
    }

    return {
      // The fixture operator must create an empty session after startup. The
      // event type triggers at most one observation; it is not proof that
      // the session is empty. Never inspect event properties.
      async event({ event } = {}) {
        if (disposed || pending || process.env.CONDUCTOR_NATIVE_WITNESS !== '1' ||
            event?.type !== 'session.created') return;
        if (fs.existsSync(output)) return { phase, code: 'WITNESS_OUTPUT_EXISTS' };
        pending = capture();
        return pending;
      },
      async dispose() {
        disposed = true;
        cancellation.abort();
        if (pending) await pending;
      }
    };
  }
};
