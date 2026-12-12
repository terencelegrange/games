/**
 * GOTO — LocalStorage Persistence & Games Vault Score Recording
 */
const STORAGE_PREFIX = 'retro_arcade_';
const GAME_ID = 'goto';
const HISCORE_KEY = `${STORAGE_PREFIX}${GAME_ID}_hiscore`;
const SOLVED_KEY = `${STORAGE_PREFIX}${GAME_ID}_solved`;
const THEME_KEY = `${STORAGE_PREFIX}${GAME_ID}_theme`;

export const storage = {
  getHighScore() {
    try {
      const val = localStorage.getItem(HISCORE_KEY);
      return val ? parseInt(val, 10) || 0 : 0;
    } catch {
      return 0;
    }
  },

  saveHighScore(score) {
    try {
      const current = this.getHighScore();
      if (score > current) {
        localStorage.setItem(HISCORE_KEY, String(Math.floor(score)));
        return true;
      }
    } catch {}
    return false;
  },

  getSolvedPuzzles() {
    try {
      const raw = localStorage.getItem(SOLVED_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  },

  markSolved(puzzleId, steps, par) {
    try {
      const solved = this.getSolvedPuzzles();
      const prev = solved[puzzleId];
      if (!prev || steps < prev.steps) {
        solved[puzzleId] = { steps, par };
        localStorage.setItem(SOLVED_KEY, JSON.stringify(solved));
      }
    } catch {}
  },

  getTheme() {
    try {
      return localStorage.getItem(THEME_KEY) || 'light';
    } catch {
      return 'light';
    }
  },

  setTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  },

  formatRecordPayload({ score, level = 1, result = 'LADDER CLEAR' }) {
    return {
      gameId: GAME_ID,
      level: Math.max(1, Math.min(255, Math.floor(level))),
      score: Math.max(0, Math.floor(score)),
      status: 'complete',
      result: String(result).slice(0, 32)
    };
  },

  async recordToVault({ score, level = 1, result = 'LADDER CLEAR' }) {
    this.saveHighScore(score);
    const payload = this.formatRecordPayload({ score, level, result });
    try {
      await fetch('/api/games/record', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch {
      // Offline or guest mode — ignore silently
    }
    return payload;
  }
};
