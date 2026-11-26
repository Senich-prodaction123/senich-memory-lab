// Общий блок голосового упражнения: шар тренера, микрофон, таймер ответа, кнопка «Отправить»,
// повтор задания, ответ текстом, учёт ошибок и сохранение результата.
// Конкретное упражнение наследует VoiceGame и описывает только свои задания и проверку.
import { voice, Wave, sound, isIOS, micErrorText } from './voice.js';
import { tokens, align, isFunc } from './match.js';
import { store, LEVELS } from './store.js';

export const MAX_ERRORS = 3;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const rnd = n => Math.floor(Math.random() * n);
export const pick = a => a[rnd(a.length)];
export const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const ICON = {
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
  repeat: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/></svg>',
  mic: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
  keys: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>',
};

export class VoiceGame {
  // opts: {level, mode, onExit, onFinish}
  constructor(root, opts) {
    Object.assign(this, { root, level: opts.level || 0, mode: opts.mode, retest: opts.retest, onExit: opts.onExit, onFinish: opts.onFinish });
    this.errors = 0; this.attempts = 0; this.relistens = 0; this.timeouts = 0; this.answerTimes = [];
    this.matchedTotal = 0; this.refTotal = 0; this.bestLen = 0;
    this.forgotten = new Map(); this.swapped = new Map();
    this.alive = true; this.t0 = Date.now();
    this.items = []; // текущее задание (элементы, которые нужно воспроизвести)
  }

  // ---------- то, что задаёт упражнение ----------
  get exId() { return 'game'; }
  get title() { return 'Упражнение'; }
  get modeName() { return ''; }
  get target() { return 10; }
  get counterLabel() { return 'Элементов'; }
  get typedPlaceholder() { return 'Напишите ответ'; }
  get showLives() { return true; }
  async present() {}           // произнести задание
  async replay() { return this.present(true); } // «Повтор»
  async start() {}
  extraDetails() { return {}; }

