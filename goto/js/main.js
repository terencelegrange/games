/**
 * GOTO — Interactive UI Controller
 * Wires physical & on-screen keyboard, click-tile 1-slot pre-fill,
 * Undo, 2-stage Hints, Solo & Co-op Relay modes, Puzzles modal, and Games Vault scoring.
 */
import { DICTIONARY } from './dictionary.js';
import {
  CURATED_PUZZLES,
  evaluateWordleColors,
  findShortestPath,
  validateMove,
  getHint,
  generateRandomPuzzle,
  computeScore,
  buildShareText
} from './engine.js';
import { sound } from './audio.js';
import { storage } from './storage.js';

const PLAYER_COLORS = ['#2563eb', '#db2777', '#d97706', '#7c3aed'];
const KEY_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', '⌫']
];

const state = {
  puzzle: null,
  puzzleIndex: 0,
  par: 5,
  rungs: [], // { word, changedIndex, playerIndex }
  draft: ['', '', '', ''],
  lockedSlots: new Set(), // when user clicks a tile on latest rung to swap just 1 slot
  activeSlot: 0,
  solved: false,
  hintsUsed: 0,
  hintStageForStep: 0,
  hintColumn: null,
  mode: 'solo', // 'solo' | 'coop'
  players: [
    { name: 'Player 1', color: PLAYER_COLORS[0] },
    { name: 'Player 2', color: PLAYER_COLORS[1] }
  ],
  turnIndex: 0,
  keyStates: {} // letter -> 'correct' | 'present' | 'absent'
};

const $ = id => document.getElementById(id);

function initTheme() {
  const theme = storage.getTheme();
  document.documentElement.setAttribute('data-theme', theme);
  $('btn-theme').textContent = theme === 'dark' ? '☀️' : '🌙';
}

function toggleTheme() {
  const cur = document.documentElement.getAttribute('data-theme') || 'light';
  const next = cur === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  storage.setTheme(next);
  $('btn-theme').textContent = next === 'dark' ? '☀️' : '🌙';
}

function setStatus(message, type = '') {
  const bar = $('status-bar');
  bar.textContent = message;
  bar.className = 'status-bar' + (type ? ` ${type}` : '');
}

function resetDraft() {
  state.draft = ['', '', '', ''];
  state.lockedSlots.clear();
  state.activeSlot = 0;
}

function loadPuzzle(puzzle, puzzleIndex = -1) {
  const path = findShortestPath(puzzle.start, puzzle.goal, DICTIONARY);
  state.puzzle = { ...puzzle, start: puzzle.start.toUpperCase(), goal: puzzle.goal.toUpperCase() };
  state.puzzleIndex = puzzleIndex;
  state.par = path ? path.length - 1 : (puzzle.par || 5);
  state.rungs = [{ word: state.puzzle.start, changedIndex: -1, playerIndex: -1 }];
  state.solved = false;
  state.hintsUsed = 0;
  state.hintStageForStep = 0;
  state.hintColumn = null;
  state.turnIndex = 0;
  state.keyStates = {};
  resetDraft();

  updateKeyStatesFromWord(state.puzzle.start);
  setStatus('Swap 1 letter per step to reach the goal word.');
  renderAll();
}

function updateKeyStatesFromWord(word) {
  const rank = { absent: 1, present: 2, correct: 3 };
  const colors = evaluateWordleColors(word, state.puzzle.goal);
  for (let i = 0; i < 4; i++) {
    const ch = word[i];
    const next = colors[i];
    const prev = state.keyStates[ch];
    if (!prev || rank[next] > rank[prev]) {
      state.keyStates[ch] = next;
    }
  }
}

function recomputeKeyStates() {
  state.keyStates = {};
  for (const rung of state.rungs) {
    updateKeyStatesFromWord(rung.word);
  }
}

