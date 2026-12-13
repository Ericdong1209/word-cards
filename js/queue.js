// Daily queue: due reviews first, then new cards, interleaved by unit.

export const MAX_REVIEWS_WITHOUT_NEW = 80;

export function cardUnit(card) {
  return card.note?.senses?.[0]?.unit || '';
}

function gateOpen(card, states) {
  if (card.dir !== 'c2e') return true;
  const forward = states[`${card.noteId}:e2c`];
  return Boolean(forward && forward.goodStreak >= 2);
}

function interleave(list) {
  const groups = new Map();
  for (const card of list) {
    const unit = cardUnit(card);
    if (!groups.has(unit)) groups.set(unit, []);
    groups.get(unit).push(card);
  }
  if (groups.size <= 1) return list.slice();
  const keys = [...groups.keys()];
  const out = [];
  let index = 0;
  while (out.length < list.length) {
    let added = false;
    for (const key of keys) {
      const group = groups.get(key);
      if (index < group.length) {
        out.push(group[index]);
        added = true;
      }
    }
    if (!added) break;
    index += 1;
  }
  return out;
}

/**
 * @param {object} options
 * @param {Array} options.cards
 * @param {object} options.states cardId -> state
 * @param {number} options.now epoch ms
 * @param {number} options.newLimit remaining new cards for today
 * @param {string[]} options.units ordered unit list
 * @param {string[]} options.unitFilter
 * @param {boolean} options.excludeStar
 * @param {number} options.maxReviewsWithoutNew
 */
export function buildQueue({
  cards,
  states,
  now,
  newLimit = 20,
  units = [],
  unitFilter = [],
  excludeStar = false,
  maxReviewsWithoutNew = MAX_REVIEWS_WITHOUT_NEW,
}) {
  const filtered = cards.filter((card) => {
    if (!unitFilter.length) return true;
    return unitFilter.includes(cardUnit(card));
  });

  const due = [];
  const fresh = [];
  for (const card of filtered) {
    const state = states[card.id];
    if (state) {
      if (!state.leech && state.state !== 'new' && state.due <= now) due.push(card);
      continue;
    }
    if (excludeStar && card.note?.mark === '*') continue;
    if (!gateOpen(card, states)) continue;
    fresh.push(card);
  }

  const unitRank = new Map(units.map((unit, index) => [unit, index]));
  const noteRank = new Map();
  for (const card of filtered) {
    if (!noteRank.has(card.noteId)) noteRank.set(card.noteId, noteRank.size);
  }
  const dirRank = { e2c: 0, c2e: 1 };
  fresh.sort((a, b) => {
    const ua = unitRank.get(cardUnit(a)) ?? 99;
    const ub = unitRank.get(cardUnit(b)) ?? 99;
    if (ua !== ub) return ua - ub;
    const na = noteRank.get(a.noteId) ?? 0;
    const nb = noteRank.get(b.noteId) ?? 0;
    if (na !== nb) return na - nb;
    return (dirRank[a.dir] ?? 9) - (dirRank[b.dir] ?? 9);
  });

  const allowedNew = due.length > maxReviewsWithoutNew ? 0 : Math.max(0, newLimit);
  const newCards = fresh.slice(0, allowedNew);

  return {
    queue: [...interleave(due), ...newCards],
    dueCount: due.length,
    newCount: newCards.length,
    newCapped: due.length > maxReviewsWithoutNew,
  };
}

/** Remaining new-card budget for today (0..settings.newPerDay). */
export function remainingNew(settings, daily) {
  const used = Number(daily?.new || 0);
  return Math.max(0, Number(settings?.newPerDay ?? 20) - used);
}
