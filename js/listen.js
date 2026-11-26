// Упражнения «Слушай и считай» (8) и «Лишняя деталь» (6) — на движке вопросов из qa.js.
import { QAGame } from './qa.js';
import { sleep, shuffle } from './game.js';
import { COUNT_STORIES, DIFF_STORIES } from './listen-data.js';
import { tokens, norm } from './match.js';

const say = n => ({ 1: 'один раз', 2: 'два раза', 3: 'три раза', 4: 'четыре раза' }[n] || `${n} раз`);

// Сколько раз слово (в любой своей форме) встречается в тексте
export function countForms(text, forms) {
  const set = new Set(forms.split(' ').map(norm));
  return tokens(text).filter(w => set.has(norm(w))).length;
}

export class CountWords extends QAGame {
  get exId() { return 'count'; }
  get title() { return 'Слушай и считай'; }
  get pool() { return COUNT_STORIES; }
  prepareTask(t) {
    const full = t.text.join(' ');
    const qs = t.targets.map(tg => {
      const n = countForms(full, tg.forms);
      return { q: `Сколько раз прозвучало слово «${tg.word}»?`, a: String(n), say: say(n) };
    });
    qs.push({ q: 'Теперь коротко перескажите историю.', type: 'list', items: t.retell, sec: 60, sayPrefix: 'В истории главное:', say: t.retell.map(r => r.split('|')[0]).join(', ') });
    return { ...t, qs };
  }
  async intro() {
    const words = this.task.targets.map(t => `«${t.word}»`).join(' и ');
    const many = this.task.targets.length > 1;
    await this.say(`Слушай и считай. Я расскажу историю. Считайте, сколько раз прозвучит ${many ? 'каждое из слов' : 'слово'} ${words}, в любой форме. И запоминайте, что происходит.`);
    if (this.task.traps) await this.say(`Осторожно: похожие слова, например ${this.task.traps}, не считаются.`);
    this.caption(`Считаем: ${words}`);
    await sleep(700);
  }
  async tell() {
    for (const line of this.task.text) {
      if (!this.alive) return;
      await this.sayItem(line, 'line');
      await sleep(300);
    }
  }
  get questionsIntro() { return 'Вопросы.'; }
}

export class OddDetail extends QAGame {
  get exId() { return 'diff'; }
  get title() { return 'Лишняя деталь'; }
  get pool() { return DIFF_STORIES; }
  // уровень = сколько деталей меняется: 1…5
  chooseTask() {
    const key = 'sml-last-diff', last = sessionStorage.getItem(key);
    const list = DIFF_STORIES.filter(s => s.id !== last);
    const t = list[Math.floor(Math.random() * list.length)];
    sessionStorage.setItem(key, t.id);
    const k = Math.min(this.level + 1, t.changes.length);
    const changes = shuffle(t.changes).slice(0, k);
    let text2 = t.text.join('\n');
    for (const c of changes) text2 = text2.replace(c.from, c.to);
    this.task = {
      ...t, changes, text2: text2.split('\n'),
      qs: [{
        q: k > 1 ? `Что изменилось? Изменений: ${k}. Назовите все, что заметили.` : 'Что изменилось во втором рассказе?',
        type: 'list', items: changes.map(c => c.a), sec: 30 + k * 10, sayPrefix: k > 1 ? 'Изменения такие:' : 'Изменение такое:', say: changes.map(c => c.say).join('; '),
      }],
    };
  }
  async intro() {
    const k = this.task.changes.length;
    await this.say(`Лишняя деталь. Я расскажу историю два раза. Во второй раз ${k === 1 ? 'изменится одна деталь' : k < 5 ? `изменятся ${k} детали` : `изменятся ${k} деталей`}. Найдите, что изменилось.`);
  }
  async tell() {
    for (const line of this.task.text) { if (!this.alive) return; await this.sayItem(line, 'line'); await sleep(300); }
    if (!this.alive) return;
    await sleep(500);
    await this.say('А теперь ещё раз. Слушайте внимательно.');
    for (const line of this.task.text2) { if (!this.alive) return; await this.sayItem(line, 'line'); await sleep(300); }
  }
  get questionsIntro() { return 'Вопрос.'; }
}