function renderHeaderAndHud() {
  $('puzzle-name').textContent = state.puzzle.title || 'Word Ladder';
  $('puzzle-pair').textContent = `${state.puzzle.start} → ${state.puzzle.goal}`;
  $('hud-steps').textContent = String(state.rungs.length - 1);
  $('hud-par').textContent = String(state.par);
  $('hud-best').textContent = String(storage.getHighScore());
  $('goal-tag').textContent = `PAR ${state.par}`;

  $('btn-undo').disabled = state.rungs.length <= 1 || state.solved;
  $('btn-hint').disabled = state.solved;
  $('btn-coop').classList.toggle('active', state.mode === 'coop');
  $('btn-coop').textContent = state.mode === 'coop' ? `👥 Co-op (${state.players.length})` : '👥 Co-op';

  const coopBanner = $('coop-banner');
  if (state.mode === 'coop') {
    coopBanner.hidden = false;
    const activePlayer = state.players[state.turnIndex % state.players.length];
    $('turn-dot').style.background = activePlayer.color;
    $('turn-label').textContent = state.solved ? 'Team Victory!' : `${activePlayer.name}'s turn`;

    const roster = $('coop-roster');
    roster.innerHTML = '';
    state.players.forEach((p, idx) => {
      const span = document.createElement('span');
      span.className = 'roster-pill' + (idx === state.turnIndex % state.players.length && !state.solved ? ' current' : '');
      span.textContent = p.name;
      if (idx === state.turnIndex % state.players.length && !state.solved) {
        span.style.background = p.color;
      }
      roster.appendChild(span);
    });
  } else {
    coopBanner.hidden = true;
  }
}

function renderGoalRow() {
  const container = $('goal-tiles');
  container.innerHTML = '';
  for (let i = 0; i < 4; i++) {
    const tile = document.createElement('div');
    tile.className = 'tile correct';
    tile.textContent = state.puzzle.goal[i];
    container.appendChild(tile);
  }
}

function prefillForSlot(colIndex) {
  if (state.solved) return;
  const latestWord = state.rungs[state.rungs.length - 1].word;
  state.draft = latestWord.split('');
  state.draft[colIndex] = '';
  state.lockedSlots = new Set([0, 1, 2, 3].filter(i => i !== colIndex));
  state.activeSlot = colIndex;
  sound.tap();
  setStatus(`Swapping letter #${colIndex + 1} of ${latestWord} — type 1 letter & press Enter.`);
  renderBoard();
}

function renderBoard() {
  const container = $('ladder-rungs');
  container.innerHTML = '';

  state.rungs.forEach((rung, idx) => {
    const isStart = idx === 0;
    const isLatest = idx === state.rungs.length - 1 && !state.solved;
    const row = document.createElement('div');
    row.className = 'rung-row' + (isLatest ? ' latest' : '');

    const meta = document.createElement('div');
    meta.className = 'rung-meta';
    meta.textContent = isStart ? 'START' : `#${idx}`;
    row.appendChild(meta);

    const group = document.createElement('div');
    group.className = 'tiles-group';
    const colors = evaluateWordleColors(rung.word, state.puzzle.goal);

    for (let c = 0; c < 4; c++) {
      const tile = document.createElement('div');
      tile.className = `tile ${colors[c]}`;
      if (rung.changedIndex === c) tile.classList.add('changed');
      if (isLatest && state.hintColumn === c) tile.classList.add('hint-col');
      tile.textContent = rung.word[c];

      if (isLatest) {
        tile.title = `Click to swap letter #${c + 1}`;
        tile.addEventListener('click', () => prefillForSlot(c));
      }
      group.appendChild(tile);
    }
    row.appendChild(group);

    const right = document.createElement('div');
    right.className = 'rung-right';
    if (state.mode === 'coop' && rung.playerIndex >= 0 && state.players[rung.playerIndex]) {
      const p = state.players[rung.playerIndex];
      const badge = document.createElement('span');
      badge.className = 'player-badge';
      badge.style.background = p.color;
      badge.textContent = p.name;
      badge.title = p.name;
      right.appendChild(badge);
    }
    row.appendChild(right);

    container.appendChild(row);
  });

  // Active input row if not yet solved
  if (!state.solved) {
    const inputRow = document.createElement('div');
    inputRow.className = 'rung-row input-row';
    inputRow.id = 'active-input-row';

    const meta = document.createElement('div');
    meta.className = 'rung-meta';
    meta.textContent = `#${state.rungs.length}`;
    inputRow.appendChild(meta);

    const group = document.createElement('div');
    group.className = 'tiles-group';

    for (let c = 0; c < 4; c++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      const ch = state.draft[c];
      if (ch) {
        tile.textContent = ch;
        tile.classList.add('filled');
        if (state.lockedSlots.has(c)) tile.classList.add('prefilled');
      }
      if (c === state.activeSlot) tile.classList.add('active-slot');
      tile.addEventListener('click', () => {
        state.activeSlot = c;
        renderBoard();
      });
      group.appendChild(tile);
    }
    inputRow.appendChild(group);

    const right = document.createElement('div');
    right.className = 'rung-right';
    inputRow.appendChild(right);

    container.appendChild(inputRow);
  }

  // Keep latest row in view
  container.scrollTop = container.scrollHeight;
}

