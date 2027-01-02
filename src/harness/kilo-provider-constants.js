'use strict';

// Shared constants for the Kilo provider transport family (transport,
// pricing evidence, credential loading). Extracted from
// kilo-provider-transport.js (formal review F-02, 2026-12-29);
// values verbatim — pinned endpoint, closed outcome set, anonymous
// route binding and forbidden override fields.

const PINNED_ENDPOINT = 'https://ai-gateway.kilo.ai/api/v1';
// Upper bound on a provider response body. The dispatch path buffers the
// whole body in memory; without a cap a hostile or broken endpoint can
// exhaust the host broker's memory. Responses are chat completions, never
// legitimately anywhere near this size.
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const CHAT_PATH = '/chat/completions';

// Explicit authentication modes. CREDENTIAL is the existing behaviour and the
// default when no mode is set; ANONYMOUS is selected only by an explicit
// operator setting and never as a fallback from a missing credential.
const AUTH_MODES = Object.freeze(['CREDENTIAL', 'ANONYMOUS']);

// The Conductor route id and the provider's model id are distinct. Anonymous
// mode binds this exact pair; the route id is what the broker allowlists and the
// provider model id is the only value ever placed in the outbound request body.
const ANONYMOUS_ROUTE_ID = 'kilo/nvidia/nemotron-3.5-super-vl:free';
const ANONYMOUS_PROVIDER_MODEL = 'nvidia/nemotron-3.5-super-vl:free';

// Pricing evidence must come from the official unauthenticated catalog endpoint
// documented at https://kilo.ai/docs/gateway/models-and-providers. The ':free'
// suffix alone is never accepted as pricing evidence.
const ANONYMOUS_PRICING_SOURCE = 'kilo-catalog:GET https://ai-gateway.kilo.ai/api/v1/models';

// Caller-supplied fields that would steer authentication, destination, headers
// or model binding. Refused outright in anonymous mode.
const ANONYMOUS_FORBIDDEN_FIELDS = Object.freeze([
  'authorized', 'approved', 'isAuthorized', 'trusted', 'budget', 'callBudget', 'remainingCalls',
  'token', 'accessToken', 'access_token', 'credential', 'credentials', 'apiKey', 'api_key',
  'authorization', 'endpoint', 'baseURL', 'baseUrl', 'base_url', 'providerEndpoint',
  'authPath', 'credentialPath', 'authMode', 'authentication', 'auth', 'headers', 'cookie',
  'cookies', 'proxy', 'httpProxy', 'httpsProxy', 'noProxy', 'modelId', 'providerModel',
  'providerModelId', 'organizationId', 'orgId', 'byok', 'byokKey',
  'X-KiloCode-OrganizationId', 'x-kilocode-organizationid'
]);

const MODES = Object.freeze(['MOCK', 'LIVE']);

// Closed set of outcomes. Anything not listed here is a programming error.
const OUTCOME = Object.freeze({
  MOCK: 'MOCK_RESPONSE',
  DENIED: 'DENIED_BEFORE_DISPATCH',
  CONTACTED: 'PROVIDER_CONTACTED',
  CONFIRMED: 'PROVIDER_RESPONSE_CONFIRMED',
  USAGE_UNAVAILABLE: 'PROVIDER_USAGE_UNAVAILABLE',
  FAILED: 'PROVIDER_FAILED',
  UNKNOWN: 'PROVIDER_OUTCOME_UNKNOWN',
  CANCELLED: 'PROVIDER_CANCELLED',
  RATE_LIMITED: 'PROVIDER_RATE_LIMITED',
  QUOTA_EXHAUSTED: 'PROVIDER_QUOTA_EXHAUSTED'
});

module.exports = {
  PINNED_ENDPOINT,
  MAX_RESPONSE_BYTES,
  CHAT_PATH,
  AUTH_MODES,
  ANONYMOUS_ROUTE_ID,
  ANONYMOUS_PROVIDER_MODEL,
  ANONYMOUS_PRICING_SOURCE,
  ANONYMOUS_FORBIDDEN_FIELDS,
  MODES,
  OUTCOME
};
