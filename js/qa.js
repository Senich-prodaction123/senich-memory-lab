// Упражнения «История с деталями» (2) и «Телефонный разговор» (7):
// тренер рассказывает (или «звонит»), потом задаёт вопросы по одному и проверяет ответы по смыслу.
import { VoiceGame, sleep, pick } from './game.js';
import { STORIES } from './stories.js';
import { CALLS } from './calls.js';
import { numberTokens, digitsOf } from './numbers.js';
import { norm, wordSim, isFunc } from './match.js';
import { voice, sound } from './voice.js';
import { store } from './store.js';

const prefixLen = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; };

// Совпадает ли слово ответа со словом из правильного варианта
export function tokMatch(v, t, exact = false) {
  if (/^\d+$/.test(v) || /^\d+$/.test(t)) return v === t;
  if (v === t) return true;
  const m = Math.min(v.length, t.length);
  if (exact) return m >= 4 && prefixLen(v, t) >= m - 1 && Math.abs(v.length - t.length) <= 3;
  if (wordSim(v, t)) return true;
  return m >= 4 && prefixLen(v, t) >= Math.max(3, m - 2);
}
const answerTokens = text => numberTokens(text).map(norm).filter(Boolean);
// «не помню» — только если ответ из этих слов и состоит (а не «Арман забыл тетрадь»)
const SKIP = /^\s*(я\s+)?(не помню|не знаю|забыл[аи]?|пропусти(ть)?|дальше|не запомнил[аи]?|без понятия)[\s.!,]*$/i;

// Оценка одного ответа: 1 — верно, 0 — нет, дробь — частично (для перечислений)
export function checkAnswer(q, text) {
  if (!text || SKIP.test(text)) return 0;
  if (q.type === 'digits') {
    const d = digitsOf(text), want = q.a;
    if (d === want) return 1;
    if (want.length >= 10 && d.length >= 10 && d.slice(-10) === want.slice(-10)) return 1;
    return 0;
  }
  const toks = answerTokens(text);
  if (q.type === 'list') {
    const found = q.items.filter(it => it.split('|').some(v => toks.some(t => tokMatch(norm(v), t)))).length;
    return found / q.items.length;
  }
  return q.a.split('|').some(variant => {
    const need = numberTokens(variant).map(norm).filter(w => w && !isFunc(w));
    return need.every(v => toks.some(t => tokMatch(v, t, q.exact)));
  }) ? 1 : 0;
}

export class QAGame extends VoiceGame {
  get showLives() { return false; }
  get counterLabel() { return 'Вопрос'; }
  get target() { return this.task?.qs.length || 0; }
  get typedPlaceholder() { return 'Напишите ответ'; }
  get pool() { return []; }
  // на длинные ответы (пересказ, перечисление) — больше времени
  answerSeconds() { const s = store.settings.answerSec; return s ? Math.max(s, this.currentQ?.sec || 0) : 0; }
  prepareTask(t) { return t; }
  extraDetails() {
    return { kind: 'qa', taskId: this.task.id, missed: this.missed };
  }
  score() { return this.target ? Math.round(100 * this.points / this.target) : 0; }

  chooseTask() {
    const key = 'sml-last-' + this.exId;
    const last = sessionStorage.getItem(key);
    const list = this.pool.filter(s => s.level === this.level);
    const options = list.length > 1 ? list.filter(s => s.id !== last) : list;
    this.task = this.prepareTask(pick(options));
    sessionStorage.setItem(key, this.task.id);
  }

  async tell() {}

  async start() {
    this.chooseTask();
    this.points = 0; this.missed = [];
    this.render();
    sound.unlock();
    this.setCount(0);
    await this.intro();
    await this.tell();
    if (!this.alive) return;
    await sleep(600);
    await this.say(this.questionsIntro);
    this.loop();
  }

  get questionsIntro() { return 'Теперь вопросы. Если не помните — скажите «не помню».'; }
  async replay() { await this.say(this.currentQ.q); }

  async loop() {
    const qs = this.task.qs;
    for (let i = 0; i < qs.length && this.alive; i++) {
      const q = this.currentQ = qs[i];
      this.setCount(i + 1);
      this.showDots(qs.length, qs.map((_, k) => (k < i ? this.marks[k] : k === i ? 'new' : '')));
      await this.say(q.q);
      if (!this.alive) return;
      const answer = await this.waitAnswer();
      if (!this.alive) return;
      this.attempts++;
      const got = answer.timeout && !answer.text ? 0 : checkAnswer(q, answer.text);
      if (answer.timeout && !answer.text) this.timeouts++;
      this.points += got;
      this.refTotal += 1; this.matchedTotal += got;
      if (got === 1) {
        this.marks[i] = 'ok';
        sound.ok();
        await this.say(pick(['Верно.', 'Точно.', 'Правильно.']));
      } else {
        this.marks[i] = got > 0 ? 'moved' : 'miss';
        this.errors++;
        this.missed.push({ q: q.q, a: q.say, part: got });
        sound.bad();
        const pre = answer.timeout && !answer.text ? 'Время вышло. ' : got > 0 ? 'Частично. ' : '';
        const lead = q.sayPrefix || (q.type === 'list' ? 'Нужно было назвать:' : 'Правильный ответ:');
        await this.say(`${pre}${lead} ${q.say}.`);
      }
      await sleep(250);
    }
    if (!this.alive) return;
    this.bestLen = Math.round(this.points);
    this.showDots(qs.length, this.marks);
    const s = this.score();
    const won = s >= 75;
    await this.finish(won,
      `Готово! Верных ответов: ${this.bestLen} из ${qs.length}.`,
      `Верных ответов: ${this.bestLen} из ${qs.length}. Попробуйте ещё раз.`);
  }
  get marks() { return (this._marks ||= []); }
}

export class StoryDetails extends QAGame {
  get exId() { return 'story'; }
  get title() { return 'История с деталями'; }
  get pool() { return STORIES; }
  async intro() { await this.say('История с деталями. Слушайте внимательно: имена, числа, цвета, время. Потом будут вопросы.'); }
  async tell() {
    for (const line of this.task.text) {
      if (!this.alive) return;
      await this.sayItem(line, 'line');
      await sleep(350);
    }
  }
}

export class PhoneCall extends QAGame {
  get exId() { return 'phone'; }
  get title() { return 'Телефонный разговор'; }
  get pool() { return CALLS; }
  async intro() { await this.say('Телефонный разговор. Сейчас вам позвонят. Запоминайте всё важное.'); }
  async tell() {
    this.setState('speaking');
    this.caption('<span class="ringing">Входящий звонок…</span>');
    for (let i = 0; i < 2 && this.alive; i++) { sound.ring(); await sleep(1600); }
    for (const line of this.task.text) {
      if (!this.alive) return;
      this.setState('speaking');
      this.caption(`<span class="spoken line">${line}</span>`);
      await voice.speak(line, { pitch: 1.12, caller: true });
      this.el.caption.querySelector('.spoken')?.classList.add('gone');
      await sleep(250);
    }
    sound.hangup();
    await sleep(500);
  }
}