function renderKeyboard() {
  const kb = $('keyboard');
  kb.innerHTML = '';

  KEY_ROWS.forEach(rowKeys => {
    const rowEl = document.createElement('div');
    rowEl.className = 'kb-row';

    rowKeys.forEach(k => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kb-key';
      if (k === 'ENTER' || k === '⌫') btn.classList.add('wide');
      if (state.keyStates[k]) btn.classList.add(state.keyStates[k]);
      btn.textContent = k;
      btn.addEventListener('click', () => handleKey(k));
      rowEl.appendChild(btn);
    });

    kb.appendChild(rowEl);
  });
}

function renderAll() {
  renderHeaderAndHud();
  renderGoalRow();
  renderBoard();
  renderKeyboard();
}

function shakeActiveRow() {
  const row = $('active-input-row');
  if (!row) return;
  row.classList.remove('shake');
  void row.offsetWidth;
  row.classList.add('shake');
}

function handleLetterInput(letter) {
  if (state.solved) return;
  sound.tap();

  // If in 1-slot swap mode (3 locked slots), fill the unlocked slot directly
  if (state.lockedSlots.size === 3) {
    const openIdx = [0, 1, 2, 3].find(i => !state.lockedSlots.has(i));
    if (openIdx !== undefined) {
      state.draft[openIdx] = letter;
      state.activeSlot = openIdx;
      renderBoard();
      return;
    }
  }

  // Normal typing mode
  let target = state.activeSlot;
  if (target < 0 || target > 3) target = state.draft.findIndex(c => !c);
  if (target === -1) return;

  state.draft[target] = letter;
  const nextEmpty = state.draft.findIndex((c, idx) => !c && idx > target);
  if (nextEmpty !== -1) state.activeSlot = nextEmpty;
  else {
    const anyEmpty = state.draft.findIndex(c => !c);
    state.activeSlot = anyEmpty !== -1 ? anyEmpty : 3;
  }
  renderBoard();
}

function handleBackspace() {
  if (state.solved) return;
  sound.delete();

  if (state.lockedSlots.size === 3) {
    const openIdx = [0, 1, 2, 3].find(i => !state.lockedSlots.has(i));
    if (openIdx !== undefined && state.draft[openIdx]) {
      state.draft[openIdx] = '';
      state.activeSlot = openIdx;
      renderBoard();
      return;
    }
    // Second backspace clears pre-fill completely
    resetDraft();
    renderBoard();
    return;
  }

  if (state.draft[state.activeSlot]) {
    state.draft[state.activeSlot] = '';
  } else {
    for (let i = state.activeSlot - 1; i >= 0; i--) {
      if (state.draft[i]) {
        state.draft[i] = '';
        state.activeSlot = i;
        break;
      }
    }
  }
  renderBoard();
}

function handleSubmit() {
  if (state.solved) return;
  const candidate = state.draft.join('');
  const prevWord = state.rungs[state.rungs.length - 1].word;
  const used = new Set(state.rungs.map(r => r.word));

  const check = validateMove(candidate, prevWord, used, DICTIONARY);
  if (!check.valid) {
    sound.invalid();
    setStatus(check.reason, 'error');
    shakeActiveRow();
    return;
  }

  const playerIdx = state.mode === 'coop' ? (state.turnIndex % state.players.length) : -1;
  state.rungs.push({
    word: check.word,
    changedIndex: check.changedIndex,
    playerIndex: playerIdx
  });
  updateKeyStatesFromWord(check.word);
  state.hintStageForStep = 0;
  state.hintColumn = null;
  resetDraft();

  if (check.word === state.puzzle.goal) {
    state.solved = true;
    sound.win();
    onPuzzleSolved();
  } else {
    if (state.mode === 'coop') state.turnIndex++;
    const matches = evaluateWordleColors(check.word, state.puzzle.goal).filter(c => c === 'correct').length;
    sound.step(matches);
    setStatus(`Nice! ${check.word} accepted.`, '');
  }

  renderAll();
}

function handleUndo() {
  if (state.rungs.length <= 1 || state.solved) return;
  state.rungs.pop();
  if (state.mode === 'coop' && state.turnIndex > 0) state.turnIndex--;
  state.hintStageForStep = 0;
  state.hintColumn = null;
  resetDraft();
  recomputeKeyStates();
  sound.undo();
  setStatus('Undid last step.');
  renderAll();
}

