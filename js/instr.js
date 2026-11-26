// Упражнение 10. «Выполни инструкцию»: тренер даёт цепочку заданий, вы выполняете их по порядку одним ответом.
// Задания собираются случайно каждый раз. Проверяется каждый шаг и порядок.
import { VoiceGame, sleep, pick, rnd, shuffle } from './game.js';
import { numberTokens } from './numbers.js';
import { norm } from './match.js';
import { tokMatch } from './qa.js';
import { sound } from './voice.js';
import { store } from './store.js';

const TASKS_PER_GAME = 5;
const STEPS = [2, 3, 4, 5, 6];

export const CATS = {
  cities: { forms: ['город', 'города', 'городов'], words: 'алматы астана павлодар караганда шымкент актобе костанай семей экибастуз петропавловск атырау актау тараз кокшетау уральск талдыкорган кызылорда туркестан москва париж лондон рим берлин стамбул дубай токио пекин сеул минск киев ташкент бишкек баку тбилиси прага мадрид вена омск новосибирск казань' },
  fruits: { forms: ['фрукт', 'фрукта', 'фруктов'], words: 'яблоко груша банан апельсин мандарин лимон персик абрикос слива виноград ананас манго киви арбуз дыня гранат хурма вишня черешня клубника малина' },
  vegetables: { forms: ['овощ', 'овоща', 'овощей'], words: 'морковь картошка капуста огурец помидор лук чеснок свёкла перец кабачок баклажан тыква редис горох фасоль' },
  animals: { forms: ['животное', 'животных', 'животных'], words: 'собака кошка лошадь корова медведь заяц волк лиса слон жираф верблюд тигр лев ёж белка овца коза олень лось обезьяна зебра кролик мышь кот бегемот крокодил' },
  colors: { forms: ['цвет', 'цвета', 'цветов'], words: 'красный синий зелёный жёлтый белый чёрный серый оранжевый фиолетовый розовый голубой коричневый бордовый' },
};
const NUM = { 2: 'два', 3: 'три' };
const DAYS = ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'];
const LINK = ['', 'Затем', 'После этого', 'Потом', 'Дальше', 'В конце'];

const isNum = t => /^\d+$/.test(t);

