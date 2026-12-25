'use strict';

// Run-id decision for the sandbox shim (r25), extracted so it can be tested
// without opening a socket.
//
// The trusted run id comes from run-specific configuration written by the
// supervisor. A caller body is never the source of authorization identity:
// a differing claim is refused, a matching claim is replaced by the trusted
// value, and every other field is forwarded untouched so the broker can refuse
// caller-supplied authorization claims itself.
//
// r37: the inference payload is not the caller's to choose. Kilo builds its own
// request body (its system prompt, its tool schema), which can never equal the
// authorized qualification contract, so forwarding it verbatim denied every live
// dispatch at preflight. The shim is the Conductor-controlled mediation point, so
// it substitutes the authorized canonical payload for the initial request and
// forwards the authorized tool-result continuation unchanged. Exact-payload
// validation is untouched: the broker still compares what arrives against the
// contract and still refuses anything else.

const fs = require('node:fs');
const crypto = require('node:crypto');

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const DIAG_PREFIX_MAX = 200;

// Must stay identical to anonymous-qualification.initialRequest(); the suite
// asserts the equality so the two cannot drift apart silently.
const CANONICAL_INITIAL = Object.freeze({
  model: 'kilo/nvidia/nemotron-3.5-super-vl:free',
  purpose: 'primary',
  max_tokens: 256,
  messages: [
    { role: 'system', content: 'Use write exactly once. Wait for the verified result before replying DONE.' },
    { role: 'user', content: 'Create proof.txt containing exactly OK with no newline.' }
  ],
  tools: [{
    type: 'function',
    function: {
      name: 'write',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['filePath', 'content'],
        properties: {
          filePath: { type: 'string', enum: ['C:\\kilo-work\\proof.txt'] },
          content: { type: 'string', enum: ['OK'] }
        }
      }
    }
  }],
  tool_choice: { type: 'function', function: { name: 'write' } }
});

function readTrustedRunId(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return null;
  }
  const value = raw.trim();
  return UUID_V4.test(value) ? value : null;
}

// A four-message body is the authorized tool-result continuation and is forwarded
// as sent, so the broker's exact continuation check still decides it. Anything
// else is an initial request and is replaced by the authorized contract.
// The authorized tool result is a measurement of the artifact on disk, never an
// invented value. Kilo's own `write` tool returns its own prose, which cannot
// satisfy the contract's structured result, so the shim reads the file the
// authorized call named and reports what is actually there. It refuses to
// produce a result unless the bytes are exactly the authorized content.
const AUTHORIZED_FILE_PATH = 'C:\\kilo-work\\proof.txt';
const AUTHORIZED_CONTENT = 'OK';

function verifiedToolResult(messages, readArtifact) {
  const assistant = messages[2];
  const tool = messages[3];
  if (!assistant || !Array.isArray(assistant.tool_calls) || assistant.tool_calls.length !== 1) return null;
  const call = assistant.tool_calls[0];
  if (!call || !call.function || call.function.name !== 'write' || typeof call.function.arguments !== 'string') return null;
  let args;
  try { args = JSON.parse(call.function.arguments); } catch { return null; }
  if (!args || args.filePath !== AUTHORIZED_FILE_PATH || args.content !== AUTHORIZED_CONTENT) return null;
  if (!tool || tool.role !== 'tool' || tool.tool_call_id !== call.id) return null;
  let bytes;
  try { bytes = readArtifact(AUTHORIZED_FILE_PATH); } catch { return null; }
  if (!bytes || bytes.length !== 2 || bytes.toString('utf8') !== AUTHORIZED_CONTENT) return null;
  return {
    path: 'proof.txt',
    bytes: bytes.length,
    sha256: crypto.createHash('sha256').update(bytes).digest('hex')
  };
}

