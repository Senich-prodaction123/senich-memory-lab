// Упражнение 1. «Снежный ком»
import { voice, Wave, sound, isIOS, micErrorText } from './voice.js';
import { tokens, align, looksLikeMishear, norm, isFunc } from './match.js';
import { store, LEVELS } from './store.js';
import { CHAINS, lenAt, tokensOfStep, sameMeaning } from './chains.js';

export const SNOW_TARGETS = [10, 20, 30, 40, 50];
const START_LEN = [4, 6, 10, 16, 22];
const MAX_ERRORS = 3;

const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];

const ICON = {
  repeat: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/></svg>',
  mic: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  keys: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
};

export class Snowball {
  constructor(root, { level = 0, mode = 'coach', onExit, onFinish }) {
    this.root = root; this.level = level; this.mode = mode;
    this.target = SNOW_TARGETS[level];
    this.onExit = onExit; this.onFinish = onFinish;
    this.items = []; this.newIdx = new Set(); // items: {t, pos, comma, user}
    this.errors = 0; this.attempts = 0; this.relistens = 0; this.timeouts = 0; this.answerTimes = [];
    this.matchedTotal = 0; this.refTotal = 0; this.bestLen = 0;
    this.forgotten = new Map(); this.swapped = new Map();
    this.alive = true; this.t0 = Date.now();
    this.render();
  }

