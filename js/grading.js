// Answer normalization, accepted-answer sets, near-miss detection and hints.

export function normalizeAnswer(value) {
  let s = String(value ?? '').toLowerCase();
  s = s.replace(/[’‘]/g, "'");
  s = s.replace(/[‐‑‒–—]/g, '-');
  s = s.replace(/…/g, '...');
  s = s.replace(/\.{3,}/g, ' ');
  s = s.replace(/-/g, ' ');
  s = s.replace(/[.,;:!?。，；：！？]+$/g, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export function splitGloss(zh) {
  return String(zh ?? '')
    .split(/[；;]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** All headwords that could answer a card built from this note. */
export function acceptedAnswers(note, glossIndex = {}, wordIndex = {}) {
  const set = new Set([note.headword]);
  const pos = note.senses?.[0]?.pos || '';
  for (const sense of note.senses || []) {
    for (const part of splitGloss(sense.zh)) {
      for (const word of glossIndex[part] || []) {
        if (word.toLowerCase() === note.headword.toLowerCase()) continue;
        const candidate = wordIndex[word.toLowerCase()];
        if (pos && candidate?.senses?.length) {
          const candidatePos = candidate.senses.map((item) => item.pos);
          if (!candidatePos.includes(pos)) continue;
        }
        set.add(word);
      }
    }
  }
  return [...set];
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[n];
}

/**
 * Judge a typed answer.
 * @returns {{status:'correct'|'near'|'wrong'|'empty', matched?:string, expected:string, diff?:object}}
 */
export function judge(input, note, glossIndex = {}, wordIndex = {}) {
  const norm = normalizeAnswer(input);
  const expected = note.headword;
  if (!norm) return { status: 'empty', expected };
  const accepted = acceptedAnswers(note, glossIndex, wordIndex);
  for (const candidate of accepted) {
    if (normalizeAnswer(candidate) === norm) {
      return { status: 'correct', expected, matched: candidate };
    }
  }
  let best = null;
  for (const candidate of accepted) {
    const target = normalizeAnswer(candidate);
    const distance = levenshtein(norm, target);
    if (distance === 1 && Math.min(norm.length, target.length) >= 5) {
      best = { candidate, distance };
      break;
    }
  }
  if (best) {
    return { status: 'near', expected, matched: best.candidate, diff: diffParts(norm, normalizeAnswer(best.candidate)) };
  }
  return { status: 'wrong', expected };
}

function diffParts(input, expected) {
  let prefix = 0;
  while (prefix < input.length && prefix < expected.length && input[prefix] === expected[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < input.length - prefix &&
    suffix < expected.length - prefix &&
    input[input.length - 1 - suffix] === expected[expected.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return {
    input,
    expected,
    type: 'replace',
    prefix,
    suffix,
  };
}

/** Progressive hint: 1 = first letter, 2 = masked word, 3 = unit + part of speech. */
export function hintFor(note, level, unitHint = '') {
  const word = note.headword;
  const pos = (note.senses?.[0]?.pos) || '';
  if (level <= 1) return `${word.slice(0, 1)}…`;
  if (level === 2) {
    return word
      .split('')
      .map((ch, index) => {
        if (index === 0) return ch;
        if (ch === ' ') return ' ';
        if (ch === '-') return '-';
        return '·';
      })
      .join('');
  }
  const unit = unitHint || note.senses?.[0]?.unit || '';
  return [unit, pos].filter(Boolean).join(' · ') || '—';
}