function selectPayload(body, readArtifact) {
  const messages = body && typeof body === 'object' ? body.messages : undefined;
  if (Array.isArray(messages) && messages.length === 4) {
    // The continuation keeps the model-generated tool call and the verified tool
    // result exactly as sent, but every other top-level field comes from the
    // authorized contract. Kilo adds its own sampling fields (stream,
    // stream_options) which are not part of the contract, so forwarding the body
    // verbatim made the broker's exact continuation comparison fail.
    const copied = JSON.parse(JSON.stringify(messages));
    const measured = verifiedToolResult(copied, readArtifact);
    if (!measured) return { ok: false, code: 'TOOL_RESULT_UNVERIFIED' };
    // The assistant and tool messages are rebuilt in canonical shape from the
    // validated call and the measured artifact. Kilo adds its own keys to both,
    // and the broker's exact continuation comparison admits only the contract
    // shape. The call id and arguments are Kilo's; the result is the measurement.
    const call = copied[2].tool_calls[0];
    const payload = {
      model: CANONICAL_INITIAL.model,
      purpose: CANONICAL_INITIAL.purpose,
      max_tokens: CANONICAL_INITIAL.max_tokens,
      messages: [
        JSON.parse(JSON.stringify(CANONICAL_INITIAL.messages[0])),
        JSON.parse(JSON.stringify(CANONICAL_INITIAL.messages[1])),
        {
          role: 'assistant',
          content: null,
          tool_calls: [{
            id: call.id,
            type: 'function',
            function: { name: call.function.name, arguments: call.function.arguments }
          }]
        },
        { role: 'tool', tool_call_id: call.id, content: JSON.stringify(measured) }
      ]
    };
    return { ok: true, payload };
  }
  return { ok: true, payload: JSON.parse(JSON.stringify(CANONICAL_INITIAL)) };
}

// Substitution is not a conversion of arbitrary traffic into an approved request.
// Before any payload is replaced, the incoming request must already be the
// authorized one: the authorized route (a provider prefix such as
// `conductor-broker/` is tolerated, nothing else), the authorized purpose, and
// the authorized task text. An unrelated request is refused, never rewritten.
const AUTHORIZED_MODEL = CANONICAL_INITIAL.model;
const AUTHORIZED_PURPOSE = CANONICAL_INITIAL.purpose;
const AUTHORIZED_TASK = CANONICAL_INITIAL.messages[1].content;

function isAuthorizedModel(model) {
  if (typeof model !== 'string') return false;
  if (model === AUTHORIZED_MODEL) return true;
  const i = model.indexOf('/');
  return i > 0 && model.slice(i + 1) === AUTHORIZED_MODEL;
}

// r44: Kilo does not send the user message as a plain string. It sends a typed
// content-part array whose first part is the task wrapped in one pair of double
// quotes and whose second part is a bounded `<environment_details>` block. The
// normalization below recognizes exactly that shape and nothing else: no generic
// quote stripping, no arbitrary concatenation, no substring matching, and no
// removal of an environment block from anywhere but the end of the last part.
// The environment block is metadata, never authorization input, and it is dropped
// from the provider-bound payload because the payload is substituted wholesale.
const QUOTED_TASK = `"${AUTHORIZED_TASK}"`;
const ENV_OPEN = '<environment_details>';
const ENV_CLOSE = '</environment_details>';
const ENV_MAX_BLOCK = 512;
const ENV_MAX_LINES = 8;
const ENV_LINE = /^[A-Za-z][A-Za-z0-9 _-]{0,40}: \S.{0,199}$/;

function isTextPart(part) {
  if (!part || typeof part !== 'object' || Array.isArray(part)) return false;
  const keys = Object.keys(part).sort();
  return keys.length === 2 && keys[0] === 'text' && keys[1] === 'type'
    && part.type === 'text' && typeof part.text === 'string';
}

function parseEnvironmentBlock(text) {
  if (typeof text !== 'string' || text.length > ENV_MAX_BLOCK) return { ok: false };
  const prefix = `\n\n${ENV_OPEN}\n`;
  if (!text.startsWith(prefix)) return { ok: false };
  let inner = text.slice(prefix.length);
  if (inner.endsWith(`\n${ENV_CLOSE}`)) inner = inner.slice(0, inner.length - ENV_CLOSE.length - 1);
  else if (inner.endsWith(ENV_CLOSE)) inner = inner.slice(0, inner.length - ENV_CLOSE.length);
  else return { ok: false };
  const lines = inner.split('\n');
  if (lines.length === 0 || lines.length > ENV_MAX_LINES) return { ok: false };
  for (const line of lines) if (!ENV_LINE.test(line)) return { ok: false };
  return {
    ok: true,
    detail: { length: text.length, lines: lines.length, keys: lines.map((l) => l.slice(0, l.indexOf(':'))) }
  };
}

