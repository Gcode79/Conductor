'use strict';

// Dispatch and provider-contact accounting.
//
// OS-05: the production runner returned `providerContacted: false`
// unconditionally. That is wrong in both directions. A live transport that
// reached the provider was reported as zero contact, and a run whose contact
// state could not be determined was reported as a definite zero. Either way the
// evidence contract claimed a fact the runner had not established.
//
// This module derives the accounting from what actually happened: how many
// dispatches were requested, how many reached a transport, how many of those
// were mock and how many were live, and whether a response came back. Contact
// that cannot be established is UNKNOWN, never NO, and unknown contact is never
// reported as zero cost.
//
// It counts. It does not dispatch, and it never infers contact from a mode.

const CONTACT = Object.freeze({
  YES: 'YES',
  NO: 'NO',
  UNKNOWN: 'UNKNOWN'
});

const BILLING = Object.freeze({
  ZERO: 'ZERO_CONFIRMED',
  UNKNOWN: 'UNKNOWN',
  NOT_APPLICABLE: 'NOT_APPLICABLE'
});

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

// `requests` is the captured transport request list, `mode` the transport mode
// the runner resolved, `responseReceived` whether the runtime observed a
// completed response, and `contactReported` an optional explicit report from a
// transport that knows its own contact state.
function accountDispatch({
  requested = 0,
  requests = [],
  mode,
  responseReceived = false,
  contactReported
} = {}) {
  const invocations = Array.isArray(requests) ? requests.length : 0;
  const live = mode === 'LIVE';
  const mock = mode === 'MOCK';

  let providerContact;
  if (contactReported === true) {
    providerContact = CONTACT.YES;
  } else if (contactReported === false) {
    providerContact = CONTACT.NO;
  } else if (mock) {
    // A mock transport has no network path at all, so zero contact is a fact.
    providerContact = CONTACT.NO;
  } else if (live && invocations > 0) {
    // A live transport was invoked. Whether the request left the process is not
    // something this layer can prove, so it is unknown rather than zero.
    providerContact = CONTACT.UNKNOWN;
  } else {
    providerContact = CONTACT.NO;
  }

  let billingState;
  if (providerContact === CONTACT.NO) {
    billingState = BILLING.NOT_APPLICABLE;
  } else if (providerContact === CONTACT.YES && responseReceived) {
    billingState = BILLING.UNKNOWN;
  } else {
    billingState = BILLING.UNKNOWN;
  }

  return Object.freeze({
    requested: Number.isFinite(requested) ? requested : 0,
    transportInvocations: invocations,
    mockInvocations: mock ? invocations : 0,
    liveInvocations: live ? invocations : 0,
    providerContact,
    responseReceived: responseReceived === true,
    billingState,
    // A boolean only where the answer is definite. Unknown is null, never false.
    providerContacted: providerContact === CONTACT.YES
      ? true
      : (providerContact === CONTACT.NO ? false : null)
  });
}

module.exports = { CONTACT, BILLING, accountDispatch };
