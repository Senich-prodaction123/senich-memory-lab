import { store, LEVELS } from './store.js';
import { voice, sound, isIOS, micErrorText } from './voice.js';
import { Snowball, SNOW_TARGETS } from './snowball.js';
import { WordChain, CHAIN_TARGETS } from './chain.js';
import { ReverseDictation, REVERSE_TARGETS, REVERSE_MODES } from './reverse.js';
import { StoryDetails, PhoneCall } from './qa.js';
import { CountWords, OddDetail } from './listen.js';
import { Instructions } from './instr.js';
import { Associations, AssocRetest, ASSOC_COUNTS, ASSOC_MODES } from './assoc.js';
import { SKILLS, PLANS, MINUTES, buildProgram, program, skillScore } from './daily.js';

const app = document.getElementById('app');

export const EXERCISES = [
  { id: 'snowball', n: 1, name: 'Снежный ком', sub: 'Фраза растёт, повторяйте целиком', skill: 'Последовательность', ready: true },
  { id: 'story', n: 2, name: 'История с деталями', sub: 'Слушаете рассказ, отвечаете на вопросы', skill: 'Слуховая память', ready: true },
  { id: 'names', n: 3, name: 'Запомни имена', sub: 'Имя, возраст, профессия, город', skill: 'Зрительная память' },
  { id: 'chain', n: 4, name: 'Цепочка слов', sub: 'От 3 до 25 слов по порядку', skill: 'Последовательность', ready: true },
  { id: 'reverse', n: 5, name: 'Обратный диктант', sub: 'Числа и слова задом наперёд', skill: 'Рабочая память', ready: true },
  { id: 'diff', n: 6, name: 'Лишняя деталь', sub: 'Что изменилось во втором рассказе', skill: 'Внимание', ready: true },
  { id: 'phone', n: 7, name: 'Телефонный разговор', sub: 'Имя, номер, адрес, время', skill: 'Слуховая память', ready: true },
  { id: 'count', n: 8, name: 'Слушай и считай', sub: 'Пересказ и счёт слова', skill: 'Концентрация', ready: true },
  { id: 'assoc', n: 9, name: 'Ассоциации с задержкой', sub: 'Вспомнить свои ассоциации', skill: 'Долговременная память', ready: true },
  { id: 'instr', n: 10, name: 'Выполни инструкцию', sub: 'Цепочка заданий по порядку', skill: 'Рабочая память', ready: true },
  { id: 'unfinished', n: 11, name: 'Незаконченная история', sub: 'Продолжить как в оригинале', skill: 'Воспроизведение' },
  { id: 'forbidden', n: 12, name: 'Слова под запретом', sub: 'Разговор без запретных слов', skill: 'Концентрация' },
];
const exName = id => (id === 'assoc-retest' ? 'Ассоциации: повторная проверка' : EXERCISES.find(e => e.id === id)?.name || id);

const I = {
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M15 5l-7 7 7 7"/></svg>',
  arrow: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  gear: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
};

function topbar(title, extra = '') {
  return `<div class="topbar"><button class="back" onclick="history.back()" aria-label="Назад">${I.back}</button><div class="title">${title}</div><div class="spacer"></div>${extra}</div>`;
}
const fmtDate = iso => new Date(iso).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const fmtDur = s => s >= 60 ? `${Math.floor(s / 60)} мин ${s % 60} с` : `${s} с`;
const verdict = s => s >= 90 ? 'Отличный результат' : s >= 75 ? 'Хороший результат' : s >= 60 ? 'Нужно потренироваться' : 'Рекомендуем повторить упражнение';
const scCls = s => s >= 75 ? '' : s >= 60 ? 'mid' : 'low';

