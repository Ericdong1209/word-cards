import test from 'node:test';
import assert from 'node:assert/strict';

import {
  acceptedAnswers,
  hintFor,
  judge,
  normalizeAnswer,
  splitGloss,
} from '../js/grading.js';

const note = {
  id: 'add',
  headword: 'add',
  mark: '',
  senses: [{ pos: 'v.', zh: '增加；添加', unit: '7AU8', page: 117 }],
};

const glossIndex = {
  增加: ['add', 'increase', 'raise'],
  添加: ['add'],
};

const wordIndex = {
  add: note,
  increase: { id: 'increase', headword: 'increase', senses: [{ pos: 'v.', zh: '增加', unit: '9AU1', page: 13 }] },
  raise: { id: 'raise', headword: 'raise', senses: [{ pos: 'v.', zh: '增加', unit: '9BU1', page: 7 }] },
  advice: { id: 'advice', headword: 'advice', senses: [{ pos: 'n.', zh: '建议', unit: '7BU1', page: 4 }] },
  advise: { id: 'advise', headword: 'advise', senses: [{ pos: 'v.', zh: '建议', unit: '8AU8', page: 117 }] },
};

const effect = {
  id: 'effect',
  headword: 'effect',
  mark: '',
  senses: [{ pos: 'n.', zh: '影响；效果', unit: '9AU4', page: 53 }],
};

const effectGloss = { 影响: ['affect', 'effect', 'influence'], 效果: ['effect'] };
const effectWords = {
  ...wordIndex,
  effect,
  affect: { id: 'affect', headword: 'affect', senses: [{ pos: 'v.', zh: '影响', unit: '9AU4', page: 53 }] },
  influence: { id: 'influence', headword: 'influence', senses: [{ pos: 'n.', zh: '影响', unit: '9BU3', page: 37 }] },
};

test('normalizeAnswer folds case, ellipsis, hyphens and trailing punctuation', () => {
  assert.equal(normalizeAnswer('  ADD … to… '), 'add to');
  assert.equal(normalizeAnswer('Well-Known。'), 'well known');
  assert.equal(normalizeAnswer('don’t'), "don't");
});

test('accepted answers include the gloss index set', () => {
  const set = acceptedAnswers(note, glossIndex, wordIndex);
  assert.ok(set.includes('add'));
  assert.ok(set.includes('increase'));
  assert.ok(set.includes('raise'));
});

test('POS mismatch is not accepted as an answer', () => {
  const set = acceptedAnswers(effect, effectGloss, effectWords);
  assert.ok(set.includes('influence'));
  assert.ok(!set.includes('affect'));
});

test('splitGloss splits on Chinese semicolons', () => {
  assert.deepEqual(splitGloss('才能；本领'), ['才能', '本领']);
});

test('multi-answer gloss is accepted', () => {
  const result = judge('increase', note, glossIndex, wordIndex);
  assert.equal(result.status, 'correct');
  assert.equal(result.matched, 'increase');
});

test('near miss is not auto-correct', () => {
  const result = judge('affect', effect, effectGloss, effectWords);
  assert.equal(result.status, 'near');
  assert.equal(result.expected, 'effect');
});

test('wrong answer stays wrong', () => {
  const result = judge('abandon', effect, effectGloss, effectWords);
  assert.equal(result.status, 'wrong');
});

test('empty answer is empty', () => {
  assert.equal(judge('   ', effect, {}).status, 'empty');
});

test('hints unlock in order', () => {
  assert.equal(hintFor(note, 1), 'a…');
  assert.equal(hintFor(note, 2), 'a··');
  assert.equal(hintFor(note, 3), '7AU8 · v.');
});