  // ---------- интерфейс ----------
  render() {
    const modeName = this.mode === 'coach' ? 'Тренер добавляет' : 'По очереди';
    this.root.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back" data-a="exit" aria-label="Выйти"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg></button>
        <div class="title">Снежный ком</div>
        <div class="spacer"></div>
      </div>
      <div class="play">
        <div class="hud">
          <span class="chip acc">${LEVELS[this.level]}</span>
          <span class="chip">${modeName}</span>
          <span class="chip">Слов: <b data-r="count">0</b> / ${this.target}</span>
          <span class="chip">Ошибки <span class="lives" data-r="lives">${'<i></i>'.repeat(MAX_ERRORS)}</span></span>
        </div>
        <div class="stage" data-r="stage">
          <div class="ring"></div><div class="ring"></div><div class="ring"></div>
          <div class="orb"></div>
          <canvas data-r="wave"></canvas>
          <svg class="timer" viewBox="0 0 100 100" data-r="timer" hidden><circle class="t-bg" cx="50" cy="50" r="47"/><circle class="t-fg" cx="50" cy="50" r="47" pathLength="100" data-r="tfg"/></svg>
          <div class="state" data-r="state">Готов</div>
          <div class="secs" data-r="secs"></div>
        </div>
        <div class="caption" data-r="caption"></div>
        <div class="interim" data-r="interim"></div>
        <div class="phrase" data-r="phrase"></div>
        <div class="legend" data-r="legend" hidden>
          <span class="l-ok">верно</span><span class="l-miss">пропущено</span><span class="l-moved">не на своём месте</span><span class="l-extra">лишнее</span>
        </div>
        <div class="dock">
          <div class="controls">
            <button class="round" data-a="repeat" title="Послушать фразу ещё раз">${ICON.repeat}</button>
            <button class="mic" data-a="mic" data-r="mic" title="Микрофон">${ICON.mic}<span class="rec"></span></button>
            <button class="round" data-a="type" title="Ответить текстом">${ICON.keys}</button>
          </div>
          <div class="ctl-labels" style="margin-top:8px"><span>Повтор</span><span data-r="miclabel">Микрофон</span><span>Текстом</span></div>
          <button class="btn primary send" data-a="send" data-r="send" hidden>Отправить ответ</button>
        </div>
        <form class="typed" data-r="typed"><input data-r="typedInput" placeholder="Напишите фразу целиком" autocomplete="off"><button class="btn primary small">Ответить</button></form>
        ${voice.canListen ? '' : '<div class="warnbox">Этот браузер не умеет распознавать речь. Откройте приложение в Safari или Chrome. Пока можно отвечать текстом.</div>'}
      </div>
    </div>`;
    const $ = k => this.root.querySelector(`[data-r="${k}"]`);
    this.el = { count: $('count'), lives: $('lives'), stage: $('stage'), state: $('state'), caption: $('caption'), interim: $('interim'), phrase: $('phrase'), legend: $('legend'), mic: $('mic'), miclabel: $('miclabel'), typed: $('typed'), typedInput: $('typedInput'), send: $('send'), timer: $('timer'), tfg: $('tfg'), secs: $('secs') };
    this.wave = new Wave($('wave'));
    this.root.querySelector('[data-a="exit"]').onclick = () => this.exit();
    this.root.querySelector('[data-a="repeat"]').onclick = () => this.requestRepeat();
    this.root.querySelector('[data-a="type"]').onclick = () => { this.el.typed.classList.toggle('show'); this.el.typedInput.focus(); };
    this.el.mic.onclick = () => this.micTap();
    this.el.send.onclick = () => { if (this.listening) voice.stopListening(); };
    this.el.typed.onsubmit = e => { e.preventDefault(); const v = this.el.typedInput.value.trim(); if (v && this._answer) { this.el.typedInput.value = ''; this.giveAnswer({ text: v, segments: [[v]], typed: true }); } };
    if (!voice.canListen) this.el.typed.classList.add('show');
  }

  setState(s) {
    const map = { speaking: 'Тренер говорит', listening: 'Слушаю', thinking: 'Проверяю', waiting: 'Ваша очередь', idle: 'Готов' };
    this.el.stage.className = 'stage ' + s;
    this.el.state.textContent = map[s] || s;
    const on = s === 'listening';
    this.el.mic.classList.toggle('on', on);
    this.el.miclabel.textContent = on ? 'Отправить' : s === 'speaking' ? 'Пропустить' : 'Микрофон';
    this.el.send.hidden = !on;
  }
  caption(html) { this.el.caption.innerHTML = html; }
  updateHud() {
    this.el.count.textContent = this.count;
    [...this.el.lives.children].forEach((i, k) => i.classList.toggle('lost', k < this.errors));
  }
  // Фраза никогда не показывается текстом: только точки по числу слов (тренажёр слуха)
  showDots(classes) {
    this.el.legend.hidden = !classes;
    this.el.phrase.innerHTML = this.words.map((_, i) => `<span class="w dot ${classes ? classes[i] : ''}"></span>`).join('');
  }
  // Разбор ответа — цветные точки без слов: какое по счёту слово верно, пропущено, не на месте
  showDiff(res) {
    this.showDots(res.refStat.map(r => r.status));
    this.el.phrase.innerHTML += res.extras.map(() => '<span class="w dot extra"></span>').join('');
  }
  showPhrase() { this.showDots(this.words.map(() => 'ok')); this.el.legend.hidden = true; }

  // ---------- речь ----------
  async say(text, html) {
    if (!this.alive) return;
    this.setState('speaking');
    this.caption(html ?? text);
    await voice.speak(text);
  }
  phraseText() { return this.wordsShown().join(' '); }
  async sayPhrase(prefix) {
    const secret = `<span class="secret">${'•'.repeat(Math.min(this.words.length, 18))}</span>`;
    // Фраза видна только пока тренер её произносит, потом исчезает
    const shown = `${prefix} <span class="spoken">${this.phraseText()}</span>`;
    await this.say(`${prefix} ${this.phraseText()}.`, shown);
    const sp = this.el.caption.querySelector('.spoken');
    if (sp) { sp.classList.add('gone'); await new Promise(r => setTimeout(r, 450)); }
    if (this.alive) this.caption(`${prefix} ${secret}`);
  }

  // ---------- ответ пользователя ----------
  // ---------- таймер ответа ----------
  startTimer() {
    this.stopTimer();
    const total = store.settings.answerSec;
    this.turnStart = Date.now();
    if (!total) return;
    this.timedOut = false;
    this.el.timer.hidden = false;
    let lastTick = null;
    const tick = () => {
      const left = Math.max(0, total - (Date.now() - this.turnStart) / 1000);
      const sec = Math.ceil(left);
      this.el.secs.textContent = sec;
      this.el.tfg.style.strokeDashoffset = 100 - (left / total) * 100;
      this.el.stage.classList.toggle('hurry', left <= 5);
      if (left <= 5 && sec > 0 && sec !== lastTick) { lastTick = sec; sound.tick(); }
      if (left <= 0) return this.timeUp();
    };
    tick();
    this._timerInt = setInterval(tick, 100);
  }
  stopTimer() {
    clearInterval(this._timerInt);
    if (this.el?.timer) { this.el.timer.hidden = true; this.el.secs.textContent = ''; this.el.stage.classList.remove('hurry'); }
  }
  timeUp() {
    this.stopTimer();
    this.timedOut = true;
    if (!this._answer) return;
    if (this.listening) { voice.stopListening(); return; } // что успели сказать — проверяем
    voice.stopSpeaking();
    this.giveAnswer({ text: '', segments: [], timeout: true });
  }

  waitAnswer() {
    return new Promise(res => {
      this._answer = res;
      this.startTimer();
      // на iPhone распознавание можно включить только нажатием пальца
      if (store.settings.autoMic && voice.canListen && !isIOS) this.startListening();
      else { this.setState('waiting'); if (voice.canListen) this.el.interim.textContent = 'Нажмите на микрофон внизу и говорите.'; }
    });
  }
  giveAnswer(a) {
    const r = this._answer; this._answer = null;
    this.stopTimer();
    if (r) this.answerTimes.push((Date.now() - this.turnStart) / 1000);
    if (this.listening) voice.abortListening('typed');
    this.wave.stop(); this.listening = false;
    r?.(a);
  }
  async startListening() {
    if (this.listening || !this._answer) return;
    this.listening = true;
    sound.listen();
    this.setState('listening');
    this.el.interim.textContent = 'Говорите, можно с паузами. Закончили — скажите «Готово» или нажмите «Отправить».';
    this.wave.start();
    const r = await voice.listen({ onInterim: () => { this.el.interim.textContent = 'Слышу вас… Закончили — «Готово» или «Отправить».'; this.wave.bump(); } });
    this.wave.stop();
    this.listening = false;
    if (!this.alive) return;
    if (r.aborted === 'repeat' || r.aborted === 'typed') return; // ответ придёт другим путём
    if (r.error && r.empty) {
      this.setState('waiting');
      this.caption(micErrorText(r.error));
      this.el.typed.classList.add('show');
      return;
    }
    if (r.error === 'not-allowed' || r.error === 'service-not-allowed') {
      this.setState('waiting');
      this.caption('Нет доступа к микрофону. Разрешите микрофон в настройках браузера или отвечайте текстом.');
      this.el.typed.classList.add('show');
      return;
    }
    if (r.empty && this.timedOut) { this.giveAnswer({ text: '', segments: [], timeout: true }); return; }
    if (r.empty) {
      this.setState('waiting');
      this.caption('Я вас не услышал. Нажмите на микрофон и скажите фразу целиком.');
      return;
    }
    this.giveAnswer(r);
  }
  micTap() {
    sound.unlock();
    if (this.el.stage.classList.contains('speaking')) { voice.stopSpeaking(); return; }
    if (this.listening) { voice.stopListening(); return; }
    if (this._answer) this.startListening();
  }
  async requestRepeat() {
    if (!this._answer || this._repeating) return;
    this._repeating = true;
    if (this.listening) voice.abortListening('repeat');
    this.wave.stop(); this.listening = false;
    this.relistens++;
    await this.sayPhrase('Слушайте ещё раз:');
    this._repeating = false;
    if (this._answer && this.alive) {
      if (store.settings.autoMic && voice.canListen && !isIOS) this.startListening(); else this.setState('waiting');
    }
  }

  // лучший вариант прочтения из всех, что предложил распознаватель
  evaluate(answer) {
    const ref = this.words;
    let best = null;
    for (const c of voice.candidates(answer.segments)) {
      const res = align(ref, tokens(c));
      res.heard = c;
      const score = res.matched * 10 - res.extras.length - res.refStat.filter(r => r.status !== 'ok').length * 10;
      if (!best || score > best._s) { best = res; best._s = score; }
    }
    // предлоги и союзы: пропуск или лишний — не ошибка (их часто «глотает» распознавание)
    best.refStat.forEach(r => { if (r.status !== 'ok' && isFunc(r.word)) { r.status = 'ok'; r.soft = true; } });
    best.extras = best.extras.filter(e => !isFunc(e.word));
    best.total = best.refStat.filter(r => !isFunc(r.word)).length;
    best.matched = best.refStat.filter(r => r.status === 'ok' && !isFunc(r.word)).length;
    return best;
  }

  // ---------- ход игры ----------
  get words() { return this.items.filter(x => !x.comma).map(x => x.t); }
  // сколько настоящих слов (предлоги и союзы не считаются)
  get count() { return this.words.filter(w => !isFunc(w)).length; }
  // слово с запятой после него (если следующая позиция — запятая)
  wordsShown() {
    const out = [];
    this.items.forEach((x, i) => { if (x.comma) { if (out.length) out[out.length - 1] += ','; } else out.push(x.t); });
    if (out[0]) out[0] = out[0][0].toUpperCase() + out[0].slice(1);
    return out;
  }
  markNew(tokensAdded) {
    const ws = this.items.filter(x => !x.comma);
    this.newIdx = new Set(tokensAdded.filter(t => !t.comma).map(t => ws.indexOf(t)));
  }
  // Тренер добавляет следующее слово истории.
  // Пропускает шаг, если: такое слово уже есть во фразе; на этом месте уже стоит слово игрока;
  // шаг зависит от пропущенного слова (например «очень» к пропущенному «сильный»).
  chainAdd() {
    const have = new Set(this.words.map(norm));
    for (let k = this.chainStep + 1; k <= this.chain.steps; k++) {
      if (this.used.has(k) || this.skipped.has(k)) continue;
      const toks = tokensOfStep(this.chain, k);
      const word = toks.find(t => !t.comma && !isFunc(t.t)) || toks.find(t => !t.comma);
      const at = this.insertAt(word);
      const leftItem = this.items[(at < 0 ? this.items.length : at) - 1];
      const rightItem = at < 0 ? null : this.items[at];
      const dependsOnSkipped = this.neighbors(word, k).some(n => this.skipped.has(n.step));
      const userWords = this.items.filter(x => x.user && !x.comma).map(x => norm(x.t));
      const clashes = userWords.some(u => sameMeaning(u, norm(word.t)));
      if (have.has(norm(word.t)) || leftItem?.user || rightItem?.user || dependsOnSkipped || clashes) { this.skipped.add(k); continue; }
      for (const tok of toks) {
        const t = { ...tok }, i = this.insertAt(t);
        if (i < 0) this.items.push(t); else this.items.splice(i, 0, t);
      }
      this.used.add(k);
      while (this.used.has(this.chainStep + 1) || this.skipped.has(this.chainStep + 1)) this.chainStep++;
      this.markNew(this.items.filter(x => x.step === k && x.pos === word.pos));
      return word.t;
    }
    return null;
  }
  // место вставки: перед ближайшим словом истории справа (по итоговой фразе), иначе в конец
  insertAt(tok) {
    let at = -1, best = Infinity;
    this.items.forEach((x, i) => { if (!x.user && x.pos > tok.pos && x.pos < best) { best = x.pos; at = i; } });
    return at;
  }
  // ближайшие соседи слова в итоговой фразе среди слов, которые к этому шагу уже должны быть
  neighbors(word, k) {
    const ws = this.chain.tokens.filter(t => !t.comma && t.step < k);
    const left = ws.filter(t => t.pos < word.pos).pop();
    const right = ws.find(t => t.pos > word.pos);
    // пункт списка (идёт со своей запятой) ни от кого не зависит;
    // уточнение зависит только от соседа, с которым его не разделяет запятая
    if (this.chain.tokens.some(t => t.comma && t.step === k)) return [];
    const commaBetween = n => this.chain.tokens.some(t => t.comma && t.pos > Math.min(n.pos, word.pos) && t.pos < Math.max(n.pos, word.pos));
    return [left, right].filter(n => n && !commaBetween(n));
  }

  async start() {
    sound.unlock();
    // история, которая дотягивает до цели уровня; начинаем с шага нужной длины
    this.chain = pick(CHAINS.filter(c => c.maxLen >= this.target));
    this.chainStep = 0;
    while (this.chainStep < this.chain.steps && lenAt(this.chain, this.chainStep) < START_LEN[this.level]) this.chainStep++;
    this.items = this.chain.tokens.filter(t => t.step <= this.chainStep).map(t => ({ ...t }));
    this.used = new Set(Array.from({ length: this.chainStep }, (_, i) => i + 1));
    this.skipped = new Set();
    this.newIdx = new Set();
    this.updateHud(); this.showDots();
    const how = this.mode === 'coach'
      ? 'Я говорю фразу, вы повторяете её целиком. Потом я добавляю одно слово, и так дальше.'
      : 'Я говорю фразу, вы повторяете её целиком и добавляете одно своё слово в любое место. Потом мой ход.';
    await this.say(`Снежный ком. ${how} Цель: ${this.target} слов. Запомните фразу.`);
    await this.sayPhrase('');
    this.loop();
  }

  async loop() {
    let freeRetry = true; // одна бесплатная переспроска на ход при сомнительном распознавании
    while (this.alive) {
      this.showDots();
      const answer = await this.waitAnswer();
      if (!this.alive) return;
      this.el.interim.textContent = '';
      this.setState('thinking');
      this.attempts++;
      if (answer.timeout && !answer.text) {
        this.errors++; this.timeouts++;
        this.refTotal += this.count;
        this.updateHud();
        this.showDots(this.words.map(() => 'miss'));
        sound.bad();
        await this.say('Время вышло.');
        if (this.errors >= MAX_ERRORS) return this.finish(false);
        await new Promise(r => setTimeout(r, 800));
        freeRetry = true;
        await this.sayPhrase('Послушайте ещё раз:');
        continue;
      }
      const res = this.evaluate(answer);
      const misses = res.refStat.filter(r => r.status !== 'ok');
      const extras = res.extras;

      // 1) похоже на сбой распознавания — переспрашиваем, ошибкой не считаем
      if (misses.length && freeRetry && !answer.typed && looksLikeMishear(res)) {
        freeRetry = false; this.attempts--;
        this.showDiff(res);
        await this.say('Кажется, я не расслышал одно слово. Повторите фразу ещё раз, пожалуйста.');
        continue;
      }

      const coach = this.mode === 'coach';
      const extraOk = coach ? extras.length === 0 : extras.length === 1;

      if (!misses.length && extraOk) {
        // верно
        this.matchedTotal += res.total; this.refTotal += res.total;
        this.bestLen = Math.max(this.bestLen, this.count);
        freeRetry = true;
        sound.ok();
        if (!coach) {
          // слова игрока встают в фразу на свои места
          const heard = tokens(res.heard);
          const old = this.items, out = [];
          let oi = 0, cur = 0;
          const added = [];
          const copyOne = () => { while (cur < old.length) { const x = old[cur++]; out.push(x); if (!x.comma) break; } };
          for (const h of heard) {
            // предлог, который распознавание «проглотило», остаётся во фразе
            while (oi < res.refStat.length && res.refStat[oi].soft && !res.refStat[oi].heard) { copyOne(); oi++; }
            if (oi < res.refStat.length && res.refStat[oi].heard === h) {
              // переносим старые элементы (с запятыми) до этого слова включительно
              while (cur < old.length) { const x = old[cur++]; out.push(x); if (!x.comma) break; }
              oi++;
            } else { const u = { t: h.toLowerCase(), pos: -1, comma: false, user: true }; out.push(u); added.push(u); }
          }
          while (cur < old.length) out.push(old[cur++]);
          this.items = out;
          this.markNew(added);
          this.bestLen = Math.max(this.bestLen, this.count);
          this.updateHud();
        }
        if (this.count >= this.target) { this.showPhrase(); return this.finish(true); }
        if (coach) {
          this.showPhrase();
          await this.say(pick(['Верно.', 'Точно.', 'Отлично.', 'Всё правильно.']));
          this.chainAdd();
          this.updateHud(); this.showDots();
          await this.sayPhrase('Добавляю слово. Теперь фраза:');
        } else {
          const yours = [...this.newIdx].sort((a, b) => a - b).map(i => this.words[i]).join(' ');
          this.showPhrase();
          await this.say(`Принято. Ваше слово: ${yours}.`);
          if (this.count >= this.target) return this.finish(true);
          if (!this.chainAdd()) return this.finish(true);
          this.updateHud(); this.showDots();
          await this.sayPhrase('Мой ход, я добавил слово:');
        }
        continue;
      }

      // в режиме «по очереди» забыли добавить слова — это не ошибка памяти
      if (!misses.length && !coach && extras.length === 0) {
        this.showDots();
        await this.say('Фраза верная, но нужно добавить одно своё слово. Попробуйте ещё раз.');
        continue;
      }

      // ошибка
      this.errors++;
      this.matchedTotal += res.matched; this.refTotal += res.total;
      misses.forEach(m => (m.status === 'moved' ? this.swapped : this.forgotten).set(m.word, 1));
      this.updateHud();
      this.showDiff(res);
      sound.bad();
      const parts = [];
      const miss = misses.filter(m => m.status === 'miss').map(m => m.word);
      const moved = misses.filter(m => m.status === 'moved').map(m => m.word);
      if (miss.length) parts.push(`${miss.length > 1 ? 'Пропущены слова' : 'Пропущено слово'}: ${miss.slice(0, 4).join(', ')}.`);
      if (moved.length) parts.push(`Не на своём месте: ${moved.slice(0, 4).join(', ')}.`);
      if (coach && extras.length) parts.push(`Лишнее: ${extras.slice(0, 3).map(e => e.word).join(', ')}.`);
      if (!coach && extras.length > 1) parts.push('Добавлять можно только одно слово.');
      const screen = [];
      if (miss.length) screen.push(`Пропущено слов: ${miss.length}.`);
      if (moved.length) screen.push(`Не на своём месте: ${moved.length}.`);
      if (coach && extras.length) screen.push(`Лишних слов: ${extras.length}.`);
      if (!coach && extras.length > 1) screen.push('Добавлять можно только одно слово.');
      await this.say(`Почти. ${parts.join(' ')}`, `Почти. ${screen.join(' ')}`);
      if (this.errors >= MAX_ERRORS) return this.finish(false);
      await new Promise(r => setTimeout(r, 1200));
      freeRetry = true;
      await this.sayPhrase('Послушайте ещё раз:');
    }
  }

  score(won) {
    const progress = Math.min(1, this.bestLen / this.target);
    const acc = this.refTotal ? this.matchedTotal / this.refTotal : 0;
    let s = Math.round(progress * 60 + acc * 40 - this.errors * 4);
    if (won && this.errors === 0) s = 100;
    return Math.max(0, Math.min(100, s));
  }

  async finish(won) {
    if (!this.alive) return;
    const score = this.score(won);
    const result = {
      ex: 'snowball', level: this.level, mode: this.mode, score, passed: won,
      durationSec: Math.round((Date.now() - this.t0) / 1000),
      errors: this.errors, attempts: this.attempts, relistens: this.relistens, timeouts: this.timeouts,
      avgAnswerSec: this.answerTimes.length ? Math.round(this.answerTimes.reduce((a, b) => a + b, 0) / this.answerTimes.length) : null,
      details: {
        target: this.target, bestLen: this.bestLen, finalPhrase: this.phraseText(),
        accuracy: this.refTotal ? Math.round(this.matchedTotal / this.refTotal * 100) : 0,
        forgotten: [...this.forgotten.keys()], swapped: [...this.swapped.keys()],
      },
    };
    store.addSession(result);
    if (won) { sound.win(); await this.say(`Готово! ${this.count} слов. Отличная работа.`); }
    else await this.say(`Тренировка окончена. Вы удержали ${this.bestLen} слов.`);
    this.cleanup();
    this.onFinish?.(result);
  }

  cleanup() {
    this.stopTimer();
    this.alive = false;
    voice.stopSpeaking();
    if (this.listening) voice.abortListening('exit');
    this.wave.stop();
    this._answer = null;
  }
  exit() {
    // незаконченную тренировку тоже сохраняем, если был хотя бы один ответ
    if (this.attempts > 0 && this.alive) {
      store.addSession({
        ex: 'snowball', level: this.level, mode: this.mode, score: this.score(false), passed: false, unfinished: true,
        durationSec: Math.round((Date.now() - this.t0) / 1000), errors: this.errors, attempts: this.attempts, relistens: this.relistens,
        details: { target: this.target, bestLen: this.bestLen, finalPhrase: this.phraseText(), accuracy: this.refTotal ? Math.round(this.matchedTotal / this.refTotal * 100) : 0, forgotten: [...this.forgotten.keys()], swapped: [...this.swapped.keys()] },
      });
    }
    this.cleanup();
    this.onExit?.();
  }
}
