/**
 * GOTO — Core Word Ladder Engine
 * Strict 1-letter swap rules, live BFS shortest-path Par solver,
 * Wordle-style column feedback, 2-stage hints, and spoiler-free emoji sharing.
 */
import { DICTIONARY, WORD_LIST } from './dictionary.js';

export const CURATED_PUZZLES = [
  { id: 'pies-bake', start: 'PIES', goal: 'BAKE', title: 'Bakery Ladder' },
  { id: 'cold-warm', start: 'COLD', goal: 'WARM', title: 'Thaw Out' },
  { id: 'head-tail', start: 'HEAD', goal: 'TAIL', title: 'End to End' },
  { id: 'love-hate', start: 'LOVE', goal: 'HATE', title: 'Thin Line' },
  { id: 'gold-silk', start: 'GOLD', goal: 'SILK', title: 'Silk Road' },
  { id: 'fish-bird', start: 'FISH', goal: 'BIRD', title: 'Sea to Sky' },
  { id: 'snow-melt', start: 'SNOW', goal: 'MELT', title: 'Spring Thaw' },
  { id: 'ship-dock', start: 'SHIP', goal: 'DOCK', title: 'Safe Harbor' },
  { id: 'four-five', start: 'FOUR', goal: 'FIVE', title: 'Count Up' }
];

/**
 * Returns the indices where two 4-letter words differ.
 */
export function diffIndices(a, b) {
  const diffs = [];
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    if (a[i] !== b[i]) diffs.push(i);
  }
  return diffs;
}

/**
 * Standard Wordle 2-pass color evaluation against the goal word.
 * Returns an array of 4 statuses: 'correct' | 'present' | 'absent'
 */
export function evaluateWordleColors(word, goal) {
  const w = word.toUpperCase();
  const g = goal.toUpperCase();
  const result = Array(4).fill('absent');
  const remaining = {};

  // Pass 1: exact matches (Green)
  for (let i = 0; i < 4; i++) {
    if (w[i] === g[i]) {
      result[i] = 'correct';
    } else {
      remaining[g[i]] = (remaining[g[i]] || 0) + 1;
    }
  }

  // Pass 2: wrong-position matches (Yellow)
  for (let i = 0; i < 4; i++) {
    if (result[i] === 'correct') continue;
    if (remaining[w[i]] > 0) {
      result[i] = 'present';
      remaining[w[i]]--;
    }
  }

  return result;
}

/**
 * Breadth-First Search for the shortest valid 1-letter-swap ladder from start to goal.
 * Returns array of words [start, ..., goal] or null if unreachable.
 */
export function findShortestPath(start, goal, dict = DICTIONARY) {
  const s = start.toUpperCase();
  const g = goal.toUpperCase();
  if (s.length !== 4 || g.length !== 4) return null;
  if (!dict.has(s) || !dict.has(g)) return null;
  if (s === g) return [s];

  const queue = [[s]];
  const visited = new Set([s]);
  let head = 0;

  while (head < queue.length) {
    const path = queue[head++];
    const current = path[path.length - 1];

    for (let i = 0; i < 4; i++) {
      const prefix = current.slice(0, i);
      const suffix = current.slice(i + 1);
      for (let c = 65; c <= 90; c++) {
        const ch = String.fromCharCode(c);
        if (ch === current[i]) continue;
        const next = prefix + ch + suffix;
        if (next === g) return [...path, next];
        if (dict.has(next) && !visited.has(next)) {
          visited.add(next);
          queue.push([...path, next]);
        }
      }
    }
  }

  return null;
}

/**
 * Validates a candidate move under strict 1-letter swap rules.
 */
export function validateMove(candidate, previousWord, usedWords = new Set(), dict = DICTIONARY) {
  const word = String(candidate || '').trim().toUpperCase();
  const prev = String(previousWord || '').trim().toUpperCase();

  if (!/^[A-Z]{4}$/.test(word)) {
    return { valid: false, reason: 'Enter a 4-letter word' };
  }
  if (word === prev) {
    return { valid: false, reason: 'Same word — change 1 letter' };
  }
  const diffs = diffIndices(prev, word);
  if (diffs.length !== 1) {
    return { valid: false, reason: `Changed ${diffs.length} letters — swap only 1` };
  }
  if (!dict.has(word)) {
    return { valid: false, reason: `${word} is not in dictionary` };
  }
  if (usedWords.has(word)) {
    return { valid: false, reason: `${word} was already used` };
  }

  return { valid: true, word, changedIndex: diffs[0] };
}