// ---------- экраны ----------
const screens = {
  home() {
    const lvl = store.overallLevel(), streak = store.streak(), total = store.sessions.length;
    const act = program.active();
    app.innerHTML = `
    <div class="screen">
      <div class="hero">
        <div class="logo"><div class="display">Senich</div><span class="script">Memory Lab</span></div>
        <div class="hero-stats">
          <span class="chip acc">Уровень: <b>${LEVELS[lvl]}</b></span>
          <span class="chip">Серия: <b>${streak}</b> дн.</span>
          <span class="chip">Занятий: <b>${total}</b></span>
          <a class="chip" href="#settings">${I.gear}&nbsp;Голос</a>
        </div>
      </div>
      <div class="grid">
        <button class="tile main" data-go="${act ? 'continue' : 'daily'}">
          <span class="kicker" style="color:#9fd9c7">${act ? 'Продолжить тренировку' : 'Начать тренировку'}</span>
          <div><div class="t-name">${act ? `${act.idx + 1} из ${act.items.length}` : 'Программа на сегодня'}</div>
          <div class="t-sub">${act ? `Дальше: ${exName(act.items[act.idx].id)}. ${PLANS[act.plan].name}, ${act.minutes} мин.` : 'Экспресс 5 минут, Стандарт 15 или Интенсив 30. Упражнения подбираются сами.'}</div></div>
          <span class="arrow">${I.arrow}</span>
        </button>
        <button class="tile" data-go="library"><span class="num">12</span><div><div class="t-name">Все упражнения</div><div class="t-sub">Библиотека тренажёров</div></div></button>
        <button class="tile" data-go="daily"><span class="num">5 · 15 · 30</span><div><div class="t-name">Ежедневная программа</div><div class="t-sub">Экспресс, Стандарт, Интенсив</div></div></button>
        <button class="tile" data-go="results"><span class="num">★</span><div><div class="t-name">Мои результаты</div><div class="t-sub">Рекорды и что забывается</div></div></button>
        <button class="tile" data-go="stats"><span class="num">↗</span><div><div class="t-name">Статистика</div><div class="t-sub">Дни, серия, прогресс</div></div></button>
        <button class="tile" data-go="level"><span class="num">${lvl + 1}/5</span><div><div class="t-name">Уровень</div><div class="t-sub">${LEVELS[lvl]}</div></div></button>
        <button class="tile" data-go="history"><span class="num">${total}</span><div><div class="t-name">История</div><div class="t-sub">Все тренировки</div></div></button>
      </div>
    </div>`;
  },

  library() {
    app.innerHTML = `<div class="screen">${topbar('Все упражнения')}
      <h2 class="display">12 <span class="script" style="font-size:.7em;text-transform:none">упражнений</span></h2>
      <p class="muted" style="margin:10px 0 24px">Готовые можно открыть. Остальные добавляю по одному, они помечены «скоро».</p>
      <div class="grid">${EXERCISES.map(e => `
        <button class="tile" ${e.ready ? `data-go="ex/${e.id}"` : 'disabled'}>
          <span class="${e.ready ? 'ready' : 'soon'}">${e.ready ? 'готово' : 'скоро'}</span>
          <span class="num">${String(e.n).padStart(2, '0')} · ${e.skill}</span>
          <div><div class="t-name">${e.name}</div><div class="t-sub">${e.sub}</div></div>
        </button>`).join('')}</div></div>`;
  },

  'ex/snowball'() {
    const passed = store.exLevel('snowball');
    let level = Math.min(4, passed + 1), mode = 'coach';
    app.innerHTML = `<div class="screen">${topbar('Снежный ком')}
      <h2 class="display">Снежный <span class="script" style="text-transform:none">ком</span></h2>
      <div class="panel" style="margin-top:22px">
        <h3>Как играть</h3>
        <ul class="rules">
          <li>Тренер говорит фразу. Вы повторяете её целиком, вслух.</li>
          <li>Каждый ход добавляется ровно одно слово, по смыслу, и фраза остаётся нормальным предложением.</li>
          <li>Предлог идёт вместе со своим словом и отдельным словом не считается: «с градом», «в Павлодаре», «и ветром».</li>
          <li>Старые слова и их порядок не меняются. Нелепая фраза — это нормально.</li>
          <li>Отвечайте спокойно, с паузами. Закончили — скажите «Готово» или нажмите «Отправить». Если не успели за 30 секунд, проверяется то, что сказано.</li>
          <li>Можно ошибиться два раза, на третий тренировка заканчивается.</li>
        </ul>
      </div>
      <div class="panel"><h3>Режим</h3><div class="seg" data-seg="mode">
        <button data-v="coach" class="on">Тренер добавляет<small>вы только повторяете</small></button>
        <button data-v="duo">По очереди<small>вы тоже добавляете по слову</small></button>
      </div></div>
      <div class="panel"><h3>Уровень</h3><div class="seg" data-seg="level">
        ${LEVELS.map((l, i) => `<button data-v="${i}" class="${i === level ? 'on' : ''}">${l}<small>до ${SNOW_TARGETS[i]} слов${i <= passed ? ' · пройден' : ''}</small></button>`).join('')}
      </div></div>
      ${voice.canListen ? '' : '<div class="warnbox" style="margin-top:14px">Этот браузер не распознаёт речь. Лучше открыть в Safari или Chrome.</div>'}
      <div class="row" style="margin-top:24px"><button class="btn primary" data-start>Начать ${I.arrow}</button></div>
      <p class="note">Перед началом браузер спросит разрешение на микрофон — нажмите «Разрешить».</p>
    </div>`;
    app.querySelectorAll('[data-seg]').forEach(seg => seg.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      if (seg.dataset.seg === 'mode') mode = b.dataset.v; else level = +b.dataset.v;
    }));
    app.querySelector('[data-start]').onclick = () => { sound.unlock(); play(Snowball, 'snowball', level, mode); };
  },

  'ex/chain'() {
    intro({
      id: 'chain', t1: 'Цепочка', t2: 'слов',
      rules: [
        'Тренер называет слова по одному, с паузой. Слово видно на экране, только пока звучит.',
        'Повторите все слова в том же порядке.',
        'Верно — добавляется ещё одно слово. Ошиблись — новые слова той же длины.',
        'Чем выше уровень, тем короче паузы, а на «Эксперте» и «Мастере» попадаются похожие слова: кот, кит, код.',
        'Закончили — скажите «Готово» или нажмите «Отправить». Можно ошибиться два раза.',
      ],
      levels: CHAIN_TARGETS.map(t => `до ${t} слов`),
      start: (level) => play(WordChain, 'chain', level),
    });
  },
  'ex/reverse'() {
    intro({
      id: 'reverse', t1: 'Обратный', t2: 'диктант',
      rules: [
        'Тренер называет числа или слова. Например: 12, 45, 8, 91.',
        'Вы называете их задом наперёд, с последнего: 91, 8, 45, 12.',
        'Числа можно говорить как угодно: «двенадцать» и «12» засчитываются одинаково.',
        'Верно — добавляется ещё один элемент. Ошиблись — новый ряд той же длины.',
        'Закончили — скажите «Готово» или нажмите «Отправить». Можно ошибиться два раза.',
      ],
      modes: Object.entries(REVERSE_MODES).map(([v, name]) => ({ v, name, sub: v === 'numbers' ? '12, 45, 8, 91' : v === 'words' ? 'кот, мост, лимон' : 'числа вперемешку со словами' })),
      levels: REVERSE_TARGETS.map(t => `до ${t} элементов`),
      start: (level, mode) => play(ReverseDictation, 'reverse', level, mode),
    });
  },

  'ex/story'() {
    intro({
      id: 'story', t1: 'История', t2: 'с деталями',
      rules: [
        'Тренер рассказывает короткую историю. Каждая фраза видна, только пока звучит.',
        'Запоминайте имена, возраст, цвета, предметы, места, время и порядок событий.',
        'Потом тренер задаёт вопросы по одному. Отвечайте голосом, своими словами: «в пять», «в 5 часов» — всё засчитается.',
        'Не помните — скажите «не помню», тренер назовёт правильный ответ и пойдёт дальше.',
        'Закончили отвечать — «Готово» или кнопка «Отправить». На каждый вопрос 30 секунд.',
      ],
      levels: ['короткая, 3–5 вопросов', 'средняя, 5–8 вопросов', 'длинная, 10 вопросов', 'много деталей', 'похожие детали, легко спутать'],
      start: (level) => play(StoryDetails, 'story', level),
    });
  },
  'ex/phone'() {
    intro({
      id: 'phone', t1: 'Телефонный', t2: 'разговор',
      rules: [
        'Звучит звонок, и собеседник оставляет сообщение: имя, номер телефона, адрес, дата, время, поручения.',
        'Записывать нельзя — только запоминать.',
        'После звонка тренер спрашивает: кто звонил, какой номер, куда и во сколько, что нужно сделать.',
        'Номер можно говорить как угодно: «восемь семьсот семь…» или цифрами.',
        'Не помните — «не помню». Закончили — «Готово» или «Отправить».',
      ],
      levels: ['короткое сообщение', 'с номером телефона', 'поручения и адрес', 'много деталей', 'путаница: «не в пятницу, а в четверг»'],
      start: (level) => play(PhoneCall, 'phone', level),
    });
  },

  'ex/count'() {
    intro({
      id: 'count', t1: 'Слушай', t2: 'и считай',
      rules: [
        'Тренер называет слово и рассказывает историю. Считайте про себя, сколько раз прозвучит это слово, в любой форме: кот, кота, коту.',
        'Одновременно запоминайте, что происходит.',
        'Потом: «Сколько раз прозвучало слово?» и короткий пересказ своими словами. Пересказ проверяется по главным моментам.',
        'На высоких уровнях есть ловушки (котлета, котёнок — не считаются) и два слова сразу.',
        'Закончили — «Готово» или «Отправить». На пересказ — минута.',
      ],
      levels: ['одно слово, короткая история', 'одно слово, история длиннее', 'слова-ловушки', 'два слова сразу', 'два слова и ловушки'],
      start: (level) => play(CountWords, 'count', level),
    });
  },
  'ex/diff'() {
    intro({
      id: 'diff', t1: 'Лишняя', t2: 'деталь',
      rules: [
        'Тренер рассказывает одну и ту же историю два раза.',
        'Во второй раз некоторые детали меняются: цвет, число, имя, место.',
        'Назовите, что изменилось. Можно коротко: «машина синяя», «этаж пятый».',
        'Тренер заранее скажет, сколько изменений искать.',
        'Закончили — «Готово» или «Отправить».',
      ],
      levels: ['1 изменение', '2 изменения', '3 изменения', '4 изменения', '5 изменений'],
      start: (level) => play(OddDetail, 'diff', level),
    });
  },

  'ex/instr'() {
    intro({
      id: 'instr', t1: 'Выполни', t2: 'инструкцию',
      rules: [
        'Тренер даёт цепочку заданий, например: «Назови три города. Затем вычти 7 из 50. В конце повтори первое названное число».',
        'Выслушайте до конца и выполните всё по порядку, одним ответом.',
        'Проверяется каждый шаг и порядок. Задания каждый раз новые.',
        'Чем выше уровень, тем больше шагов, сложнее счёт и появляются условия: «если сегодня выходной…».',
        'В тренировке 5 инструкций. Закончили — «Готово» или «Отправить».',
      ],
      levels: ['2 шага', '3 шага', '4 шага', '5 шагов', '6 шагов'],
      start: (level) => play(Instructions, 'instr', level),
    });
  },
  'ex/assoc'() {
    intro({
      id: 'assoc', t1: 'Ассоциации', t2: 'с задержкой',
      rules: [
        'Тренер называет слово, вы — первую ассоциацию, одно-два слова: «море» → «отпуск».',
        'Потом небольшая пауза: несколько примеров на счёт, чтобы отвлечься.',
        'Затем проверка: по слову вспомнить свою ассоциацию или по ассоциации — исходное слово.',
        'Ваши ассоциации сохраняются, чтобы позже проверить их через день и через неделю.',
        'Закончили отвечать — «Готово» или «Отправить».',
      ],
      modes: Object.entries(ASSOC_MODES).map(([v, name]) => ({ v, name, sub: v === 'both' ? 'и так, и так' : v === 'direct' ? '«море» → ?' : '? → «отпуск»' })),
      levels: ASSOC_COUNTS.map(n => `${n} слов`),
      start: (level, mode) => play(Associations, 'assoc', level, mode),
    });
  },

  daily() {
    const act = program.active();
    app.innerHTML = `<div class="screen">${topbar('Ежедневная программа')}
      <h2 class="display">На <span class="script" style="text-transform:none">сегодня</span></h2>
      ${act ? `<div class="panel" style="margin-top:20px"><h3>Начатая программа · ${PLANS[act.plan].name}</h3>${programList(act)}
        <div class="row" style="margin-top:16px"><button class="btn primary" data-go="continue">Продолжить ${I.arrow}</button></div></div>` : ''}
      <p class="muted" style="margin:18px 0 14px">Программа сама подбирает упражнения на пять видов памяти: сначала то, что у вас слабее или давно не тренировалось. Уровень каждого — по вашим прошлым результатам.</p>
      <div class="grid">${Object.entries(PLANS).map(([k, p]) => `
        <button class="tile" data-plan="${k}"><span class="num">${p.minutes} мин</span><div><div class="t-name">${p.name}</div><div class="t-sub">${p.sub}</div></div></button>`).join('')}</div>
    </div>`;
    app.querySelectorAll('[data-plan]').forEach(b => b.onclick = () => { const p = buildProgram(b.dataset.plan); program.save(p); location.hash = 'plan'; });
  },
  plan() {
    const p = program.active();
    if (!p) { location.hash = 'daily'; return; }
    app.innerHTML = `<div class="screen">${topbar(PLANS[p.plan].name)}
      <h2 class="display">${p.minutes} <span class="script" style="text-transform:none">минут</span></h2>
      <div class="panel" style="margin-top:20px"><h3>Сегодня</h3>${programList(p)}</div>
      <div class="row" style="margin-top:22px"><button class="btn primary" data-go="continue">Начать ${I.arrow}</button><button class="btn ghost" data-go="daily">Другая программа</button></div>
      <p class="note">Можно прерваться в любой момент: на главном экране появится «Продолжить тренировку».</p>
    </div>`;
  },

  results() {
    const by = {};
    for (const s of store.sessions) (by[s.ex] ||= []).push(s);
    app.innerHTML = `<div class="screen">${topbar('Мои результаты')}
      ${Object.keys(by).length ? Object.entries(by).map(([ex, list]) => {
        const best = Math.max(...list.map(s => s.score));
        const bestLen = Math.max(...list.map(s => s.details?.bestLen || 0));
        const lv = store.exLevel(ex);
        return `<div class="panel"><h3>${exName(ex)}</h3>
          <div class="kpis" style="margin-top:6px">
            <div class="kpi"><b>${best}</b><span>лучшая оценка</span></div>
            <div class="kpi"><b>${bestLen}</b><span>рекорд, слов</span></div>
            <div class="kpi"><b>${list.length}</b><span>занятий</span></div>
            <div class="kpi"><b style="font-size:24px">${lv >= 0 ? LEVELS[lv] : '—'}</b><span>пройденный уровень</span></div>
          </div></div>`;
      }).join('') : '<div class="empty">Пока нет занятий. Начните с «Снежного кома».</div>'}
    </div>`;
  },

  stats() {
    const ss = store.sessions;
    const days = store.days();
    const avg = ss.length ? Math.round(ss.reduce((a, s) => a + s.score, 0) / ss.length) : 0;
    const mins = Math.round(ss.reduce((a, s) => a + (s.durationSec || 0), 0) / 60);
    const last = ss.slice(-30);
    let chart = '<div class="empty">График появится после двух занятий.</div>';
    if (last.length >= 2) {
      const W = 600, H = 180, P = 14;
      const pts = last.map((s, i) => [P + i * (W - 2 * P) / (last.length - 1), H - P - s.score / 100 * (H - 2 * P)]);
      chart = `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
        ${[25, 50, 75, 100].map(v => `<line x1="${P}" x2="${W - P}" y1="${H - P - v / 100 * (H - 2 * P)}" y2="${H - P - v / 100 * (H - 2 * P)}" stroke="#242a2d" stroke-width="1"/>`).join('')}
        <path d="M${pts.map(p => p.join(',')).join(' L')}" fill="none" stroke="#38d3a9" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
        ${pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" fill="#38d3a9"/>`).join('')}
      </svg><div class="muted" style="font-size:13px;margin-top:6px">Оценки за последние ${last.length} занятий</div>`;
    }
    app.innerHTML = `<div class="screen">${topbar('Статистика')}
      <div class="kpis">
        <div class="kpi"><b>${days.length}</b><span>дней тренировок</span></div>
        <div class="kpi"><b>${store.streak()}</b><span>серия дней подряд</span></div>
        <div class="kpi"><b>${ss.length}</b><span>занятий всего</span></div>
        <div class="kpi"><b>${avg}</b><span>средняя оценка</span></div>
        <div class="kpi"><b>${mins}</b><span>минут занятий</span></div>
      </div>
      <div class="panel" style="margin-top:14px"><h3>Прогресс</h3>${chart}</div>
      <div class="panel" style="margin-top:14px"><h3>Сильные и слабые стороны</h3>${skillsBlock()}</div>
    </div>`;
  },

  level() {
    const lvl = store.overallLevel();
    app.innerHTML = `<div class="screen">${topbar('Уровень')}
      <h2 class="display">${LEVELS[lvl]}</h2>
      <p class="muted" style="margin:10px 0 22px">Уровень считается по всем упражнениям вместе: уровень засчитан, если оценка 75 и выше и задание доведено до конца. Сейчас готовы девять упражнений.</p>
      <div class="levels">${LEVELS.map((l, i) => `<div class="lvl ${i === lvl ? 'cur' : i < lvl ? 'done' : ''}"><span class="n">${i + 1}</span><div><b>${l}</b><div class="muted" style="font-size:14px">Снежный ком до ${SNOW_TARGETS[i]} слов · Цепочка до ${CHAIN_TARGETS[i]} · Обратный диктант до ${REVERSE_TARGETS[i]}</div></div></div>`).join('')}</div>
    </div>`;
  },

  history() {
    const ss = [...store.sessions].reverse();
    app.innerHTML = `<div class="screen">${topbar('История')}
      <div class="list">${ss.length ? ss.map(s => `
        <div class="item"><span class="sc ${scCls(s.score)}">${s.score}</span>
          <div class="meta"><div><b>${exName(s.ex)}</b> · ${LEVELS[s.level]}${s.unfinished ? ' · прервано' : s.passed ? ' · пройдено' : ''}</div>
          <div>${fmtDate(s.date)} · ${fmtDur(s.durationSec || 0)} · слов: ${s.details?.bestLen ?? '—'} · ошибок: ${s.errors}</div></div></div>`).join('')
        : '<div class="empty">Тренировок пока нет.</div>'}</div></div>`;
  },

  settings() {
    const st = store.settings;
    const vs = voice.voices;
    const eng = st.engine || 'ilyas';
    app.innerHTML = `<div class="screen">${topbar('Голос тренера')}
      <div class="panel">
        <h3>Голос</h3>
        <div class="seg" data-seg="engine">
          <button data-v="ilyas" class="${eng === 'ilyas' ? 'on' : ''}">Сенич Ильяс<small>живой голос</small></button>
          <button data-v="stas" class="${eng === 'stas' ? 'on' : ''}">Станислав<small>диктор</small></button>
          <button data-v="system" class="${eng === 'system' ? 'on' : ''}">Встроенный<small>бесплатно, без интернета</small></button>
        </div>
        <p class="note" data-r="cloud">Проверяю озвучку…</p>
        <div class="field" data-sys ${eng === 'system' ? '' : 'hidden'} style="margin-top:16px"><label>Встроенный голос</label>
          <select data-k="voice">${vs.length ? vs.map(v => `<option ${v.name === voice.pickVoice()?.name ? 'selected' : ''}>${v.name}</option>`).join('') : '<option>Русских голосов не найдено</option>'}</select>
        </div>
        <div class="field" style="margin-top:16px"><label>Скорость речи: <b data-o="rate">${st.rate.toFixed(2)}</b></label><input type="range" min="0.7" max="1.3" step="0.05" value="${st.rate}" data-k="rate"></div>
        <div class="field"><label>Время на ответ в «Снежном коме»</label>
          <select data-k="answerSec">${[[20, '20 секунд'], [30, '30 секунд'], [45, '45 секунд'], [0, 'Без таймера']].map(([v, t]) => `<option value="${v}" ${st.answerSec === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
        </div>
        <label class="switch field"><input type="checkbox" data-k="autoMic" ${st.autoMic ? 'checked' : ''}> Микрофон включается сам, когда тренер замолчал</label>
        <div class="row"><button class="btn ghost small" data-test>Послушать голос</button><button class="btn ghost small" data-mic>Проверить микрофон</button></div>
        <p class="note" data-r="mic" hidden></p>
      </div>
      <p class="note">В «Телефонном разговоре» звонящий говорит вторым голосом: если тренер — Сенич Ильяс, звонит Станислав, и наоборот.</p>
      <p class="note">Живые голоса — ElevenLabs. Каждая фраза озвучивается один раз и сохраняется на Mac, повторы не тратят знаки. Если интернета нет — приложение само говорит встроенным голосом.</p>
    </div>`;
    app.querySelectorAll('[data-k]').forEach(el => el.addEventListener('input', () => {
      const k = el.dataset.k;
      const v = el.type === 'checkbox' ? el.checked : (el.type === 'range' || k === 'answerSec') ? +el.value : el.value;
      store.setSetting(k, v);
      const o = app.querySelector(`[data-o="${k}"]`);
      if (o) o.textContent = v.toFixed(2);
    }));
    app.querySelector('[data-seg="engine"]').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      app.querySelectorAll('[data-seg="engine"] button').forEach(x => x.classList.toggle('on', x === b));
      store.setSetting('engine', b.dataset.v);
      app.querySelector('[data-sys]').hidden = b.dataset.v !== 'system';
    });
    app.querySelector('[data-test]').onclick = () => { sound.unlock(); voice.speak('Здравствуйте! Я ваш тренер памяти. Начнём?'); };
    // проверка микрофона: нажали — говорите 6 секунд — видно, что распознано, или почему не работает
    app.querySelector('[data-mic]').onclick = async () => {
      const out = app.querySelector('[data-r="mic"]'); out.hidden = false;
      const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
      if (!voice.canListen) { out.textContent = micErrorText('unsupported') + (standalone ? ' Сейчас приложение открыто с иконки — попробуйте ту же ссылку в Safari.' : ''); return; }
      sound.unlock(); voice.stopSpeaking();
      out.textContent = 'Говорите… (6 секунд)';
      const t = setTimeout(() => voice.stopListening(), 6000);
      const r = await voice.listen({ onInterim: txt => { out.textContent = 'Слышу: ' + txt; } });
      clearTimeout(t);
      if (r.error && r.empty) out.textContent = micErrorText(r.error);
      else if (r.empty) out.textContent = 'Ничего не услышал. Говорите громче или ближе к телефону и попробуйте ещё раз.';
      else out.textContent = 'Микрофон работает. Распознано: «' + r.text + '»';
      out.textContent += ` [${isIOS ? 'iPhone' : 'компьютер'}${standalone ? ', с иконки' : ''}]`;
    };
    voice.cloudStatus().then(s => {
      const el = app.querySelector('[data-r="cloud"]'); if (!el) return;
      el.textContent = s.ok ? `ElevenLabs подключён. В этом месяце потрачено ${s.used.toLocaleString('ru-RU')} из ${s.limit.toLocaleString('ru-RU')} знаков.${s.cached != null ? ` Сохранено фраз: ${s.cached}.` : ''}`
        : `Живые голоса сейчас недоступны (${s.reason}). Тренер говорит встроенным голосом.`;
    });
  },

};

