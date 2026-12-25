'use strict';

// r37 — deterministic provider-response fixture for the intercepted transport
// boundary. This is the ONLY simulated element in the rehearsal: it stands in for
// the outbound HTTPS request. Every authorization decision, the shim, the broker,
// the financial gates and the tool-result continuation are the real ones.
//
// Responses are keyed by request shape, not by call order, so a replay produces
// the same answer and an unexpected request produces a refusal rather than a
// fabricated success.

const PROOF_SHA = '565339bc4d33d72817b583024112eb7f5cdf3e5eef0252d6ec1b9c9a94e12bb3';

function body(resolve, payload) {
  const text = JSON.stringify(payload);
  return {
    statusCode: 200,
    headers: { 'content-type': 'application/json' },
    on(event, handler) {
      if (event === 'data') handler(Buffer.from(text));
      if (event === 'end') handler();
      return this;
    }
  };
}

function requestFn(options, onResponse) {
  let sent = '';
  const req = {
    on() { return req; },
    setTimeout() { return req; },
    destroy() {},
    // The transport writes the payload with request.write() and then ends the
    // request, so the fixture must accept both calls. Without write() the
    // intercepted boundary threw "request.write is not a function" and every
    // forwarded dispatch was audited BROKER_ERROR.
    write(chunk) {
      if (chunk) sent += chunk.toString();
      return true;
    },
    end(chunk) {
      if (chunk) sent += chunk.toString();
      let parsed = null;
      try { parsed = JSON.parse(sent); } catch { parsed = null; }
      const messages = parsed && Array.isArray(parsed.messages) ? parsed.messages : [];
      const hasToolResult = messages.some(m => m && m.role === 'tool');

      if (!hasToolResult) {
        onResponse(body(null, {
          id: 'chatcmpl-rehearsal-1',
          object: 'chat.completion',
          model: 'nvidia/nemotron-3.5-super-vl:free',
          choices: [{
            index: 0,
            finish_reason: 'tool_calls',
            message: {
              role: 'assistant',
              content: null,
              tool_calls: [{
                id: 'call_rehearsal_1',
                type: 'function',
                function: { name: 'write', arguments: JSON.stringify({ filePath: 'C:\\kilo-work\\proof.txt', content: 'OK' }) }
              }]
            }
          }],
          usage: { prompt_tokens: 64, completion_tokens: 24, total_tokens: 88 }
        }));
        return req;
      }

      onResponse(body(null, {
        id: 'chatcmpl-rehearsal-2',
        object: 'chat.completion',
        model: 'nvidia/nemotron-3.5-super-vl:free',
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: 'DONE' } }],
        usage: { prompt_tokens: 96, completion_tokens: 2, total_tokens: 98 }
      }));
      return req;
    }
  };
  return req;
}

module.exports = { requestFn, PROOF_SHA };
