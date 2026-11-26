// Упражнение 5. «Обратный диктант»: тренер называет числа или слова, вы повторяете их задом наперёд.
// Режимы: числа, слова, смешанно. От 3 до 15 элементов.
import { VoiceGame, sleep, pick, rnd, shuffle } from './game.js';
import { pickWords } from './chain.js';
import { numberTokens } from './numbers.js';
import { looksLikeMishear } from './match.js';
import { sound } from './voice.js';
import { store } from './store.js';

export const REVERSE_TARGETS = [5, 7, 9, 12, 15];
const START = [3, 4, 5, 7, 9];
const PAUSE = [1000, 850, 700, 600, 500];
const RANGE = [[1, 20], [1, 50], [1, 99], [10, 99], [10, 999]];
export const REVERSE_MODES = { numbers: 'Числа', words: 'Слова', mixed: 'Смешанно' };

function pickNumbers(n, [lo, hi]) {
  const set = new Set();
  while (set.size < n) set.add(String(lo + rnd(hi - lo + 1)));
  return [...set];
}

export class ReverseDictation extends VoiceGame {
  get exId() { return 'reverse'; }
  get title() { return 'Обратный диктант'; }
  get modeName() { return REVERSE_MODES[this.mode] || ''; }
  get target() { return REVERSE_TARGETS[this.level]; }
  get counterLabel() { return 'Элементов'; }
  get typedPlaceholder() { return 'Напишите в обратном порядке'; }
  answerSeconds() { const s = store.settings.answerSec; return s ? Math.max(s, Math.ceil(this.items.length * 2.5)) : 0; }
  extraDetails() { return { kind: 'span' }; }

  newSet(n) {
    const range = RANGE[this.level];
    if (this.mode === 'numbers') this.items = pickNumbers(n, range);
    else if (this.mode === 'words') this.items = pickWords(n, 0, this.items);
    else {
      const k = Math.ceil(n / 2);
      this.items = shuffle([...pickNumbers(k, range), ...pickWords(n - k, 0, this.items)]);
    }
    this.setCount(this.items.length);
    this.showDots(this.items.length);
  }
  async present(again = false) {
    await this.say(again ? 'Слушайте ещё раз.' : 'Запомните и назовите в обратном порядке.');
    for (const x of this.items) {
      if (!this.alive) return;
      await this.sayItem(x);
      await sleep(PAUSE[this.level]);
    }
    if (this.alive) this.caption('Теперь задом наперёд: с последнего к первому.');
  }

  async start() {
    this.render();
    sound.unlock();
    const what = this.mode === 'numbers' ? 'числа' : this.mode === 'words' ? 'слова' : 'числа и слова';
    await this.say(`Обратный диктант. Я называю ${what}, вы повторяете их в обратном порядке, начиная с последнего. Цель: ${this.target}.`);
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
      const ref = [...this.items].reverse();

      if (answer.timeout && !answer.text) {
        this.timeouts++; this.refTotal += n;
        this.showDots(n, ref.map(() => 'miss'));
        await this.say('Время вышло.');
        if (await this.registerError()) return this.end(false);
      } else {
        const res = this.bestAlign(ref, answer, numberTokens);
        const bad = res.refStat.filter(r => r.status !== 'ok');
        // назвали в прямом порядке — подскажем, ошибкой не считаем один раз
        const straight = this.bestAlign(this.items, answer, numberTokens);
        if (bad.length && n > 1 && straight.refStat.every(r => r.status === 'ok') && freeRetry) {
          freeRetry = false; this.attempts--;
          await this.say('Вы назвали в прямом порядке. Нужно задом наперёд, с последнего. Попробуйте ещё раз.');
          continue;
        }
        if (bad.length && freeRetry && !answer.typed && looksLikeMishear(res)) {
          freeRetry = false; this.attempts--;
          this.showDiff(res);
          await this.say('Кажется, я не расслышал. Повторите, пожалуйста, ещё раз.');
          continue;
        }
        this.refTotal += n; this.matchedTotal += res.matched;
        if (!bad.length && !res.extras.length) {
          sound.ok();
          this.bestLen = Math.max(this.bestLen, n);
          this.showDots(n, ref.map(() => 'ok'));
          if (n >= this.target) return this.end(true);
          await this.say(pick(['Верно.', 'Точно.', 'Отлично.']) + ' Ещё на один больше.');
          freeRetry = true;
          this.newSet(n + 1);
          await this.present();
          continue;
        }
        this.showDiff(res);
        await this.explain(res);
        if (await this.registerError()) return this.end(false);
      }
      freeRetry = true;
      await sleep(700);
      await this.say('Новый ряд.');
      this.newSet(n);
      await this.present();
    }
  }
  end(won) {
    return this.finish(won, `Готово! Вы развернули ${this.bestLen} элементов.`, `Тренировка окончена. Рекорд: ${this.bestLen}.`);
  }
}