// ---------- сильные и слабые стороны ----------
function skillsBlock() {
  const rows = Object.entries(SKILLS).map(([k, sk]) => ({ name: sk.name, v: skillScore(k) }));
  const known = rows.filter(r => r.v != null);
  if (!known.length) return '<p class="muted">Появятся после первых занятий.</p>';
  const best = known.reduce((a, b) => (b.v > a.v ? b : a)), worst = known.reduce((a, b) => (b.v < a.v ? b : a));
  return `<div class="skills">${rows.map(r => `<div class="skill"><span>${r.name}</span>
      <div class="bar"><i style="width:${r.v ?? 0}%"></i></div><b>${r.v ?? '—'}</b></div>`).join('')}</div>
    ${known.length > 1 ? `<p class="note">Сильная сторона: ${best.name.toLowerCase()} (${best.v}). Подтянуть: ${worst.name.toLowerCase()} (${worst.v}) — ежедневная программа даст её первой.</p>` : ''}`;
}

// ---------- экран «перед стартом» ----------
function intro({ id, t1, t2, rules, modes, levels, start }) {
  const passed = store.exLevel(id);
  let level = Math.min(4, passed + 1), mode = modes?.[0]?.v;
  app.innerHTML = `<div class="screen">${topbar(exName(id))}
    <h2 class="display">${t1} <span class="script" style="text-transform:none">${t2}</span></h2>
    <div class="panel" style="margin-top:22px"><h3>Как играть</h3><ul class="rules">${rules.map(r => `<li>${r}</li>`).join('')}</ul></div>
    ${modes ? `<div class="panel"><h3>Режим</h3><div class="seg" data-seg="mode">${modes.map((m, i) => `<button data-v="${m.v}" class="${i ? '' : 'on'}">${m.name}<small>${m.sub}</small></button>`).join('')}</div></div>` : ''}
    <div class="panel"><h3>Уровень</h3><div class="seg" data-seg="level">
      ${LEVELS.map((l, i) => `<button data-v="${i}" class="${i === level ? 'on' : ''}">${l}<small>${levels[i]}${i <= passed ? ' · пройден' : ''}</small></button>`).join('')}
    </div></div>
    ${voice.canListen ? '' : '<div class="warnbox" style="margin-top:14px">Этот браузер не распознаёт речь. Лучше открыть в Safari или Chrome.</div>'}
    <div class="row" style="margin-top:24px"><button class="btn primary" data-start>Начать ${I.arrow}</button></div>
    <p class="note">Перед началом браузер спросит разрешение на микрофон — нажмите «Разрешить».</p>
  </div>`;
  app.querySelectorAll('[data-seg]').forEach(seg => seg.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    if (seg.dataset.seg === 'mode') mode = b.dataset.v; else level = +b.dataset.v;
  }));
  app.querySelector('[data-start]').onclick = () => { sound.unlock(); start(level, mode); };
}

