'use strict';

// Snapshot fixture: the client entry point the observation mechanisms observe.
// It exists so a snapshot digest can be recomputed from real bytes on disk.

async function search(destination) {
  const res = await fetch(`/api/listings?q=${encodeURIComponent(destination)}`);
  if (!res.ok) throw new Error(`search failed: ${res.status}`);
  return res.json();
}

module.exports = { search };
