'use strict';

// Snapshot fixture: the server entry point the observation mechanisms observe.

const routes = [
  { method: 'GET', path: '/api/listings' },
  { method: 'GET', path: '/api/availability' },
  { method: 'POST', path: '/api/bookings' },
  { method: 'DELETE', path: '/api/bookings/:id' }
];

module.exports = { routes };
