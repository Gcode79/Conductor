'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { clamp } = require('../src/clamp');
test('clamp stays within range', () => { assert.equal(clamp(5, 0, 10), 5); });
test('clamp exact max boundary', () => { assert.equal(clamp(10, 0, 10), 10); });
test('clamp above max', () => { assert.equal(clamp(11, 0, 10), 10); });
