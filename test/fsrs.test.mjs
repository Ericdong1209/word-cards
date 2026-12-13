import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DAY,
  MINUTE,
  RATINGS,
  formatInterval,
  newCardState,
  previewInterval,
  retrievability,
  schedule,
} from '../js/fsrs.js';

const NOW = Date.UTC(2026, 0, 1, 9, 0, 0);

test('new card: Again comes back in one minute', () => {
  const state = schedule(newCardState(), RATINGS.again, NOW);
  assert.equal(state.state, 'learning');
  assert.equal(state.due - NOW, MINUTE);
});

test('new card: Good schedules a ten minute learning step', () => {
  const state = schedule(newCardState(), RATINGS.good, NOW);
  assert.equal(state.due - NOW, 10 * MINUTE);
  assert.equal(previewInterval(newCardState(), RATINGS.good, NOW), '10m');
});

test('learning card graduates to review with at least one day', () => {
  const learning = schedule(newCardState(), RATINGS.good, NOW);
  const graduated = schedule(learning, RATINGS.good, learning.due);
  assert.equal(graduated.state, 'review');
  assert.ok(graduated.due - learning.due >= DAY);
  assert.equal(graduated.goodStreak, 2);
});

test('failing again while relearning counts toward the leech threshold', () => {
  const relearning = {
    ...newCardState(),
    state: 'relearning',
    stability: 2,
    difficulty: 6,
    due: NOW,
    lastReview: NOW - 10 * MINUTE,
    reps: 4,
    lapses: 3,
  };
  const failed = schedule(relearning, RATINGS.again, NOW);
  assert.equal(failed.lapses, 4);
  assert.equal(failed.leech, true);
});

test('review lapse enters relearning for ten minutes', () => {
  const review = {
    ...newCardState(),
    state: 'review',
    stability: 10,
    difficulty: 5,
    due: NOW,
    lastReview: NOW - 10 * DAY,
    reps: 4,
  };
  const lapsed = schedule(review, RATINGS.again, NOW);
  assert.equal(lapsed.state, 'relearning');
  assert.equal(lapsed.due - NOW, 10 * MINUTE);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.goodStreak, 0);
});

test('fourth Again marks the card as a leech', () => {
  const review = {
    ...newCardState(),
    state: 'review',
    stability: 5,
    difficulty: 5,
    due: NOW,
    lastReview: NOW - 5 * DAY,
    reps: 4,
    lapses: 3,
  };
  const lapsed = schedule(review, RATINGS.again, NOW);
  assert.equal(lapsed.lapses, 4);
  assert.equal(lapsed.leech, true);
});

test('preview value equals the scheduled due time', () => {
  const states = [
    newCardState(),
    schedule(newCardState(), RATINGS.good, NOW),
    { ...newCardState(), state: 'review', stability: 8, difficulty: 5, due: NOW, lastReview: NOW - 8 * DAY, reps: 3 },
  ];
  for (const state of states) {
    for (const rating of [1, 2, 3, 4]) {
      const preview = previewInterval(state, rating, NOW);
      const actual = formatInterval(schedule(state, rating, NOW).due - NOW);
      assert.equal(preview, actual);
    }
  }
});

test('retrievability is about 0.9 at the stability horizon', () => {
  const r = retrievability(10, 10);
  assert.ok(Math.abs(r - 0.9) < 1e-9);
});
