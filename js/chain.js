// Упражнение 4. «Цепочка слов»: тренер называет слова по одному, вы повторяете по порядку.
// Каждый верный ответ — плюс одно слово. Чем выше уровень, тем короче паузы и тем больше похожих по звучанию слов.
import { VoiceGame, MAX_ERRORS, sleep, pick, shuffle } from './game.js';
import { WORDS, SIMILAR } from './words.js';
import { wordSim, looksLikeMishear } from './match.js';
import { sound } from './voice.js';
import { store } from './store.js';

export const CHAIN_TARGETS = [6, 10, 15, 20, 25];
const START = [3, 5, 8, 12, 16];
const PAUSE = [1100, 900, 700, 550, 400];
const SIMILAR_COUNT = [0, 0, 0, 2, 3];

// n разных слов, не похожих друг на друга; на высоких уровнях — несколько созвучных
export function pickWords(n, similar = 0, avoid = []) {
  const out = [];
  if (similar) out.push(...shuffle(pick(SIMILAR)).slice(0, similar));
  for (const w of shuffle(WORDS)) {
    if (out.length >= n) break;
    if (avoid.includes(w) || out.some(o => wordSim(o, w))) continue;
    out.push(w);
  }
  return shuffle(out);
}

export class WordChain extends VoiceGame {
  get exId() { return 'chain'; }
  get title() { return 'Цепочка слов'; }
  get target() { return CHAIN_TARGETS[this.level]; }
  get counterLabel() { return 'Слов'; }
  get typedPlaceholder() { return 'Напишите слова по порядку'; }
  answerSeconds() { const s = store.settings.answerSec; return s ? Math.max(s, Math.ceil(this.items.length * 2.2)) : 0; }
  extraDetails() { return { kind: 'span' }; }

  newSet(n) {
    this.items = pickWords(n, Math.min(SIMILAR_COUNT[this.level], n - 1), this.items);
    this.setCount(this.items.length);
    this.showDots(this.items.length);
  }
  async present(again = false) {
    await this.say(again ? 'Слушайте ещё раз.' : `Запомните ${this.items.length} слов.`);
    for (const w of this.items) {
      if (!this.alive) return;
      await this.sayItem(w);
      await sleep(PAUSE[this.level]);
    }
    if (this.alive) this.caption('Повторите слова по порядку.');
  }

  async start() {
    this.render();
    sound.unlock();
    await this.say(`Цепочка слов. Я называю слова по одному, вы повторяете их в том же порядке. Цель: ${this.target} слов.`);
    this.newSet(START[this.level]);
    await this.present();
    this.loop();
  }

  async loop() {
    let freeRetry = true;
    while (this.alive) {
      const answer = await this.waitAnswer();
      if (!this.alive) return;
      this.setState('thinking');
      this.attempts++;
      const n = this.items.length;

      if (answer.timeout && !answer.text) {
        this.timeouts++; this.refTotal += n;
        this.showDots(n, this.items.map(() => 'miss'));
        await this.say('Время вышло.');
        if (await this.registerError()) return this.end(false);
      } else {
        const res = this.bestAlign(this.items, answer);
        const bad = res.refStat.filter(r => r.status !== 'ok');
        if (bad.length && freeRetry && !answer.typed && looksLikeMishear(res)) {
          freeRetry = false; this.attempts--;
          this.showDiff(res);
          await this.say('Кажется, я не расслышал одно слово. Повторите, пожалуйста, ещё раз.');
          continue;
        }
        this.refTotal += n; this.matchedTotal += res.matched;
        if (!bad.length && !res.extras.length) {
          sound.ok();
          this.bestLen = Math.max(this.bestLen, n);
          this.showDots(n, this.items.map(() => 'ok'));
          if (n >= this.target) return this.end(true);
          await this.say(pick(['Верно.', 'Точно.', 'Отлично.', 'Всё правильно.']) + ' Добавляю слово.');
          freeRetry = true;
          this.newSet(n + 1);
          await this.present();
          continue;
        }
        this.showDiff(res);
        await this.explain(res);
        if (await this.registerError()) return this.end(false);
      }
      // после ошибки — новые слова той же длины
      freeRetry = true;
      await sleep(700);
      await this.say('Новые слова.');
      this.newSet(n);
      await this.present();
    }
  }
  end(won) {
    return this.finish(won, `Готово! Вы удержали ${this.bestLen} слов.`, `Тренировка окончена. Рекорд: ${this.bestLen} слов.`);
  }
}
