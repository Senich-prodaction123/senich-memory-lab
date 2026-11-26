// Хранение прогресса и настроек на устройстве
const KEY = 'senich-memory-lab.v1';

const defaults = {
  settings: { rate: 1.0, voice: '', silenceMs: 1800, autoMic: true, answerSec: 30, engine: 'ilyas' },
  sessions: [], // {id, ex, date, score, level, mode, durationSec, errors, attempts, details}
};

let state = load();

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!raw) return structuredClone(defaults);
    return { ...structuredClone(defaults), ...raw, settings: { ...defaults.settings, ...(raw.settings || {}) } };
  } catch { return structuredClone(defaults); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

// дата по местному времени (Павлодар), а не по Гринвичу
export const localDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const LEVELS = ['Новичок', 'Любитель', 'Продвинутый', 'Эксперт', 'Мастер'];

export const store = {
  get settings() { return state.settings; },
  setSetting(k, v) { state.settings[k] = v; save(); },
  get sessions() { return state.sessions; },
  addSession(s) { state.sessions.push({ id: Date.now(), date: new Date().toISOString(), ...s }); save(); },
  updateSession(id, patch) { const s = state.sessions.find(x => x.id === id); if (s) { Object.assign(s, patch); save(); } },

  // Лучший пройденный уровень упражнения: уровень засчитан при оценке 75+
  exLevel(ex) {
    let best = -1;
    for (const s of state.sessions) if (s.ex === ex && s.score >= 75 && s.passed) best = Math.max(best, s.level);
    return best; // -1 = ещё ничего не пройдено
  },
  // Общий уровень — среднее по всем упражнениям, где уже были занятия
  overallLevel() {
    const exs = [...new Set(state.sessions.map(s => s.ex).filter(ex => !ex.endsWith('-retest')))];
    if (!exs.length) return 0;
    const avg = exs.reduce((a, ex) => a + (this.exLevel(ex) + 1), 0) / exs.length;
    return Math.min(4, Math.floor(avg));
  },
  days() {
    return [...new Set(state.sessions.map(s => localDay(new Date(s.date))))].sort();
  },
  streak() {
    const days = new Set(this.days());
    let n = 0; const d = new Date();
    const key = localDay;
    if (!days.has(key(d))) d.setDate(d.getDate() - 1); // серия не рвётся, если сегодня ещё не занимались
    while (days.has(key(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  },
};
