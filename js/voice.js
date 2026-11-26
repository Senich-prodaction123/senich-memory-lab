// Голосовой модуль: тренер говорит (синтез речи) и слушает (распознавание русской речи).
import { store } from './store.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let voices = [];
function loadVoices() {
  voices = (speechSynthesis.getVoices() || []).filter(v => /^ru/i.test(v.lang));
}
if ('speechSynthesis' in window) {
  loadVoices();
  speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
}

// Лучший доступный русский голос: улучшенные и «Siri»-голоса звучат естественнее
function rank(v) {
  const n = v.name.toLowerCase();
  let s = 0;
  if (/premium|премиум/.test(n)) s += 50;
  if (/enhanced|улучш/.test(n)) s += 40;
  if (/google/.test(n)) s += 25;
  if (/milena|милена/.test(n)) s += 15;
  if (/yuri|юрий/.test(n)) s += 10;
  if (v.localService) s += 2;
  return s;
}

// ---------- облачный голос (ElevenLabs через serve.py) ----------
let cloudOk = null;            // false — временно недоступен, говорим встроенным
// Куда обращаться за озвучкой: на Mac — к serve.py (/tts), в интернет-версии — к функции Supabase (config.js)
const CFG = window.SML_CONFIG || {};
const TTS_URL = CFG.tts || '/tts';
const TTS_STATUS = CFG.tts || '/tts/status';
const TTS_HEADERS = CFG.anon ? { apikey: CFG.anon, Authorization: `Bearer ${CFG.anon}` } : {};
const clipMem = new Map();     // уже загруженные фразы в этой вкладке
let curSrc = null;
async function fetchClip(text, v, rate) {
  const speed = Math.max(0.7, Math.min(1.2, rate || 1));
  const key = `${v}|${speed}|${text}`;
  if (clipMem.has(key)) return clipMem.get(key);
  const p = (async () => {
    const r = await fetch(TTS_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', ...TTS_HEADERS }, body: JSON.stringify({ text, voice: v, speed }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    return ac().decodeAudioData(await r.arrayBuffer());
  })();
  clipMem.set(key, p);
  p.catch(() => clipMem.delete(key));
  if (clipMem.size > 300) clipMem.delete(clipMem.keys().next().value);
  return p;
}
function playClip(buf, cancelled) {
  return new Promise(res => {
    if (cancelled()) return res();
    const a = ac(); a.resume?.();
    const src = a.createBufferSource(); src.buffer = buf; src.connect(a.destination);
    curSrc = src;
    src.onended = () => { if (curSrc === src) curSrc = null; res(); };
    src.start();
  });
}
function stopClip() { try { curSrc?.stop(); } catch {} curSrc = null; }
// заранее загрузить фразы (чтобы не было паузы перед речью)
export function preload(texts, opts = {}) {
  const eng = store.settings.engine || 'ilyas';
  if (eng === 'system' || cloudOk === false) return;
  for (const t of texts) fetchClip(t, opts.caller ? (eng === 'ilyas' ? 'stas' : 'ilyas') : eng, store.settings.rate).catch(() => {});
}

// Понятное объяснение, почему микрофон не работает (особенно на iPhone)
export function micErrorText(code) {
  if (!SR || code === 'unsupported') return isIOS ? 'Распознавание речи работает только в Safari. Откройте ссылку в Safari.' : 'Этот браузер не распознаёт речь. Откройте в Safari или Chrome.';
  if (code === 'service-not-allowed') return isIOS ? 'Включите диктовку: Настройки → Основные → Клавиатура → «Включить диктовку». И Siri и диктовка → разрешить.' : 'Распознавание речи выключено в системе. Включите диктовку в настройках.';
  if (code === 'not-allowed' || code === 'audio-capture') return isIOS ? 'Нет доступа к микрофону. Настройки → Safari → Микрофон → «Разрешить». Потом обновите страницу.' : 'Нет доступа к микрофону. Разрешите микрофон для этого сайта в настройках браузера.';
  if (code === 'network') return 'Распознавание речи требует интернет. Проверьте связь.';
  if (code === 'start-failed') return 'Микрофон не включился. Нажмите на кнопку микрофона ещё раз.';
  return 'Микрофон не сработал (' + code + '). Можно ответить текстом.';
}

export const voice = {
  canListen: !!SR,
  canSpeak: 'speechSynthesis' in window,
  get voices() { loadVoices(); return [...voices].sort((a, b) => rank(b) - rank(a)); },
  pickVoice() {
    const list = this.voices;
    return list.find(v => v.name === store.settings.voice) || list[0] || null;
  },

  _speakToken: 0,
  // Голос тренера: 'ilyas' / 'stas' — ElevenLabs через программу на Mac, 'system' — встроенный.
  // caller: true — голос «собеседника» (второй из двух), для телефонного звонка.
  async speak(text, opts = {}) {
    const eng = store.settings.engine || 'ilyas';
    if (eng !== 'system' && cloudOk !== false) {
      const v = opts.caller ? (eng === 'ilyas' ? 'stas' : 'ilyas') : eng;
      const token = ++this._speakToken;
      if (this.canSpeak) speechSynthesis.cancel();
      stopClip();
      try {
        const buf = await fetchClip(text, v, opts.rate ?? store.settings.rate);
        if (token !== this._speakToken) return;
        return await playClip(buf, () => token !== this._speakToken);
      } catch (e) {
        if (token !== this._speakToken) return;
        console.warn('Облачный голос недоступен, говорю встроенным:', e.message);
        cloudOk = false; setTimeout(() => { cloudOk = null; }, 60000); // через минуту попробуем снова
      }
    }
    return this.speakSystem(text, opts);
  },
  // Встроенный голос: по предложениям (так браузер не обрывает длинные фразы)
  speakSystem(text, { rate, pitch } = {}) {
    if (!this.canSpeak) return Promise.resolve();
    const token = ++this._speakToken;
    speechSynthesis.cancel();
    const parts = text.match(/[^.!?…]+[.!?…]*/g)?.map(s => s.trim()).filter(Boolean) || [text];
    const v = this.pickVoice();
    return parts.reduce((p, part) => p.then(() => new Promise(res => {
      if (token !== this._speakToken) return res();
      const u = new SpeechSynthesisUtterance(part);
      u.lang = 'ru-RU';
      if (v) u.voice = v;
      u.rate = rate ?? store.settings.rate;
      u.pitch = pitch ?? 1;
      let done = false;
      const fin = () => { if (!done) { done = true; clearTimeout(guard); res(); } };
      u.onend = fin; u.onerror = fin;
      // страховка: Safari иногда не присылает onend
      const guard = setTimeout(fin, 1500 + part.length * 140 / u.rate);
      speechSynthesis.speak(u);
    })), Promise.resolve());
  },
  stopSpeaking() { this._speakToken++; stopClip(); if (this.canSpeak) speechSynthesis.cancel(); },
  async cloudStatus() { try { return await (await fetch(TTS_STATUS, { headers: TTS_HEADERS })).json(); } catch { return { ok: false, reason: 'озвучка недоступна' }; } },

  _rec: null,
  // Слушает ответ. Конец ответа — пауза silenceMs. Возвращает {text, segments, empty, error}
  listen({ onInterim, onLevel } = {}) {
    if (!SR) return Promise.resolve({ text: '', segments: [], error: 'unsupported' });
    return new Promise(resolve => {
      // Ответ заканчивается ТОЛЬКО по команде: кнопка «Отправить», слово «Готово»/«Отправить» или конец таймера.
      // Паузы не обрывают ответ: если браузер сам остановил распознавание — тут же запускаем заново.
      const done = []; // фрагменты из прошлых запусков
      let finals = [], interim = '', finished = false, err = null, rec = null;
      const STOP = /\s*(готово|отправить|отправляю|отправь)[\s.!,]*$/i;
      const all = () => [...done, ...finals.filter(Boolean)];
      const text = () => (all().map(a => a[0]).join(' ') + ' ' + interim).trim();

      const end = reason => {
        if (finished) return; finished = true;
        if (reason) this._abortReason = reason;
        try { reason ? rec?.abort() : rec?.stop(); } catch {}
        if (!rec) wrapUp();
      };
      const wrapUp = () => {
        this._rec = null; this._end = null;
        let segments = all();
        if (interim.trim()) segments.push([interim.trim()]); // хвост, который не успел стать финальным
        // iPhone иногда присылает фразу повторно, каждый раз длиннее — оставляем только полную
        const nrm = x => x.toLowerCase().replace(/[^а-яёa-z0-9 ]/g, '').trim();
        segments = segments.filter((seg, i) => !segments.slice(i + 1).some(n => nrm(n[0]).startsWith(nrm(seg[0])) && nrm(seg[0])));
        // убираем команду «готово» из ответа
        if (segments.length) {
          const last = segments[segments.length - 1];
          segments[segments.length - 1] = last.map(t => t.replace(STOP, '').trim());
          if (!segments[segments.length - 1][0]) segments.pop();
        }
        const t = segments.map(a => a[0]).join(' ').trim();
        resolve({ text: t, segments, empty: !t, error: err, aborted: this._abortReason || null });
        this._abortReason = null;
      };
      this._end = end;

      const startRec = () => {
        rec = new SR();
        this._rec = rec;
        rec.lang = 'ru-RU';
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 3;
        finals = [];
        rec.onresult = e => {
          interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finals[i] = Array.from(r).map(a => a.transcript.trim());
            else interim += r[0].transcript;
          }
          onInterim?.(text());
          onLevel?.(1);
          if (STOP.test(text())) end();
        };
        rec.onerror = e => {
          if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(e.error)) { err = e.error; finished = true; }
          else if (e.error === 'network') err = 'network';
        };
        rec.onend = () => {
          done.push(...finals.filter(Boolean));
          finals = [];
          if (finished) return wrapUp();
          // браузер остановился сам (пауза/лимит) — продолжаем слушать
          if (interim.trim()) { done.push([interim.trim()]); interim = ''; }
          setTimeout(() => { if (finished) wrapUp(); else { try { startRec(); } catch { finished = true; wrapUp(); } } }, 150);
        };
        rec.start();
      };
      try { startRec(); } catch (e) { this._end = null; resolve({ text: '', segments: [], empty: true, error: 'start-failed' }); }
    });
  },
  // Отправить ответ сейчас (то, что сказано, засчитывается)
  stopListening() { if (this._end) this._end(); else try { this._rec?.stop(); } catch {} },
  // Прервать без засчёта (например, «повторить задание»)
  abortListening(reason = 'abort') { if (this._end) this._end(reason); else { this._abortReason = reason; try { this._rec?.abort(); } catch {} } },

  // Все варианты прочтения ответа: основной + с подменой одного фрагмента на альтернативу
  candidates(segments) {
    const base = segments.map(a => a[0]);
    const out = [base.join(' ')];
    segments.forEach((alts, i) => alts.slice(1).forEach(alt => {
      const c = [...base]; c[i] = alt; out.push(c.join(' '));
    }));
    return [...new Set(out)];
  },
};

