// Упражнение 9. «Ассоциации с задержкой».
// 1) Тренер называет слово — вы называете свою первую ассоциацию.
// 2) Пауза-отвлечение: несколько примеров на счёт.
// 3) Проверка: по слову вспомнить свою ассоциацию, а по ассоциации — исходное слово (вперемешку).
import { VoiceGame, sleep, pick, rnd, shuffle } from './game.js';
import { pickWords } from './chain.js';
import { numberTokens } from './numbers.js';
import { tokens, norm, isFunc } from './match.js';
import { tokMatch } from './qa.js';
import { sound } from './voice.js';
import { store } from './store.js';

export const ASSOC_COUNTS = [6, 8, 10, 12, 15];
const DISTRACT = [2, 3, 3, 4, 5];
export const ASSOC_MODES = { both: 'Вперемешку', direct: 'Слово → ассоциация', reverse: 'Ассоциация → слово' };

const content = text => tokens(text || '').map(norm).filter(w => w && !isFunc(w) && !/^(ну|это|эээ|ммм|наверное|мне|кажется|я|думаю|готово|отправить)$/.test(w));
const sameWord = (a, b) => content(a).some(x => content(b).some(y => tokMatch(x, y)));

export class Associations extends VoiceGame {
  get exId() { return 'assoc'; }
  get title() { return 'Ассоциации с задержкой'; }
  get modeName() { return ASSOC_MODES[this.mode] || ''; }
  get target() { return this.pairs?.length || ASSOC_COUNTS[this.level]; }
  get counterLabel() { return this.phase === 'recall' ? 'Вопрос' : 'Слово'; }
  get showLives() { return false; }
  get typedPlaceholder() { return 'Ваш ответ'; }
  extraDetails() { return { kind: 'qa', missed: this.missed, pairs: this.pairs }; }
  score() { return this.target ? Math.round(100 * this.points / this.target) : 0; }
  async replay() { await this.say(this.repeatText || ''); }

  async start() {
    this.mode = this.mode || 'both';
    this.render();
    sound.unlock();
    this.points = 0; this.missed = []; this.pairs = [];
    const words = pickWords(ASSOC_COUNTS[this.level]);
    await this.say('Ассоциации. Я называю слово, вы — первое, что приходит в голову. Одно-два слова. Запоминайте свои ассоциации: потом я спрошу.');

    // 1) собираем ассоциации
    this.phase = 'collect';
    for (let i = 0; i < words.length && this.alive; i++) {
      this.setCount(i + 1);
      this.showDots(words.length, words.map((_, k) => (k < i ? 'ok' : k === i ? 'new' : '')));
      this.repeatText = words[i];
      await this.sayItem(words[i]);
      let assoc = '';
      for (let tries = 0; tries < 2 && !assoc && this.alive; tries++) {
        const a = await this.waitAnswer();
        if (!this.alive) return;
        this.setState('thinking');
        assoc = content(a.text).slice(0, 3).join(' ');
        if (!assoc) await this.say(a.timeout ? 'Время вышло. Скажите любое слово.' : 'Не расслышал. Скажите одно слово.');
      }
      if (!assoc) assoc = '—';
      this.pairs.push({ word: words[i], assoc });
      this.caption(`<span class="muted">${words[i]} → </span>${assoc}`);
      await sleep(500);
    }
    if (!this.alive) return;

    // 2) отвлечение: примеры на счёт
    this.phase = 'distract';
    await this.say('Отлично. Теперь немного посчитаем, чтобы отвлечься.');
    for (let i = 0; i < DISTRACT[this.level] && this.alive; i++) {
      const a = 5 + rnd(30), b = 2 + rnd(9), plus = Math.random() < .5;
      const r = plus ? a + b : a - b;
      this.repeatText = `${a} ${plus ? 'плюс' : 'минус'} ${b}`;
      await this.say(`Сколько будет ${this.repeatText}?`);
      const ans = await this.waitAnswer();
      if (!this.alive) return;
      this.setState('thinking');
      const ok = numberTokens(ans.text || '').includes(String(r));
      if (ok) sound.ok();
      await this.say(ok ? 'Верно.' : `${r}.`);
    }
    if (!this.alive) return;

    // 3) проверка: прямая и обратная
    this.phase = 'recall';
    const order = shuffle(this.pairs.filter(p => p.assoc !== '—'));
    const qs = order.map((p, i) => ({ ...p, dir: this.mode === 'both' ? (i % 2 ? 'reverse' : 'direct') : this.mode }));
    this.pairs = qs;
    this.render(); // счётчик «Вопрос: … / n»
    await this.say('А теперь вспоминаем.');
    const marks = [];
    for (let i = 0; i < qs.length && this.alive; i++) {
      const q = qs[i];
      this.setCount(i + 1);
      this.showDots(qs.length, qs.map((_, k) => (k < i ? marks[k] : k === i ? 'new' : '')));
      const ask = q.dir === 'direct' ? `Какая была ваша ассоциация к слову «${q.word}»?` : `К какому слову вы сказали «${q.assoc}»?`;
      this.repeatText = ask;
      await this.say(ask);
      const a = await this.waitAnswer();
      if (!this.alive) return;
      this.attempts++;
      const want = q.dir === 'direct' ? q.assoc : q.word;
      const ok = !a.timeout || a.text ? sameWord(a.text, want) : false;
      if (a.timeout && !a.text) this.timeouts++;
      marks[i] = ok ? 'ok' : 'miss';
      this.refTotal++; if (ok) { this.points++; this.matchedTotal++; }
      if (ok) { sound.ok(); await this.say(pick(['Верно.', 'Точно.', 'Да.'])); }
      else {
        this.errors++; sound.bad();
        this.missed.push({ q: q.dir === 'direct' ? `${q.word} → ?` : `? → ${q.assoc}`, a: `${q.word} → ${q.assoc}` });
        await this.say(q.dir === 'direct' ? `Вы говорили: ${q.assoc}.` : `Это было слово «${q.word}».`);
      }
      await sleep(250);
    }
    if (!this.alive) return;
    this.bestLen = this.points;
    this.showDots(qs.length, marks);
    await this.finish(this.score() >= 75, `Готово! Вспомнили ${this.points} из ${qs.length}.`, `Вспомнили ${this.points} из ${qs.length}.`);
  }
}

