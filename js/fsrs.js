// FSRS scheduler (19-parameter weights, decay -0.5, retention target 0.9).
// Pure functions only: the UI passes a state and gets a new state back.

export const DAY = 24 * 60 * 60 * 1000;
export const MINUTE = 60 * 1000;

export const RATINGS = Object.freeze({ again: 1, hard: 2, good: 3, easy: 4 });

// FSRS-5 default parameters.
export const DEFAULT_W = Object.freeze([
  0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046,
  1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315,
  2.9898, 0.51655, 0.6621,
]);

const DECAY = -0.5;
const FACTOR = 19 / 81;
const MAX_STABILITY = 36500;
const MAX_INTERVAL_DAYS = 3650;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function newCardState() {
  return {
    state: 'new',
    stability: 0,
    difficulty: 0,
    due: 0,
    lapses: 0,
    reps: 0,
    goodStreak: 0,
    step: 0,
    lastReview: 0,
    leech: false,
    hints: 0,
  };
}

function initStability(rating) {
  return Math.max(0.1, DEFAULT_W[rating - 1]);
}

function initDifficulty(rating) {
  return clamp(DEFAULT_W[4] - Math.exp(DEFAULT_W[5] * (rating - 1)) + 1, 1, 10);
}

function nextDifficulty(difficulty, rating) {
  const d = DEFAULT_W[7] * initDifficulty(4) + (1 - DEFAULT_W[7]) * (difficulty - DEFAULT_W[6] * (rating - 3));
  return clamp(d, 1, 10);
}

export function retrievability(elapsedDays, stability) {
  if (!stability || stability <= 0) return 0;
  return Math.pow(1 + (FACTOR * Math.max(0, elapsedDays)) / stability, DECAY);
}

export function nextInterval(stability, retention = 0.9) {
  if (!stability || stability <= 0) return 1;
  const days = (stability / FACTOR) * (Math.pow(retention, 1 / DECAY) - 1);
  return clamp(Math.round(days), 1, MAX_INTERVAL_DAYS);
}

function nextStability(difficulty, stability, elapsedDays, rating) {
  const r = retrievability(elapsedDays, stability);
  const hardPenalty = rating === RATINGS.hard ? DEFAULT_W[15] : 1;
  const easyBonus = rating === RATINGS.easy ? DEFAULT_W[16] : 1;
  const increase =
    Math.exp(DEFAULT_W[8]) *
    (11 - difficulty) *
    Math.pow(stability, -DEFAULT_W[9]) *
    (Math.exp((1 - r) * DEFAULT_W[10]) - 1) *
    hardPenalty *
    easyBonus;
  return clamp(stability * (1 + increase), 0.1, MAX_STABILITY);
}

function shortTermStability(stability, rating) {
  const next = stability * Math.exp(DEFAULT_W[17] * (rating - 3 + DEFAULT_W[18]));
  return clamp(next, 0.1, MAX_STABILITY);
}

/**
 * Apply one rating to a card state.
 * @param {object} state
 * @param {number} rating 1=Again 2=Hard 3=Good 4=Easy
 * @param {number} now epoch ms
 */
export function schedule(state, rating, now) {
  const s = { ...newCardState(), ...state };
  const ratingValue = Number(rating);
  if (![1, 2, 3, 4].includes(ratingValue)) {
    throw new Error(`invalid rating: ${rating}`);
  }

  const previousReview = s.lastReview || now;
  s.reps += 1;
  s.lastReview = now;

  if (s.state === 'new') {
    s.stability = initStability(ratingValue);
    s.difficulty = initDifficulty(ratingValue);
    s.state = 'learning';
    s.step = 0;
    const delay = ratingValue === 1 ? MINUTE : ratingValue === 2 ? 5 * MINUTE : ratingValue === 3 ? 10 * MINUTE : 15 * MINUTE;
    s.due = now + delay;
  } else if (s.state === 'learning' || s.state === 'relearning') {
    s.stability = shortTermStability(s.stability || initStability(ratingValue), ratingValue);
    if (ratingValue === 1) {
      if (s.state === 'relearning') s.lapses += 1;
      s.due = now + 10 * MINUTE;
    } else {
      s.state = 'review';
      s.due = now + nextInterval(s.stability) * DAY;
    }
  } else {
    const elapsedDays = Math.max(0, (now - previousReview) / DAY);
    if (ratingValue === 1) {
      s.lapses += 1;
      s.stability = shortTermStability(s.stability || initStability(ratingValue), 1);
      s.state = 'relearning';
      s.due = now + 10 * MINUTE;
    } else {
      s.stability = nextStability(s.difficulty, s.stability, elapsedDays, ratingValue);
      s.difficulty = nextDifficulty(s.difficulty, ratingValue);
      s.state = 'review';
      s.due = now + nextInterval(s.stability) * DAY;
    }
  }

  s.goodStreak = ratingValue >= 3 ? s.goodStreak + 1 : 0;
  s.leech = s.lapses >= 4;
  return s;
}

/** Interval label for a rating button; computed with the same schedule function. */
export function previewInterval(state, rating, now) {
  const next = schedule(state, rating, now);
  return formatInterval(next.due - now);
}

export function formatInterval(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '现在';
  if (ms < MINUTE) return '<1m';
  if (ms < 60 * MINUTE) return `${Math.round(ms / MINUTE)}m`;
  if (ms < DAY) return `${Math.round(ms / (60 * MINUTE))}h`;
  const days = ms / DAY;
  if (days < 30) return `${Math.round(days)}d`;
  if (days < 365) return `${(days / 30).toFixed(1)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}
