'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { lastSessionId, sessionLines, clip } = require('../scripts/diagnose-last-session.js');

describe('diagnose-last-session helpers', () => {
  it('finds the most recent session id in log lines', () => {
    const lines = [
      'timestamp=t1 session.id=ses_OLD message=created',
      'timestamp=t2 session.id=ses_OLD message=loop',
      'timestamp=t3 session.id=ses_NEW message=created',
      'no session here',
    ];
    assert.equal(lastSessionId(lines), 'ses_NEW');
    assert.equal(lastSessionId(['nothing']), null);
    assert.equal(lastSessionId([]), null);
  });

  it('filters lines by session', () => {
    const lines = ['a ses_X b', 'c ses_Y d', 'e ses_X f'];
    assert.deepEqual(sessionLines(lines, 'ses_X'), ['a ses_X b', 'e ses_X f']);
    assert.deepEqual(sessionLines(lines, null), []);
  });

  it('clips long lines and collapses whitespace', () => {
    const long = `x  ${'y'.repeat(400)}`;
    const c = clip(long);
    assert.ok(c.length <= 301);
    assert.ok(!c.includes('  '));
  });
});