// ---------- тренировка и результат ----------
let current = null;
function play(Cls, id, level, mode, hooks = {}) {
  history.pushState({}, '', '#play');
  current = new Cls(app, {
    level, mode, retest: hooks.retest,
    onExit: () => { current = null; location.hash = hooks.exitTo || 'ex/' + id; },
    onFinish: r => { current = null; hooks.onFinish ? hooks.onFinish(r) : showResult(r, () => play(Cls, id, level, mode)); },
  });
  current.start();
}

// ---------- ежедневная программа ----------
const CLASSES = { snowball: Snowball, chain: WordChain, reverse: ReverseDictation, story: StoryDetails, phone: PhoneCall, count: CountWords, diff: OddDetail, instr: Instructions, assoc: Associations, 'assoc-retest': AssocRetest };
function programList(p) {
  return `<div class="list">${p.items.map((it, i) => `<div class="item"><span class="sc ${i < p.idx ? '' : 'mid'}" style="font-size:22px">${i < p.idx ? '✓' : i + 1}</span>
    <div class="meta"><div><b>${exName(it.id)}</b></div><div>${it.id === 'assoc-retest' ? (it.retest.kind === 'week' ? 'через неделю' : 'через день') : LEVELS[it.level]} · ~${MINUTES[it.id]} мин</div></div></div>`).join('')}</div>`;
}
function runProgram() {
  const p = program.active();
  if (!p) { location.hash = 'daily'; return; }
  const it = p.items[p.idx];
  play(CLASSES[it.id], it.id, it.level, it.mode, {
    retest: it.retest, exitTo: '',
    onFinish: r => {
      p.idx++; program.save(p);
      const next = p.items[p.idx];
      showResult(r, null, next ? { label: `Дальше: ${exName(next.id)}`, fn: () => runProgram(), step: `${p.idx} из ${p.items.length}` } : { done: true, p });
    },
  });
}