// Повторная проверка ассоциаций через день / через неделю (из ежедневной программы)
export class AssocRetest extends VoiceGame {
  get exId() { return 'assoc-retest'; }
  get title() { return this.kind === 'week' ? 'Ассоциации через неделю' : 'Ассоциации через день'; }
  get target() { return this.qs?.length || 0; }
  get counterLabel() { return 'Вопрос'; }
  get showLives() { return false; }
  get typedPlaceholder() { return 'Ваша ассоциация'; }
  extraDetails() { return { kind: 'qa', missed: this.missed, delay: this.kind }; }
  score() { return this.target ? Math.round(100 * this.points / this.target) : 0; }
  async replay() { await this.say(this.repeatText || ''); }

  async start() {
    const src = store.sessions.find(s => s.id === this.retest?.sessionId);
    this.kind = this.retest?.kind || 'day';
    this.qs = shuffle((src?.details?.pairs || []).filter(p => p.assoc && p.assoc !== '—')).slice(0, 8);
    this.points = 0; this.missed = [];
    this.render();
    sound.unlock();
    if (!this.qs.length) { await this.say('Сохранённых ассоциаций нет.'); this.cleanup(); this.onExit?.(); return; }
    await this.say(`Проверка памяти ${this.kind === 'week' ? 'через неделю' : 'через день'}. Я назову слово, а вы вспомните ассоциацию, которую тогда придумали.`);
    const marks = [];
    for (let i = 0; i < this.qs.length && this.alive; i++) {
      const q = this.qs[i];
      this.setCount(i + 1);
      this.showDots(this.qs.length, this.qs.map((_, k) => (k < i ? marks[k] : k === i ? 'new' : '')));
      this.repeatText = `«${q.word}»`;
      await this.say(`Ваша ассоциация к слову «${q.word}»?`);
      const a = await this.waitAnswer();
      if (!this.alive) return;
      this.setState('thinking');
      this.attempts++;
      const ok = sameWord(a.text, q.assoc);
      marks[i] = ok ? 'ok' : 'miss';
      this.refTotal++; if (ok) { this.points++; this.matchedTotal++; sound.ok(); await this.say('Верно.'); }
      else { this.errors++; sound.bad(); this.missed.push({ q: `${q.word} → ?`, a: `${q.word} → ${q.assoc}` }); await this.say(`Тогда вы сказали: ${q.assoc}.`); }
      await sleep(250);
    }
    if (!this.alive) return;
    store.updateSession(src.id, { retests: { ...(src.retests || {}), [this.kind]: this.score() } });
    this.bestLen = this.points;
    this.showDots(this.qs.length, marks);
    await this.finish(this.score() >= 75, `Вспомнили ${this.points} из ${this.qs.length}. Хорошая долгая память.`, `Вспомнили ${this.points} из ${this.qs.length}.`);
  }
}
