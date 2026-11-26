// Сравнение ответа с эталоном слово за словом.
// Ошибки распознавания (ё/е, пунктуация, окончания, мелкие опечатки) не считаем ошибками памяти.

export function norm(w) {
  return w.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9-]/g, '').replace(/^-+|-+$/g, '');
}

export function tokens(text) {
  return text.split(/[\s,.;:!?«»"()…—–]+/).map(w => w.trim()).filter(w => norm(w));
}

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

// 2 = точно, 1 = похоже (слышимость/окончание), 0 = разные слова
export function wordSim(a, b) {
  a = norm(a); b = norm(b);
  if (!a || !b) return 0;
  if (a === b) return 2;
  const L = Math.max(a.length, b.length);
  const d = lev(a, b);
  if (L >= 4 && d <= (L >= 7 ? 2 : 1)) return 1;
  // другая форма слова: общее начало (сильный / сильного)
  const stem = Math.min(a.length, b.length) >= 5 ? 4 : 0;
  if (stem && a.slice(0, stem + 1) === b.slice(0, stem + 1)) return 1;
  return 0;
}

// Выравнивание: максимум совпадений с сохранением порядка
export function align(ref, hyp) {
  const R = ref.length, H = hyp.length;
  const dp = Array.from({ length: R + 1 }, () => new Array(H + 1).fill(0));
  for (let i = R - 1; i >= 0; i--) for (let j = H - 1; j >= 0; j--) {
    const s = wordSim(ref[i], hyp[j]);
    dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1], s ? dp[i + 1][j + 1] + 2 + (s === 2 ? 1 : 0) : 0);
  }
  const refStat = ref.map(w => ({ word: w, status: 'miss', heard: null }));
  const used = new Array(H).fill(false);
  let i = 0, j = 0;
  while (i < R && j < H) {
    const s = wordSim(ref[i], hyp[j]);
    if (s && dp[i][j] === dp[i + 1][j + 1] + 2 + (s === 2 ? 1 : 0)) {
      refStat[i] = { word: ref[i], status: 'ok', heard: hyp[j], exact: s === 2 };
      used[j] = true; i++; j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) i++;
    else j++;
  }
  const extras = hyp.map((w, k) => ({ word: w, index: k })).filter(x => !used[x.index]);
  // Перестановка: забытое на месте слово прозвучало в другом месте
  for (const r of refStat) {
    if (r.status !== 'miss') continue;
    const e = extras.find(x => !x.taken && wordSim(r.word, x.word));
    if (e) { r.status = 'moved'; e.taken = true; }
  }
  const matched = refStat.filter(r => r.status === 'ok').length;
  return { refStat, extras: extras.filter(x => !x.taken), matched, total: R };
}

// Сомнение: слово «не совпало», но рядом прозвучало что-то созвучное — вероятно, сбой распознавания
export function looksLikeMishear(result) {
  const miss = result.refStat.filter(r => r.status === 'miss');
  if (!miss.length || miss.length > 2) return false;
  return miss.every(m => result.extras.some(e => {
    const a = norm(m.word), b = norm(e.word);
    return lev(a, b) <= Math.max(2, Math.ceil(Math.max(a.length, b.length) * 0.4)) || a.slice(0, 3) === b.slice(0, 3);
  }));
}

// Служебные слова: простые предлоги и сочинительные союзы. Словом не считаются —
// идут в паре со своим словом («с градом», «и ветром»). Если распознавание их «проглотило», это не ошибка.
export const FUNC = new Set(`в во на с со к ко о об обо от ото до по за из изо у под подо над надо перед передо
при про без безо для через сквозь между меж около возле вокруг после вдоль вместо кроме среди средь против ради
мимо из-за из-под по-над близ вне внутри внутрь сверх подле путём насчёт вроде вследствие благодаря согласно навстречу
и а но или либо да`.split(/\s+/).filter(Boolean).map(norm));
export const isFunc = w => FUNC.has(norm(w));
