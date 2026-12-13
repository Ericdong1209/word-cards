// Vocabulary loading and deterministic note -> card derivation.

export async function loadVocab(url = './data/vocab.json') {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`词库加载失败：HTTP ${response.status}`);
  const vocab = await response.json();
  if (!vocab || !Array.isArray(vocab.notes)) throw new Error('词库格式不正确');
  return vocab;
}

export function isProductionEligible(note) {
  return !String(note.headword).includes(' ') && note.mark !== '*';
}

export function deriveCards(vocab) {
  const cards = [];
  for (const note of vocab.notes) {
    cards.push({ id: `${note.id}:e2c`, noteId: note.id, dir: 'e2c', note });
    if (isProductionEligible(note)) {
      cards.push({ id: `${note.id}:c2e`, noteId: note.id, dir: 'c2e', note });
    }
  }
  return cards;
}

export function countCards(cards) {
  return cards.reduce(
    (acc, card) => {
      acc[card.dir] = (acc[card.dir] || 0) + 1;
      return acc;
    },
    { e2c: 0, c2e: 0 },
  );
}

export function noteUnit(note) {
  return note?.senses?.[0]?.unit || '';
}

export function notePos(note) {
  return note?.senses?.[0]?.pos || '';
}