function handleHint() {
  if (state.solved) return;
  const currentWord = state.rungs[state.rungs.length - 1].word;
  const nextStage = state.hintStageForStep >= 1 ? 2 : 1;
  const hint = getHint(currentWord, state.puzzle.goal, nextStage, DICTIONARY);

  if (!hint.available) {
    sound.invalid();
    setStatus(hint.message, 'error');
    return;
  }

  sound.hint();
  if (state.hintStageForStep < nextStage) {
    state.hintsUsed++;
    state.hintStageForStep = nextStage;
  }
  state.hintColumn = hint.column;
  setStatus(hint.message, 'hint');
  renderBoard();
}

function onPuzzleSolved() {
  const steps = state.rungs.length - 1;
  const { score, rating } = computeScore(steps, state.par, state.hintsUsed);

  storage.markSolved(state.puzzle.id, steps, state.par);
  storage.recordToVault({
    score,
    level: Math.max(1, state.puzzleIndex + 1),
    result: `${rating} (${steps} STEPS)`.slice(0, 32)
  });

  setStatus(`Solved in ${steps} steps (${rating})!`, 'success');

  $('win-title').textContent = state.mode === 'coop' ? 'Team Ladder Complete!' : `Solved! (${rating})`;
  $('win-steps').textContent = String(steps);
  $('win-par').textContent = String(state.par);
  $('win-score').textContent = String(score);

  const breakdown = $('win-coop-breakdown');
  if (state.mode === 'coop') {
    breakdown.hidden = false;
    breakdown.innerHTML = '';
    const counts = state.players.map(() => 0);
    state.rungs.forEach(r => {
      if (r.playerIndex >= 0 && r.playerIndex < counts.length) counts[r.playerIndex]++;
    });
    state.players.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'coop-breakdown-item';
      const left = document.createElement('span');
      const badge = document.createElement('span');
      badge.className = 'player-badge';
      badge.style.background = p.color;
      badge.textContent = p.name;
      left.appendChild(badge);

      const right = document.createElement('strong');
      right.textContent = `${counts[idx]} ${counts[idx] === 1 ? 'word' : 'words'}`;
      row.append(left, right);
      breakdown.appendChild(row);
    });
  } else {
    breakdown.hidden = true;
  }

  const shareText = buildShareText({
    start: state.puzzle.start,
    goal: state.puzzle.goal,
    par: state.par,
    rungs: state.rungs,
    mode: state.mode,
    players: state.players
  });
  $('win-emoji').textContent = shareText;
  $('win-modal').showModal();
}

function handleKey(key) {
  if (key === 'ENTER') handleSubmit();
  else if (key === '⌫' || key === 'BACKSPACE') handleBackspace();
  else if (/^[A-Z]$/.test(key)) handleLetterInput(key);
}

/* Puzzles Modal */
function openPuzzlesModal() {
  const grid = $('puzzle-grid');
  grid.innerHTML = '';
  const solvedMap = storage.getSolvedPuzzles();

  CURATED_PUZZLES.forEach((p, idx) => {
    const path = findShortestPath(p.start, p.goal, DICTIONARY);
    const par = path ? path.length - 1 : 5;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'puzzle-card-btn';
    if (state.puzzle.id === p.id) btn.classList.add('current');
    if (solvedMap[p.id]) btn.classList.add('solved');

    const pairEl = document.createElement('span');
    pairEl.className = 'pc-pair';
    pairEl.textContent = `${p.start}→${p.goal}`;

    const parEl = document.createElement('span');
    parEl.className = 'pc-par';
    parEl.textContent = solvedMap[p.id]
      ? `✓ ${solvedMap[p.id].steps}/${par}`
      : `Par ${par}`;

    btn.append(pairEl, parEl);
    btn.addEventListener('click', () => {
      loadPuzzle(p, idx);
      $('puzzles-modal').close();
    });
    grid.appendChild(btn);
  });

  $('custom-error').textContent = '';
  $('custom-error').className = 'status-bar';
  $('puzzles-modal').showModal();
}

/* Co-op Relay Modal */
function renderCoopPlayerInputs() {
  const list = $('coop-players-list');
  list.innerHTML = '';

  state.players.forEach((p, idx) => {
    const row = document.createElement('div');
    row.className = 'player-input-row';

    const dot = document.createElement('span');
    dot.className = 'turn-dot';
    dot.style.background = p.color;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'text-input';
    input.maxLength = 14;
    input.value = p.name;
    input.placeholder = `Player ${idx + 1}`;
    input.addEventListener('input', () => {
      state.players[idx].name = input.value.trim() || `Player ${idx + 1}`;
    });

    row.append(dot, input);

    if (state.players.length > 2) {
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.className = 'act-btn';
      rm.textContent = '✕';
      rm.addEventListener('click', () => {
        state.players.splice(idx, 1);
        renderCoopPlayerInputs();
      });
      row.appendChild(rm);
    }

    list.appendChild(row);
  });

  $('btn-add-player').disabled = state.players.length >= 4;
}