function showResult(r, again, next) {
  history.replaceState({}, '', '#result');
  const d = r.details;
  app.innerHTML = `<div class="screen" style="text-align:center">
    <div class="topbar"><button class="back" data-home aria-label="На главную">${I.back}</button><div class="title">${exName(r.ex)}</div></div>
    <div class="kicker">${LEVELS[r.level]} · ${r.passed ? 'пройдено' : 'не дошли до цели'}</div>
    <div class="score">${r.score}</div>
    <div class="verdict">${verdict(r.score)}</div>
    <div class="kpis">
      <div class="kpi"><b>${d.bestLen}/${d.target}</b><span>${r.ex === 'snowball' ? 'слов удержано' : d.kind === 'qa' ? 'верных ответов' : d.kind === 'steps' ? 'шагов выполнено' : 'рекорд / цель'}</span></div>
      <div class="kpi"><b>${d.accuracy}%</b><span>точность</span></div>
      <div class="kpi"><b>${r.errors}</b><span>ошибок</span></div>
      <div class="kpi"><b>${r.attempts}</b><span>ответов</span></div>
      <div class="kpi"><b>${fmtDur(r.durationSec)}</b><span>время</span></div>
      <div class="kpi"><b>${r.relistens}</b><span>повторов фразы</span></div>
      ${r.avgAnswerSec != null ? `<div class="kpi"><b>${r.avgAnswerSec} с</b><span>среднее время ответа</span></div>` : ''}
      ${r.timeouts ? `<div class="kpi"><b>${r.timeouts}</b><span>раз не успели</span></div>` : ''}
    </div>
    ${(d.kind === 'qa' || d.kind === 'steps') && d.missed?.length ? `<div class="panel" style="margin-top:14px;text-align:left"><h3>Где ошиблись</h3><ul class="qa-list">${d.missed.map(m => `<li><b>${m.q}</b>${m.a}${m.part ? ' · частично' : ''}</li>`).join('')}</ul></div>` : ''}
    ${d.kind !== 'qa' && d.kind !== 'steps' && (d.forgotten.length || d.swapped.length) ? `<div class="panel" style="margin-top:14px;text-align:left"><h3>Разбор</h3><p class="muted">Пропущенных слов: ${d.forgotten.length}. Не на своём месте: ${d.swapped.length}. Сами слова тренер называл голосом.</p></div>` : ''}
    ${next?.done ? `<div class="panel" style="margin-top:14px"><h3>Программа на сегодня выполнена</h3><p class="muted">${PLANS[next.p.plan].name}: ${next.p.items.length} упражнений. Завтра программа подберётся заново.</p></div>` : ''}
    <div class="row" style="justify-content:center;margin-top:24px">
      ${next && !next.done ? `<button class="btn primary" data-next>${next.label} ${I.arrow}</button>` : ''}
      ${again ? `<button class="btn ${next && !next.done ? 'ghost' : 'primary'}" data-again>Ещё раз</button>` : ''}
      <button class="btn ghost" data-home>На главную</button></div>
    ${next && !next.done ? `<p class="note" style="text-align:left">Программа: выполнено ${next.step}.</p>` : ''}
  </div>`;
  if (again) app.querySelector('[data-again]').onclick = again;
  if (next && !next.done) app.querySelector('[data-next]').onclick = next.fn;
  app.querySelectorAll('[data-home]').forEach(b => b.onclick = () => { location.hash = ''; });
}

// ---------- навигация ----------
function route() {
  if (current) { current.cleanup(); current = null; }
  const h = location.hash.slice(1);
  if (h === 'play' || h === 'result') { location.hash = ''; return; }
  (screens[h] || screens.home)();
  window.scrollTo(0, 0);
}
app.addEventListener('click', e => {
  const t = e.target.closest('[data-go]');
  if (!t || t.disabled) return;
  if (t.dataset.go === 'continue') { sound.unlock(); runProgram(); return; } // без лишней записи в историю: «Назад» не перезапустит упражнение
  location.hash = t.dataset.go;
});
window.addEventListener('hashchange', route);
window.addEventListener('popstate', () => { if (current) route(); });
route();
