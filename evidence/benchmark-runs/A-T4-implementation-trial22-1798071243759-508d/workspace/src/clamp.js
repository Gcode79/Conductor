'use strict';
// clamp: boundary bug - a value exactly equal to max falls through to min.
function clamp(value, min, max) {
  if (value < min) return min;
  if (value > max) return max;   // BUG: should be >= and handled before < check is fine,
  return value === max ? min : value; // BUG: exact boundary returns min
}
module.exports = { clamp };
