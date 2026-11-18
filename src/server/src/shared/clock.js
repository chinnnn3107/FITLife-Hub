'use strict';
// The current time. Services call clock.now() instead of new Date(),
// so a test can replace now() with a fixed time.
function now() {
  return new Date();
}

module.exports = { now };