  // ---------- интерфейс ----------
  render() {
    this.root.innerHTML = `
    <div class="screen">
      <div class="topbar">
        <button class="back" data-a="exit" aria-label="Выйти">${ICON.back}</button>
        <div class="title">${this.title}</div><div class="spacer"></div>
      </div>
      <div class="play">
        <div class="hud">
          <span class="chip acc">${LEVELS[this.level]}</span>
          ${this.modeName ? `<span class="chip">${this.modeName}</span>` : ''}
          <span class="chip">${this.counterLabel}: <b data-r="count">0</b> / ${this.target}</span>
          <span class="chip" ${this.showLives ? '' : 'hidden'}>Ошибки <span class="lives" data-r="lives">${'<i></i>'.repeat(MAX_ERRORS)}</span></span>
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
            <button class="round" data-a="repeat" title="Послушать задание ещё раз">${ICON.repeat}</button>
            <button class="mic" data-r="mic" title="Микрофон">${ICON.mic}<span class="rec"></span></button>
            <button class="round" data-a="type" title="Ответить текстом">${ICON.keys}</button>
          </div>
          <div class="ctl-labels" style="margin-top:8px"><span>Повтор</span><span data-r="miclabel">Микрофон</span><span>Текстом</span></div>
          <button class="btn primary send" data-r="send" hidden>Отправить ответ</button>
        </div>
        <form class="typed" data-r="typed"><input data-r="typedInput" placeholder="${this.typedPlaceholder}" autocomplete="off"><button class="btn primary small">Ответить</button></form>
        ${voice.canListen ? '' : '<div class="warnbox">Этот браузер не умеет распознавать речь. Откройте приложение в Safari или Chrome. Пока можно отвечать текстом.</div>'}
      </div>
    </div>`;
    const $ = k => this.root.querySelector(`[data-r="${k}"]`);
    this.el = {};
    for (const k of ['count', 'lives', 'stage', 'state', 'caption', 'interim', 'phrase', 'legend', 'mic', 'miclabel', 'typed', 'typedInput', 'send', 'timer', 'tfg', 'secs']) this.el[k] = $(k);
    this.wave = new Wave($('wave'));
    this.root.querySelector('[data-a="exit"]').onclick = () => this.exit();
    this.root.querySelector('[data-a="repeat"]').onclick = () => this.requestRepeat();
    this.root.querySelector('[data-a="type"]').onclick = () => { this.el.typed.classList.toggle('show'); this.el.typedInput.focus(); };
    this.el.mic.onclick = () => this.micTap();
    this.el.send.onclick = () => { if (this.listening) voice.stopListening(); };
    this.el.typed.onsubmit = e => {
      e.preventDefault();
      const v = this.el.typedInput.value.trim();
      if (v && this._answer) { this.el.typedInput.value = ''; this.giveAnswer({ text: v, segments: [[v]], typed: true }); }
    };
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
  setCount(n) { this.el.count.textContent = n; }
  updateLives() { [...this.el.lives.children].forEach((i, k) => i.classList.toggle('lost', k < this.errors)); }
  // Задание на экране не показывается словами — только точки
  showDots(n, classes) {
    this.el.legend.hidden = !classes;
    this.el.phrase.innerHTML = Array.from({ length: n }, (_, i) => `<span class="w dot ${classes ? classes[i] : ''}"></span>`).join('');
  }
  showDiff(res) {
    this.showDots(res.refStat.length, res.refStat.map(r => r.status));
    this.el.phrase.innerHTML += res.extras.map(() => '<span class="w dot extra"></span>').join('');
  }

  // ---------- речь ----------
  async say(text, html) {
    if (!this.alive) return;
    this.setState('speaking');
    this.caption(html ?? text);
    await voice.speak(text);
  }
  // Элемент задания крупно на экране, пока звучит, потом растворяется
  async sayItem(text, cls = 'item') {
    if (!this.alive) return;
    this.setState('speaking');
    this.caption(`<span class="spoken ${cls}">${text}</span>`);
    await voice.speak(text);
    const sp = this.el.caption.querySelector('.spoken');
    sp?.classList.add('gone');
  }

  // ---------- таймер ответа ----------
  answerSeconds() { return store.settings.answerSec; }
  startTimer() {
    this.stopTimer();
    const total = this.answerSeconds();
    this.turnStart = Date.now();
    this.timedOut = false;
    if (!total) return;
    this.el.timer.hidden = false;
    let lastTick = null;
    const tick = () => {
      const left = Math.max(0, total - (Date.now() - this.turnStart) / 1000);
      const sec = Math.ceil(left);
      this.el.secs.textContent = sec;
      this.el.tfg.style.strokeDashoffset = 100 - (left / total) * 100;
      this.el.stage.classList.toggle('hurry', left <= 5);
      if (left <= 5 && sec > 0 && sec !== lastTick) { lastTick = sec; sound.tick(); }
      if (left <= 0) this.timeUp();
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
    if (this.listening) { voice.stopListening(); return; }
    voice.stopSpeaking();
    this.giveAnswer({ text: '', segments: [], timeout: true });
  }

  // ---------- ответ ----------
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
    this.el.interim.textContent = '';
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
    if (r.aborted === 'repeat' || r.aborted === 'typed') return;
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
    if (r.empty) { this.setState('waiting'); this.caption('Я вас не услышал. Нажмите на микрофон и ответьте ещё раз.'); return; }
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
    await this.replay();
    this._repeating = false;
    if (this._answer && this.alive) {
      if (store.settings.autoMic && voice.canListen && !isIOS) this.startListening(); else this.setState('waiting');
    }
  }

  // Сравнение по порядку с эталоном. prep — как превратить услышанный текст в список (по умолчанию — слова)
  bestAlign(ref, answer, prep = t => tokens(t)) {
    let best = null;
    for (const c of voice.candidates(answer.segments)) {
      const res = align(ref, prep(c));
      res.heard = c;
      const score = res.matched * 10 - res.extras.length - res.refStat.filter(r => r.status !== 'ok').length * 10;
      if (!best || score > best._s) { best = res; best._s = score; }
    }
    best.refStat.forEach(r => { if (r.status !== 'ok' && isFunc(r.word)) { r.status = 'ok'; r.soft = true; } });
    best.extras = best.extras.filter(e => !isFunc(e.word));
    best.matched = best.refStat.filter(r => r.status === 'ok').length;
    return best;
  }
  // Голосом — что не так; на экране — только количество
  async explain(res, { allowExtras = false } = {}) {
    const miss = res.refStat.filter(m => m.status === 'miss').map(m => m.word);
    const moved = res.refStat.filter(m => m.status === 'moved').map(m => m.word);
    miss.forEach(w => this.forgotten.set(w, 1)); moved.forEach(w => this.swapped.set(w, 1));
    const voiceParts = [], screen = [];
    if (miss.length) { voiceParts.push(`${miss.length > 1 ? 'Пропущено' : 'Пропущено'}: ${miss.slice(0, 5).join(', ')}.`); screen.push(`Пропущено: ${miss.length}.`); }
    if (moved.length) { voiceParts.push(`Не на своём месте: ${moved.slice(0, 5).join(', ')}.`); screen.push(`Не на своём месте: ${moved.length}.`); }
    if (!allowExtras && res.extras.length) { voiceParts.push(`Лишнее: ${res.extras.slice(0, 3).map(e => e.word).join(', ')}.`); screen.push(`Лишнего: ${res.extras.length}.`); }
    await this.say(`Почти. ${voiceParts.join(' ')}`, `Почти. ${screen.join(' ')}`);
  }
  async registerError() {
    this.errors++; this.updateLives(); sound.bad();
    return this.errors >= MAX_ERRORS;
  }

  score(won) {
    const progress = Math.min(1, this.bestLen / this.target);
    const acc = this.refTotal ? this.matchedTotal / this.refTotal : 0;
    let s = Math.round(progress * 60 + acc * 40 - this.errors * 4);
    if (won && this.errors === 0) s = 100;
    return Math.max(0, Math.min(100, s));
  }
  result(won, extra = {}) {
    return {
      ex: this.exId, level: this.level, mode: this.mode, score: this.score(won), passed: won,
      durationSec: Math.round((Date.now() - this.t0) / 1000),
      errors: this.errors, attempts: this.attempts, relistens: this.relistens, timeouts: this.timeouts,
      avgAnswerSec: this.answerTimes.length ? Math.round(this.answerTimes.reduce((a, b) => a + b, 0) / this.answerTimes.length) : null,
      details: {
        target: this.target, bestLen: this.bestLen,
        accuracy: this.refTotal ? Math.round(this.matchedTotal / this.refTotal * 100) : 0,
        forgotten: [...this.forgotten.keys()], swapped: [...this.swapped.keys()], ...this.extraDetails(),
      },
      ...extra,
    };
  }
  async finish(won, winText, loseText) {
    if (!this.alive) return;
    const r = this.result(won);
    store.addSession(r);
    if (won) { sound.win(); await this.say(winText || 'Готово! Отличная работа.'); }
    else await this.say(loseText || 'Тренировка окончена.');
    this.cleanup();
    this.onFinish?.(r);
  }
  cleanup() {
    this.alive = false;
    this.stopTimer();
    voice.stopSpeaking();
    if (this.listening) voice.abortListening('exit');
    this.wave?.stop();
    this._answer = null;
  }
  exit() {
    if (this.attempts > 0 && this.alive) store.addSession(this.result(false, { unfinished: true }));
    this.cleanup();
    this.onExit?.();
  }
}