// ---------- шаги ----------
function stepCat(n, used) {
  const key = pick(Object.keys(CATS).filter(k => !used.has(k)));
  used.add(key);
  const c = CATS[key];
  const words = c.words.split(' ').map(norm);
  const label = key === 'animals' ? (n === 1 ? 'животное' : 'животных') : c.forms[n === 1 ? 0 : 1];
  return {
    kind: 'cat', text: `назови ${n === 1 ? 'одно' : NUM[n]} ${label}`, short: `${NUM[n] || 'одно'} ${label}`,
    find(toks, p) {
      const seen = new Set(); let end = -1;
      for (let i = p; i < toks.length && seen.size < n; i++) {
        const w = words.find(x => tokMatch(x, toks[i]));
        if (w && !seen.has(w)) { seen.add(w); end = i + 1; }
      }
      return seen.size >= n ? end : -1;
    },
  };
}
function stepMath(level) {
  const kinds = level >= 2 ? ['sub', 'add', 'mul', 'div'] : ['sub', 'add'];
  const k = pick(kinds);
  let a, b, r, text;
  if (k === 'sub') { a = 20 + rnd(level >= 2 ? 80 : 40); b = 2 + rnd(9); r = a - b; text = `вычти ${b} из ${a}`; }
  if (k === 'add') { a = 10 + rnd(level >= 2 ? 60 : 30); b = 2 + rnd(9); r = a + b; text = `прибавь ${b} к ${a}`; }
  if (k === 'mul') { a = 3 + rnd(7); b = 2 + rnd(8); r = a * b; text = `умножь ${a} на ${b}`; }
  if (k === 'div') { b = 2 + rnd(8); r = 2 + rnd(9); a = b * r; text = `раздели ${a} на ${b}`; }
  return { kind: 'math', text, short: text, answer: String(r), result: r,
    find(toks, p) { for (let i = p; i < toks.length; i++) if (toks[i] === String(r)) return i + 1; return -1; } };
}
function stepRepeatFirst() {
  return { kind: 'repeat', text: 'повтори первое число, которое ты назвал', short: 'повторить первое число',
    find(toks, p, ctx) {
      if (ctx.first == null) return -1;
      for (let i = Math.max(p, ctx.firstAt + 1); i < toks.length; i++) if (toks[i] === ctx.first) return i + 1;
      return -1;
    } };
}
function stepCount(level) {
  const a = 1 + rnd(level >= 2 ? 30 : 9), len = 3 + rnd(2), b = a + len;
  return { kind: 'count', text: `посчитай от ${a} до ${b}`, short: `счёт от ${a} до ${b}`, answer: Array.from({ length: len + 1 }, (_, i) => a + i).join(' '),
    find(toks, p) {
      let want = a, end = -1;
      for (let i = p; i < toks.length && want <= b; i++) if (toks[i] === String(want)) { want++; end = i + 1; }
      return want > b ? end : -1;
    } };
}
function stepDay() {
  const off = pick([0, 1, -1]);
  const d = new Date(); d.setDate(d.getDate() + off);
  const day = DAYS[d.getDay()];
  const text = off === 0 ? 'назови сегодняшний день недели' : off === 1 ? 'назови день недели, который будет завтра' : 'назови день недели, который был вчера';
  return { kind: 'day', text, short: text.replace('назови ', ''), answer: day,
    find(toks, p) { for (let i = p; i < toks.length; i++) if (tokMatch(norm(day), toks[i])) return i + 1; return -1; } };
}
function stepCondition() {
  const weekend = [0, 6].includes(new Date().getDay());
  const yes = pick(['ура', 'отдыхаем', 'отлично']), no = pick(['работаем', 'вперёд', 'хорошо']);
  const word = weekend ? yes : no;
  return { kind: 'cond', text: `если сегодня выходной, скажи «${yes}», а если нет — скажи «${no}»`, short: `условие: «${yes}» или «${no}»`, answer: word,
    find(toks, p) { for (let i = p; i < toks.length; i++) if (tokMatch(norm(word), toks[i])) return i + 1; return -1; } };
}

export function makeInstruction(level) {
  const n = STEPS[level];
  const used = new Set();
  const steps = [];
  const pool = ['cat', 'math', 'cat', 'math', 'count'];
  if (level >= 1) pool.push('day');
  if (level >= 3) pool.push('cond', 'cond');
  // «повтори первое число» — только если раньше будет число
  for (let i = 0; i < n; i++) {
    const hasNumber = steps.some(s => s.kind === 'math' || s.kind === 'count');
    let kind = pick(pool);
    if (level >= 1 && i === n - 1 && hasNumber && Math.random() < .6) kind = 'repeat';
    if (kind === 'cat' && used.size >= 4) kind = 'math';
    if (i > 0 && steps[i - 1].kind === kind && kind !== 'cat') kind = kind === 'math' ? 'cat' : 'math';
    const s = kind === 'cat' ? stepCat(level >= 2 && Math.random() < .5 ? 3 : 2, used)
      : kind === 'math' ? stepMath(level) : kind === 'count' ? stepCount(level)
      : kind === 'day' ? stepDay() : kind === 'cond' ? stepCondition() : stepRepeatFirst();
    steps.push(s);
  }
  const text = steps.map((s, i) => {
    const t = s.text;
    const link = i === 0 ? '' : i === steps.length - 1 && steps.length > 2 ? 'В конце' : LINK[Math.min(i, LINK.length - 2)];
    return (link ? `${link} ${t}` : t[0].toUpperCase() + t.slice(1)) + '.';
  });
  return { steps, text };
}