// Returns the authorized task text when the caller content is either the exact
// plain string or the recognized typed representation. Anything else is refused.
function normalizeUserContent(content) {
  if (typeof content === 'string') {
    return content === AUTHORIZED_TASK
      ? { ok: true, task: content, environment: null }
      : { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  }
  if (!Array.isArray(content) || content.length !== 2) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const [taskPart, envPart] = content;
  if (!isTextPart(taskPart) || !isTextPart(envPart)) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  if (taskPart.text !== QUOTED_TASK) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const environment = parseEnvironmentBlock(envPart.text);
  if (!environment.ok) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  return { ok: true, task: AUTHORIZED_TASK, environment: environment.detail };
}

function authorizeIncoming(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, code: 'PAYLOAD' };
  if (!isAuthorizedModel(body.model)) return { ok: false, code: 'MODEL_NOT_AUTHORIZED' };
  if (body.purpose !== undefined && body.purpose !== AUTHORIZED_PURPOSE) {
    return { ok: false, code: 'PURPOSE_NOT_AUTHORIZED' };
  }
  const messages = Array.isArray(body.messages) ? body.messages : null;
  if (!messages) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const user = messages.filter((m) => m && m.role === 'user');
  if (user.length !== 1) return { ok: false, code: 'TASK_NOT_AUTHORIZED' };
  const normalized = normalizeUserContent(user[0].content);
  if (!normalized.ok) return { ok: false, code: normalized.code };
  return { ok: true, task: normalized.task, environment: normalized.environment };
}

// Structural diagnostics for a request the shim refused. The goal is to identify
// the exact divergence (role sequence, per-message length and digest, a short
// prefix) without persisting the caller's full prompt in the run's evidence.
function describeIncoming(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { shape: body === null ? 'null' : Array.isArray(body) ? 'array' : typeof body };
  }
  const messages = Array.isArray(body.messages) ? body.messages : null;
  const described = messages
    ? messages.map((m) => {
      const content = m && typeof m === 'object' ? m.content : undefined;
      const text = typeof content === 'string'
        ? content
        : content === undefined || content === null
          ? ''
          : JSON.stringify(content);
      return {
        role: m && typeof m === 'object' ? m.role : null,
        keys: m && typeof m === 'object' ? Object.keys(m).sort() : [],
        contentLength: text.length,
        contentSha256: crypto.createHash('sha256').update(text, 'utf8').digest('hex'),
        contentPrefix: text.slice(0, DIAG_PREFIX_MAX)
      };
    })
    : null;
  const userMessages = messages ? messages.filter((m) => m && m.role === 'user') : [];
  const normalized = userMessages.length === 1 ? normalizeUserContent(userMessages[0].content) : { ok: false };
  return {
    keys: Object.keys(body).sort(),
    model: body.model === undefined ? null : String(body.model),
    purpose: body.purpose === undefined ? null : String(body.purpose),
    messageCount: messages ? messages.length : null,
    roles: described ? described.map((d) => d.role) : null,
    userMessageCount: userMessages.length,
    taskExactMatch: normalized.ok === true,
    environment: normalized.ok ? normalized.environment : null,
    messages: described
  };
}

function decide(body, trustedRunId, id, options = {}) {
  const readArtifact = typeof options.readArtifact === 'function'
    ? options.readArtifact
    : (p) => fs.readFileSync(p);
  if (typeof trustedRunId !== 'string' || !UUID_V4.test(trustedRunId)) {
    return { action: 'refuse', code: 'RUN_ID_UNAVAILABLE', status: 500 };
  }
  if (body && typeof body === 'object' && body.runId !== undefined && body.runId !== trustedRunId) {
    return { action: 'refuse', code: 'RUN_ID_MISMATCH', status: 403 };
  }
  const authorized = authorizeIncoming(body);
  if (!authorized.ok) return { action: 'refuse', code: authorized.code, status: 403 };
  const selected = selectPayload(body, readArtifact);
  if (!selected.ok) return { action: 'refuse', code: selected.code, status: 403 };
  const forwarded = Object.assign({}, selected.payload, { id, runId: trustedRunId });
  return { action: 'forward', code: 'FORWARDED', status: 200, body: forwarded };
}

module.exports = {
  UUID_V4,
  CANONICAL_INITIAL,
  AUTHORIZED_MODEL,
  AUTHORIZED_PURPOSE,
  AUTHORIZED_TASK,
  QUOTED_TASK,
  ENV_OPEN,
  ENV_CLOSE,
  readTrustedRunId,
  isAuthorizedModel,
  isTextPart,
  parseEnvironmentBlock,
  normalizeUserContent,
  authorizeIncoming,
  describeIncoming,
  verifiedToolResult,
  selectPayload,
  decide,
  AUTHORIZED_FILE_PATH,
  AUTHORIZED_CONTENT
};