/**
 * 2-stage hint from current word toward goal word:
 * - stage 1: nudges which column (0..3) to swap
 * - stage 2: suggests the Par-optimal next word
 */
export function getHint(currentWord, goalWord, stage = 1, dict = DICTIONARY) {
  const path = findShortestPath(currentWord, goalWord, dict);
  if (!path || path.length < 2) {
    return { available: false, message: 'No path found from current word — try Undo!' };
  }
  const nextWord = path[1];
  const diffs = diffIndices(currentWord.toUpperCase(), nextWord);
  const col = diffs[0];
  if (stage <= 1) {
    return {
      available: true,
      stage: 1,
      column: col,
      stepsRemaining: path.length - 1,
      message: `Hint 1/2: Try changing letter #${col + 1} (${currentWord[col]}). Tap Hint again for a word.`
    };
  }
  return {
    available: true,
    stage: 2,
    column: col,
    suggestedWord: nextWord,
    stepsRemaining: path.length - 1,
    message: `Hint 2/2: Try ${nextWord} (changes letter #${col + 1}).`
  };
}

/**
 * Generates a random solvable 4-letter puzzle with Par in [minPar, maxPar].
 */
export function generateRandomPuzzle(minPar = 4, maxPar = 6, dict = DICTIONARY, wordList = WORD_LIST) {
  const maxAttempts = 80;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const start = wordList[Math.floor(Math.random() * wordList.length)];
    const goal = wordList[Math.floor(Math.random() * wordList.length)];
    if (start === goal) continue;
    // Prefer words sharing at most 1 letter in the same spot so the puzzle feels rewarding
    if (diffIndices(start, goal).length < 3) continue;
    const path = findShortestPath(start, goal, dict);
    if (path) {
      const par = path.length - 1;
      if (par >= minPar && par <= maxPar) {
        return {
          id: `rand-${start.toLowerCase()}-${goal.toLowerCase()}`,
          start,
          goal,
          par,
          title: 'Random Pair'
        };
      }
    }
  }
  // Safe fallback
  const fallback = CURATED_PUZZLES[0];
  const path = findShortestPath(fallback.start, fallback.goal, dict);
  return { ...fallback, par: path ? path.length - 1 : 5 };
}

/**
 * Computes golf-style rating and Games Vault score for a solved ladder.
 */
export function computeScore(steps, par, hintsUsed = 0) {
  const diff = steps - par;
  let rating = 'PAR';
  if (diff < 0) rating = 'EAGLE';
  else if (diff === 0) rating = 'PAR';
  else if (diff === 1) rating = 'BOGEY (+1)';
  else if (diff === 2) rating = 'DOUBLE (+2)';
  else rating = `+${diff} OVER PAR`;

  const base = 1000 + par * 100;
  const overPenalty = Math.max(0, diff) * 120;
  const hintPenalty = hintsUsed * 150;
  const score = Math.max(100, base - overPenalty - hintPenalty);

  return { score, rating, diff };
}

/**
 * Builds a spoiler-free Wordle emoji grid for sharing.
 */
export function buildShareText({ start, goal, par, rungs, mode, players }) {
  const steps = rungs.length - 1;
  const { rating } = computeScore(steps, par, 0);
  const emojiMap = { correct: '🟩', present: '🟨', absent: '⬛' };
  const modeTag = mode === 'coop' && players?.length >= 2
    ? ` • Co-op (${players.map(p => p.name).join(' & ')})`
    : '';

  const lines = [
    `GOTO ${start} → ${goal} (${steps}/${par} • ${rating})${modeTag}`,
    ''
  ];

  for (let i = 1; i < rungs.length; i++) {
    const colors = evaluateWordleColors(rungs[i].word, goal);
    lines.push(colors.map(c => emojiMap[c]).join(''));
  }

  return lines.join('\n');
}
