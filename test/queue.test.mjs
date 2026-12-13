import test from 'node:test';
import assert from 'node:assert/strict';

import { buildQueue } from '../js/queue.js';

const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);
const DAY = 86400000;

function makeCard(id, unit, { dir = 'e2c', mark = '' } = {}) {
  const noteId = id.split(':')[0];
  return {
    id,
    noteId,
    dir,
    note: {
      id: noteId,
      headword: noteId,
      mark,
      senses: [{ pos: 'n.', zh: '测试', unit, page: 1 }],
    },
  };
}

function dueState(offset = -1000) {
  return {
    state: 'review',
    due: NOW + offset,
    lastReview: NOW - 5 * DAY,
    stability: 5,
    difficulty: 5,
    lapses: 0,
    reps: 2,
    goodStreak: 1,
    leech: false,
  };
}

test('60 due reviews come before 20 new cards', () => {
  const dueCards = Array.from({ length: 60 }, (_, i) => makeCard(`d${i}:e2c`, i % 2 ? 'A' : 'B'));
  const newCards = Array.from({ length: 20 }, (_, i) => makeCard(`n${i}:e2c`, 'C'));
  const states = Object.fromEntries(dueCards.map((card) => [card.id, dueState()]));
  const result = buildQueue({
    cards: [...dueCards, ...newCards],
    states,
    now: NOW,
    newLimit: 20,
    units: ['A', 'B', 'C'],
  });
  assert.equal(result.dueCount, 60);
  assert.equal(result.newCount, 20);
  assert.equal(result.queue.length, 80);
  assert.ok(result.queue.slice(0, 60).every((card) => states[card.id]));
});

test('more than 80 due reviews stops new cards', () => {
  const dueCards = Array.from({ length: 90 }, (_, i) => makeCard(`d${i}:e2c`, 'A'));
  const newCards = Array.from({ length: 10 }, (_, i) => makeCard(`n${i}:e2c`, 'A'));
  const states = Object.fromEntries(dueCards.map((card) => [card.id, dueState()]));
  const result = buildQueue({ cards: [...dueCards, ...newCards], states, now: NOW, newLimit: 20, units: ['A'] });
  assert.equal(result.newCount, 0);
  assert.equal(result.newCapped, true);
});

test('due reviews interleave units', () => {
  const cards = Array.from({ length: 10 }, (_, i) => makeCard(`d${i}:e2c`, i % 2 ? 'A' : 'B'));
  const states = Object.fromEntries(cards.map((card) => [card.id, dueState()]));
  const result = buildQueue({ cards, states, now: NOW, newLimit: 0, units: ['A', 'B'] });
  assert.equal(new Set(result.queue.slice(0, 10).map((card) => card.note.senses[0].unit)).size, 2);
});

test('CN->EN card unlocks only after two good forward reviews', () => {
  const forward = makeCard('ability:e2c', 'A');
  const reverse = makeCard('ability:c2e', 'A', { dir: 'c2e' });
  const closed = buildQueue({
    cards: [forward, reverse],
    states: { 'ability:e2c': { ...dueState(DAY), goodStreak: 1 } },
    now: NOW,
    newLimit: 10,
    units: ['A'],
  });
  assert.equal(closed.queue.length, 0);

  const open = buildQueue({
    cards: [forward, reverse],
    states: { 'ability:e2c': { ...dueState(DAY), goodStreak: 2 } },
    now: NOW,
    newLimit: 10,
    units: ['A'],
  });
  assert.equal(open.queue.length, 1);
  assert.equal(open.queue[0].dir, 'c2e');
});

test('unit filter limits both directions', () => {
  const cards = [makeCard('a:e2c', 'A'), makeCard('b:e2c', 'B')];
  const result = buildQueue({ cards, states: {}, now: NOW, newLimit: 10, units: ['A', 'B'], unitFilter: ['B'] });
  assert.equal(result.queue.length, 1);
  assert.equal(result.queue[0].note.senses[0].unit, 'B');
});

test('starred cards are excluded when requested', () => {
  const cards = [makeCard('zone:e2c', 'A', { mark: '*' }), makeCard('ability:e2c', 'A')];
  const result = buildQueue({ cards, states: {}, now: NOW, newLimit: 10, units: ['A'], excludeStar: true });
  assert.equal(result.queue.length, 1);
  assert.equal(result.queue[0].note.headword, 'ability');
});
