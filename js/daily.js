// Ежедневная программа: 5 / 15 / 30 минут. Сама подбирает упражнения на пять видов памяти,
// начиная со слабых и давно не тренированных, и уровень каждого — по прошлым результатам.
import { store } from './store.js';

export const SKILLS = {
  hearing: { name: 'Слуховая память', ex: ['story', 'phone'] },
  working: { name: 'Рабочая память', ex: ['reverse', 'instr'] },
  sequence: { name: 'Последовательности', ex: ['snowball', 'chain'] },
  attention: { name: 'Внимание', ex: ['diff', 'count'] },
  recall: { name: 'Воспроизведение', ex: ['assoc'] },
};
export const SKILL_OF = Object.fromEntries(Object.entries(SKILLS).flatMap(([k, s]) => s.ex.map(e => [e, k])));
SKILL_OF['assoc-retest'] = 'recall';

// примерная длительность, минут
export const MINUTES = { snowball: 5, chain: 3, reverse: 3, story: 3, phone: 3, count: 3, diff: 3, instr: 4, assoc: 5, 'assoc-retest': 2 };
// режим по умолчанию (там, где он есть)
const MODES = { snowball: () => 'coach', reverse: () => ['numbers', 'words', 'mixed'][new Date().getDate() % 3], assoc: () => 'both' };

export const PLANS = {
  express: { name: 'Экспресс', minutes: 5, sub: '1–2 упражнения' },
  standard: { name: 'Стандарт', minutes: 15, sub: '4–5 упражнений' },
  intense: { name: 'Интенсив', minutes: 30, sub: '8 упражнений' },
};

const DAY = 864e5;
const lastPlayed = ex => Math.max(0, ...store.sessions.filter(s => s.ex === ex).map(s => +new Date(s.date)));
// рекомендуемый уровень: следующий после пройденного
export const recommendedLevel = ex => Math.min(4, store.exLevel(ex) + 1);

// средняя оценка по виду памяти (последние 6 занятий); null — ещё не тренировали
export function skillScore(key) {
  const list = store.sessions.filter(s => SKILL_OF[s.ex] === key && !s.unfinished).slice(-6);
  if (!list.length) return null;
  return Math.round(list.reduce((a, s) => a + s.score, 0) / list.length);
}

// Ассоциации, которые пора проверить: через день (1–6 дней) и через неделю (7+ дней)
export function dueRetest() {
  const now = Date.now();
  for (const s of [...store.sessions].reverse()) {
    if (s.ex !== 'assoc' || !s.details?.pairs?.length) continue;
    const age = (now - +new Date(s.date)) / DAY;
    const done = s.retests || {};
    if (age >= 7 && !done.week) return { sessionId: s.id, kind: 'week' };
    if (age >= 1 && age < 7 && !done.day) return { sessionId: s.id, kind: 'day' };
  }
  return null;
}

export function buildProgram(planKey) {
  const budget = PLANS[planKey].minutes;
  const items = [];
  let used = 0;
  const retest = dueRetest();
  if (retest) { items.push({ id: 'assoc-retest', level: 0, retest }); used += MINUTES['assoc-retest']; }
  // слабые и нетренированные виды памяти — первыми
  const order = Object.keys(SKILLS).sort((a, b) => (skillScore(a) ?? 50) - (skillScore(b) ?? 50));
  const taken = new Set();
  for (let round = 0; round < 3 && used < budget; round++) {
    for (const key of order) {
      const options = SKILLS[key].ex.filter(e => !taken.has(e)).sort((a, b) => lastPlayed(a) - lastPlayed(b));
      const ex = options[0];
      if (!ex) continue;
      const m = MINUTES[ex];
      if (used + m > budget + 1) continue;
      items.push({ id: ex, level: recommendedLevel(ex), mode: MODES[ex]?.() });
      taken.add(ex); used += m;
      if (used >= budget) break;
    }
  }
  return { plan: planKey, date: new Date().toDateString(), items, idx: 0, minutes: used };
}

// сохранённая программа на сегодня (чтобы продолжить после перерыва)
const KEY = 'senich-memory-lab.program';
export const program = {
  get() {
    try {
      const p = JSON.parse(localStorage.getItem(KEY) || 'null');
      return p && p.date === new Date().toDateString() ? p : null;
    } catch { return null; }
  },
  save(p) { localStorage.setItem(KEY, JSON.stringify(p)); },
  clear() { localStorage.removeItem(KEY); },
  active() { const p = this.get(); return p && p.idx < p.items.length ? p : null; },
};
