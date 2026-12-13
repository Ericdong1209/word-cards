import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createMemoryBackend,
  createStore,
  makeExport,
  mergeStates,
  parseExport,
} from '../js/storage.js';

test('failed backend keeps data in memory and reports failure', () => {
  const backend = {
    getItem: () => null,
    setItem: () => {
      throw new Error('quota exceeded');
    },
    removeItem: () => {},
  };
  let reported = 0;
  const store = createStore({ backend, debounceMs: 0, onError: () => { reported += 1; } });
  store.set('k', { a: 1 });
  store.flush();
  assert.deepEqual(store.get('k'), { a: 1 });
  assert.equal(store.failed, true);
  assert.equal(reported, 1);
});

test('memory backend round trips JSON', () => {
  const store = createStore({ backend: createMemoryBackend(), debounceMs: 0 });
  store.set('states', { a: 1 });
  store.flush();
  assert.deepEqual(store.get('states'), { a: 1 });
  assert.deepEqual(store.get('missing', { fallback: true }), { fallback: true });
});

test('export payload validates and round trips', () => {
  const payload = makeExport({
    states: { 'ability:e2c': { reps: 2 } },
    settings: { newPerDay: 20 },
    daily: { '2026-12-11': { new: 3 } },
  });
  const parsed = parseExport(JSON.stringify(payload));
  assert.deepEqual(parsed.states, payload.states);
  assert.equal(parsed.version, 1);
});

test('invalid export is rejected', () => {
  assert.throws(() => parseExport('not json'), /JSON/);
  assert.throws(() => parseExport(JSON.stringify({ version: 99, states: {}, settings: {} })), /版本/);
  assert.throws(() => parseExport(JSON.stringify({ version: 1, settings: {} })), /卡片状态/);
});

test('merge keeps the later review per card', () => {
  const merged = mergeStates(
    { a: { lastReview: 100, reps: 5 }, b: { lastReview: 300, reps: 1 } },
    { a: { lastReview: 200, reps: 2 }, c: { lastReview: 50, reps: 1 } },
  );
  assert.equal(merged.a.lastReview, 200);
  assert.equal(merged.b.lastReview, 300);
  assert.equal(merged.c.lastReview, 50);
});