// Проверка ответа: шаги ищутся по порядку
export function checkInstruction(steps, answerText) {
  const toks = numberTokens(answerText).map(norm).filter(Boolean);
  const firstAt = toks.findIndex(isNum);
  const ctx = { first: firstAt >= 0 ? toks[firstAt] : null, firstAt };
  let p = 0;
  return steps.map(s => {
    const end = s.find(toks, p, ctx);
    if (end > 0) { p = end; return true; }
    return false;
  });
}

export class Instructions extends VoiceGame {
  get exId() { return 'instr'; }
  get title() { return 'Выполни инструкцию'; }
  get target() { return TASKS_PER_GAME; }
  get counterLabel() { return 'Задание'; }
  get showLives() { return false; }
  get typedPlaceholder() { return 'Выполните все шаги по порядку'; }
  answerSeconds() { const s = store.settings.answerSec; return s ? Math.max(s, STEPS[this.level] * 12) : 0; }
  extraDetails() { return { kind: 'steps', stepsTotal: this.stepsTotal, stepsDone: this.stepsDone, missed: this.missed }; }
  score() { return this.stepsTotal ? Math.round(100 * this.stepsDone / this.stepsTotal) : 0; }

  async present(again = false) {
    if (again) await this.say('Слушайте ещё раз.');
    for (const line of this.task.text) {
      if (!this.alive) return;
      await this.sayItem(line, 'line');
      await sleep(350);
    }
    if (this.alive) this.caption('Выполните всё по порядку, одним ответом.');
  }

  async start() {
    this.render();
    sound.unlock();
    this.stepsTotal = 0; this.stepsDone = 0; this.missed = [];
    await this.say(`Выполни инструкцию. Я дам цепочку заданий из ${STEPS[this.level]} шагов. Выслушайте всё до конца и выполните по порядку одним ответом. Всего ${TASKS_PER_GAME} заданий.`);
    for (let i = 0; i < TASKS_PER_GAME && this.alive; i++) {
      this.task = makeInstruction(this.level);
      this.setCount(i + 1);
      this.showDots(this.task.steps.length);
      await this.present();
      if (!this.alive) return;
      const answer = await this.waitAnswer();
      if (!this.alive) return;
      this.setState('thinking');
      this.attempts++;
      const ok = answer.timeout && !answer.text ? this.task.steps.map(() => false) : checkInstruction(this.task.steps, answer.text);
      if (answer.timeout && !answer.text) this.timeouts++;
      const done = ok.filter(Boolean).length, n = ok.length;
      this.stepsTotal += n; this.stepsDone += done;
      this.refTotal += n; this.matchedTotal += done;
      this.showDots(n, ok.map(x => (x ? 'ok' : 'miss')));
      if (done === n) { sound.ok(); await this.say(pick(['Всё выполнено.', 'Верно, все шаги.', 'Отлично, всё по порядку.'])); }
      else {
        this.errors++;
        sound.bad();
        const fails = this.task.steps.filter((_, k) => !ok[k]);
        fails.forEach(s => this.missed.push({ q: s.short, a: s.answer || '' }));
        const parts = fails.slice(0, 3).map(s => (s.answer ? `${s.short}, правильно: ${s.answer}` : s.short));
        await this.say(`Выполнено ${done} из ${n}. Не получилось: ${parts.join('; ')}.`, `Выполнено ${done} из ${n}.`);
      }
      await sleep(600);
    }
    if (!this.alive) return;
    this.bestLen = this.stepsDone;
    await this.finish(this.score() >= 75, `Готово! Выполнено шагов: ${this.stepsDone} из ${this.stepsTotal}.`, `Выполнено шагов: ${this.stepsDone} из ${this.stepsTotal}.`);
  }
  // результат: «рекорд/цель» = шаги
  result(won, extra) { const r = super.result(won, extra); r.details.bestLen = this.stepsDone; r.details.target = this.stepsTotal; return r; }
}