// ---------- Звуковая волна с микрофона ----------
export class Wave {
  constructor(canvas) { this.c = canvas; this.ctx = canvas.getContext('2d'); this.level = 0; this.target = 0; this.running = false; }
  async start() {
    this.running = true;
    this.useMic = !isIOS; // на iPhone не трогаем микрофон второй раз — это мешает распознаванию
    if (this.useMic && navigator.mediaDevices?.getUserMedia) {
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        this.ac = new (window.AudioContext || window.webkitAudioContext)();
        const src = this.ac.createMediaStreamSource(this.stream);
        this.an = this.ac.createAnalyser(); this.an.fftSize = 512;
        src.connect(this.an);
        this.buf = new Uint8Array(this.an.fftSize);
      } catch { this.an = null; }
    }
    if (!this.running) return this.stop();
    this.loop();
  }
  bump() { this.target = Math.min(1, this.target + .6); }
  loop() {
    if (!this.running) return;
    const { c, ctx } = this;
    const dpr = devicePixelRatio || 1;
    const W = c.clientWidth * dpr, H = c.clientHeight * dpr;
    if (c.width !== W) { c.width = W; c.height = H; }
    if (this.an) {
      this.an.getByteTimeDomainData(this.buf);
      let s = 0; for (const v of this.buf) s += ((v - 128) / 128) ** 2;
      this.target = Math.min(1, Math.sqrt(s / this.buf.length) * 5);
    } else this.target *= .93;
    this.level += (this.target - this.level) * .2;
    ctx.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2, R0 = W * .34;
    const t = performance.now() / 1000;
    for (let k = 0; k < 3; k++) {
      ctx.beginPath();
      for (let a = 0; a <= 128; a++) {
        const ang = a / 128 * Math.PI * 2;
        const wob = Math.sin(ang * (4 + k) + t * (1.6 + k * .5)) * .5 + Math.sin(ang * 7 - t * 2.3) * .5;
        const r = R0 + 4 * dpr + wob * (3 + this.level * 26) * dpr * (1 - k * .25);
        const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r;
        a ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(56,211,169,${.55 - k * .15})`;
      ctx.lineWidth = (1.6 - k * .3) * dpr;
      ctx.stroke();
    }
    requestAnimationFrame(() => this.loop());
  }
  stop() {
    this.running = false;
    this.stream?.getTracks().forEach(t => t.stop()); this.stream = null;
    this.ac?.close?.(); this.ac = null; this.an = null;
    this.ctx?.clearRect(0, 0, this.c.width, this.c.height);
  }
}

// ---------- Мягкие звуки (колокольчики) ----------
let actx;
function ac() { return actx ||= new (window.AudioContext || window.webkitAudioContext)(); }
function bell(freq, at, dur = 1.4, vol = .12) {
  const a = ac(), o = a.createOscillator(), o2 = a.createOscillator(), g = a.createGain();
  o.type = 'sine'; o2.type = 'sine';
  o.frequency.value = freq; o2.frequency.value = freq * 2.01;
  const g2 = a.createGain(); g2.gain.value = .25;
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(a.destination);
  const t = a.currentTime + at;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + .01);
  g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.start(t); o2.start(t); o.stop(t + dur); o2.stop(t + dur);
}
export const sound = {
  unlock() { try { ac().resume(); } catch {} },
  listen() { try { bell(1318.5, 0, .5, .05); } catch {} },
  ok() { try { bell(1046.5, 0); bell(1568, .12); } catch {} },
  bad() { try { bell(523.3, 0, 1, .08); bell(440, .16, 1.2, .07); } catch {} },
  ring() { try { [0, .18, .36, .9, 1.08, 1.26].forEach(t => bell(1318.5, t, .5, .05)); } catch {} },
  hangup() { try { bell(880, 0, .25, .05); bell(660, .2, .35, .05); } catch {} },
  tick() { try { bell(1760, 0, .35, .035); } catch {} },
  win() { try { [1046.5, 1318.5, 1568, 2093].forEach((f, i) => bell(f, i * .14, 1.8, .1)); } catch {} },
};