function openCoopModal() {
  renderCoopPlayerInputs();
  $('coop-modal').showModal();
}

/* Global Event Bindings */
function bindEvents() {
  $('btn-theme').addEventListener('click', toggleTheme);

  let muted = false;
  $('btn-audio').addEventListener('click', () => {
    muted = !muted;
    sound.setMuted(muted);
    $('btn-audio').textContent = muted ? '🔇' : '🔊';
  });

  $('btn-undo').addEventListener('click', handleUndo);
  $('btn-hint').addEventListener('click', handleHint);
  $('btn-restart').addEventListener('click', () => loadPuzzle(state.puzzle, state.puzzleIndex));
  $('btn-random').addEventListener('click', () => loadPuzzle(generateRandomPuzzle(4, 6, DICTIONARY), -1));

  $('btn-puzzles').addEventListener('click', openPuzzlesModal);
  $('btn-modal-random').addEventListener('click', () => {
    loadPuzzle(generateRandomPuzzle(4, 6, DICTIONARY), -1);
    $('puzzles-modal').close();
  });

  $('custom-form').addEventListener('submit', e => {
    e.preventDefault();
    const start = $('custom-start').value.trim().toUpperCase();
    const goal = $('custom-goal').value.trim().toUpperCase();
    const errEl = $('custom-error');

    if (!/^[A-Z]{4}$/.test(start) || !/^[A-Z]{4}$/.test(goal)) {
      errEl.textContent = 'Both words must be 4 letters.';
      errEl.className = 'status-bar error';
      return;
    }
    if (start === goal) {
      errEl.textContent = 'Start and Goal words must be different.';
      errEl.className = 'status-bar error';
      return;
    }
    if (!DICTIONARY.has(start)) {
      errEl.textContent = `${start} is not in dictionary.`;
      errEl.className = 'status-bar error';
      return;
    }
    if (!DICTIONARY.has(goal)) {
      errEl.textContent = `${goal} is not in dictionary.`;
      errEl.className = 'status-bar error';
      return;
    }
    const path = findShortestPath(start, goal, DICTIONARY);
    if (!path) {
      errEl.textContent = `No valid 1-letter ladder connects ${start} to ${goal}.`;
      errEl.className = 'status-bar error';
      return;
    }

    loadPuzzle({ id: `custom-${start}-${goal}`, start, goal, par: path.length - 1, title: 'Custom Pair' }, -1);
    $('puzzles-modal').close();
  });

  $('btn-coop').addEventListener('click', openCoopModal);
  $('btn-add-player').addEventListener('click', () => {
    if (state.players.length >= 4) return;
    const idx = state.players.length;
    state.players.push({ name: `Player ${idx + 1}`, color: PLAYER_COLORS[idx % PLAYER_COLORS.length] });
    renderCoopPlayerInputs();
  });
  $('btn-solo-mode').addEventListener('click', () => {
    state.mode = 'solo';
    $('coop-modal').close();
    renderAll();
  });
  $('btn-start-coop').addEventListener('click', () => {
    state.mode = 'coop';
    state.turnIndex = 0;
    $('coop-modal').close();
    loadPuzzle(state.puzzle, state.puzzleIndex);
  });

  $('btn-share').addEventListener('click', async () => {
    const text = $('win-emoji').textContent;
    try {
      await navigator.clipboard.writeText(text);
      $('btn-share').textContent = '✓ Copied!';
      setTimeout(() => { $('btn-share').textContent = '📋 Copy Share Grid'; }, 1800);
    } catch {
      $('btn-share').textContent = 'Copy from box above';
    }
  });

  $('btn-next-puzzle').addEventListener('click', () => {
    $('win-modal').close();
    const nextIdx = (state.puzzleIndex + 1) % CURATED_PUZZLES.length;
    loadPuzzle(CURATED_PUZZLES[nextIdx], nextIdx);
  });

  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = $(btn.getAttribute('data-close'));
      if (target) target.close();
    });
  });

  // Physical keyboard support (disabled when a modal dialog is open)
  window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]')) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      handleUndo();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      handleBackspace();
    } else if (/^[a-zA-Z]$/.test(e.key)) {
      e.preventDefault();
      handleLetterInput(e.key.toUpperCase());
    }
  });
}

initTheme();
bindEvents();
loadPuzzle(CURATED_PUZZLES[0], 0);
