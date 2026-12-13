import test from 'node:test';
import assert from 'node:assert/strict';

import { countCards, deriveCards, isProductionEligible } from '../js/vocab.js';

const vocab = {
  notes: [
    {
      id: 'ability',
      headword: 'ability',
      mark: '',
      senses: [{ pos: 'n.', zh: '才能；本领', unit: '7BU8', page: 123 }],
    },
    {
      id: 'on-foot',
      headword: 'on foot',
      mark: '',
      senses: [{ pos: '', zh: '步行', unit: '7AU2', page: 27 }],
    },
    {
      id: 'zone',
      headword: 'zone',
      mark: '*',
      senses: [{ pos: 'n.', zh: '区域', unit: '9AU5', page: 69 }],
    },
  ],
};

test('single words get both directions, phrases and starred words do not', () => {
  const cards = deriveCards(vocab);
  assert.deepEqual(countCards(cards), { e2c: 3, c2e: 1 });
  assert.deepEqual(
    cards.map((card) => card.id).sort(),
    ['ability:c2e', 'ability:e2c', 'on-foot:e2c', 'zone:e2c'],
  );
});

test('eligibility rules', () => {
  assert.equal(isProductionEligible(vocab.notes[0]), true);
  assert.equal(isProductionEligible(vocab.notes[1]), false);
  assert.equal(isProductionEligible(vocab.notes[2]), false);
});
