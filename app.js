'use strict';
/* =========================================================
   Losování studentů – logika aplikace (čisté JS, bez knihoven)

   Struktura souboru:
     1. Konstanty
     2. Stav (state)
     3. Ukládání (storage)
     4. Pomocné funkce + náhodný výběr
     5. Akce (změny dat)
     6. Vykreslení (render)
     7. Losování (draw)
     8. Animace (jiná v každé variantě)
     9. Zvuk (Web Audio API)
    10. Celá obrazovka, motiv, události, start
   ========================================================= */

/* ===== 1. KONSTANTY ===== */
const STORAGE_KEY = 'losovani-studentu-v1';      // jediný klíč v localStorage
const HEADER_WORDS = ['jméno', 'jmeno', 'name', 'student', 'studenti', 'žák', 'zak',
                      'žáci', 'příjmení', 'prijmeni', 'jméno a příjmení'];

/* ===== 2. STAV ===== */
// Trvalá data (ukládají se): třídy, aktivní třída, nastavení.
let state = createDefaultState();
// Dočasná data (neukládají se):
let lastResult = null;   // { studentId, name, question } – poslední vylosovaný
let isDrawing = false;   // true během animace

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function createClass(name) {
  return { id: uid(), name, students: [], history: [], questions: [] };
}

function createDefaultState() {
  const first = createClass('Třída 1');
  return {
    classes: [first],
    activeClassId: first.id,
    settings: { autoExclude: false, useQuestions: false, duration: 4, sound: true, theme: null }
  };
}

function getActiveClass() {
  return state.classes.find(c => c.id === state.activeClassId) || state.classes[0];
}

// Studenti, kteří jsou "v losování" (nejsou vyřazení)
function getPool(cls) {
  return cls.students.filter(s => !s.out);
}

/* ===== 3. UKLÁDÁNÍ (localStorage) ===== */
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    // plné úložiště, soukromý režim apod. – aplikace funguje dál, jen se neukládá
    console.warn('Uložení se nepovedlo:', err);
  }
}

function loadState() {
  try {
    const text = localStorage.getItem(STORAGE_KEY);
    if (!text) return createDefaultState();
    return sanitizeState(JSON.parse(text));   // JSON.parse může vyhodit chybu
  } catch (err) {
    console.warn('Poškozená data, začínám znovu:', err);
    return createDefaultState();
  }
}

// Zkontroluje strukturu načtených dat, aby poškozená data aplikaci nerozbila.
function sanitizeState(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.classes)) return createDefaultState();
  const classes = raw.classes.map(sanitizeClass).filter(Boolean);
  if (classes.length === 0) return createDefaultState();
  const def = createDefaultState().settings;
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const duration = Number(s.duration);
  return {
    classes,
    activeClassId: classes.some(c => c.id === raw.activeClassId) ? raw.activeClassId : classes[0].id,
    settings: {
      autoExclude: s.autoExclude === true,
      useQuestions: s.useQuestions === true,
      duration: duration >= 1 && duration <= 8 ? Math.round(duration) : def.duration,
      sound: s.sound !== false,
      theme: s.theme === 'dark' || s.theme === 'light' ? s.theme : null
    }
  };
}

function sanitizeClass(c) {
  if (!c || typeof c !== 'object' || typeof c.name !== 'string') return null;
  return {
    id: typeof c.id === 'string' ? c.id : uid(),
    name: c.name,
    students: (Array.isArray(c.students) ? c.students : [])
      .filter(s => s && typeof s.name === 'string' && s.name.trim())
      .map(s => ({ id: typeof s.id === 'string' ? s.id : uid(), name: s.name, out: s.out === true })),
    history: (Array.isArray(c.history) ? c.history : [])
      .filter(h => h && typeof h.name === 'string')
      .map(h => ({
        n: Number(h.n) || 0,
        name: h.name,
        question: typeof h.question === 'string' ? h.question : '',
        time: typeof h.time === 'string' ? h.time : ''
      })),
    questions: (Array.isArray(c.questions) ? c.questions : []).filter(q => typeof q === 'string')
  };
}

/* ===== 4. POMOCNÉ FUNKCE + NÁHODNÝ VÝBĚR ===== */

/**
 * randomIndex(n) – vrátí náhodné celé číslo od 0 do n-1 (včetně).
 *
 * Jak to funguje:
 *  - crypto.getRandomValues naplní pole náhodnými 32bitovými čísly
 *    (0 … 4 294 967 295). Je to kvalitnější než Math.random().
 *  - Číslo zmenšíme na rozsah 0…n-1 pomocí zbytku po dělení (%).
 *    Pozor: 2^32 není dělitelné n beze zbytku, takže by menší indexy
 *    vycházely o trochu častěji (tzv. modulo bias).
 *  - Proto čísla ≥ "limit" (největší násobek n, který se vejde do 2^32)
 *    zahodíme a losujeme znovu. Zbylá čísla jsou rozdělena rovnoměrně.
 *  - Když prohlížeč crypto nemá, použijeme záložní Math.random().
 */
function randomIndex(n) {
  if (!Number.isInteger(n) || n <= 0) throw new Error('randomIndex: n musí být kladné celé číslo');
  if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / n) * n;   // 0x100000000 = 2^32
    do {
      window.crypto.getRandomValues(buf);
    } while (buf[0] >= limit);                        // zahodit "nespravedlivý" zbytek
    return buf[0] % n;
  }
  return Math.floor(Math.random() * n);               // záloha
}

// Náhodné desetinné číslo 0 ≤ x < 1 (postavené na randomIndex)
function randomFloat() {
  return randomIndex(1000000) / 1000000;
}

// Úprava jména: ořízne mezery, sloučí vícenásobné mezery
function normalizeName(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function sameName(a, b) {
  return a.toLocaleLowerCase('cs') === b.toLocaleLowerCase('cs');
}

// Kladné modulo (v JS vrací % u záporných čísel záporný výsledek)
function mod(a, n) {
  return ((a % n) + n) % n;
}

// Krátká zpráva pod tlačítky (role="status" → čte ji i odečítač)
let statusTimer = null;
function say(text) {
  const el = document.getElementById('status');
  el.textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { el.textContent = ''; }, 5000);
}

// Během losování nelze měnit data
function guardNotDrawing() {
  if (isDrawing) { say('Počkej, až losování skončí.'); return false; }
  return true;
}

/* ===== 5. AKCE (změny dat) ===== */
function changed() {   // uložit + překreslit
  saveState();
  render();
}

// Přidá studenta; vrací true, pokud byl přidán (prázdná jména a duplicity se ignorují)
function addStudentToClass(cls, rawName) {
  const name = normalizeName(rawName);
  if (!name) return false;
  if (cls.students.some(s => sameName(s.name, name))) return false;
  cls.students.push({ id: uid(), name, out: false });
  return true;
}

function addStudent(rawName) {
  if (!guardNotDrawing()) return;
  const ok = addStudentToClass(getActiveClass(), rawName);
  if (!ok) say(normalizeName(rawName) ? 'Tento student už v seznamu je.' : 'Zadej jméno studenta.');
  changed();
}

function addMany(text) {
  if (!guardNotDrawing()) return;
  const cls = getActiveClass();
  let added = 0, skipped = 0;
  String(text).split(/\r?\n/).forEach(line => {
    if (!normalizeName(line)) return;                 // prázdný řádek
    addStudentToClass(cls, line) ? added++ : skipped++;
  });
  say(`Přidáno: ${added}, přeskočeno (duplicity): ${skipped}.`);
  changed();
}

function removeStudent(id) {
  if (!guardNotDrawing()) return;
  const cls = getActiveClass();
  cls.students = cls.students.filter(s => s.id !== id);
  if (lastResult && lastResult.studentId === id) lastResult = null;
  changed();
}

function toggleOut(id) {
  if (!guardNotDrawing()) return;
  const st = getActiveClass().students.find(s => s.id === id);
  if (st) st.out = !st.out;
  changed();
}

function excludeLast() {
  if (!guardNotDrawing() || !lastResult) return;
  const st = getActiveClass().students.find(s => s.id === lastResult.studentId);
  if (st) st.out = true;
  changed();
}

function resetDraw() {
  if (!guardNotDrawing()) return;
  if (!confirm('Opravdu vrátit všechny vyřazené a smazat historii této třídy?')) return;
  const cls = getActiveClass();
  cls.students.forEach(s => { s.out = false; });
  cls.history = [];
  lastResult = null;
  changed();
}

/* --- třídy --- */
function addClass() {
  if (!guardNotDrawing()) return;
  const name = normalizeName(prompt('Název nové třídy:', '') || '');
  if (!name) return;
  const cls = createClass(name);
  state.classes.push(cls);
  state.activeClassId = cls.id;
  lastResult = null;
  changed();
}

function renameClass() {
  if (!guardNotDrawing()) return;
  const cls = getActiveClass();
  const name = normalizeName(prompt('Nový název třídy:', cls.name) || '');
  if (!name) return;
  cls.name = name;
  changed();
}

function deleteClass() {
  if (!guardNotDrawing()) return;
  if (state.classes.length <= 1) { say('Poslední třídu nelze smazat.'); return; }
  const cls = getActiveClass();
  if (!confirm(`Opravdu smazat třídu „${cls.name}“ včetně studentů a historie?`)) return;
  state.classes = state.classes.filter(c => c.id !== cls.id);
  state.activeClassId = state.classes[0].id;
  lastResult = null;
  changed();
}

function switchClass(id) {
  if (!guardNotDrawing()) { render(); return; }
  state.activeClassId = id;
  lastResult = null;
  changed();
}

/* --- import CSV --- */
// Z textu CSV vytáhne jména: oddělovač , nebo ;, první sloupec, bez hlavičky.
function parseCsvNames(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/);   // ﻿ = BOM z Excelu
  const names = [];
  let firstLine = true;
  for (const line of lines) {
    if (!line.trim()) continue;
    let first;
    const quoted = line.match(/^\s*"([^"]*)"/);                       // "Novák, Jan";...
    if (quoted) {
      first = quoted[1];
    } else {
      const sep = line.includes(';') ? ';' : ',';
      first = line.split(sep)[0];
    }
    first = normalizeName(first);
    if (firstLine && HEADER_WORDS.includes(first.toLocaleLowerCase('cs'))) { firstLine = false; continue; }
    firstLine = false;
    if (first) names.push(first);
  }
  return names;
}

function importCsvFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => addMany(parseCsvNames(reader.result).join('\n'));
  reader.onerror = () => say('Soubor se nepodařilo přečíst.');
  reader.readAsText(file, 'utf-8');
}

/* --- nastavení --- */
function updateSetting(key, value) {
  state.settings[key] = value;
  saveState();
  render();
}

function updateQuestions(text) {       // volá se při psaní → neukládá se přes render()
  getActiveClass().questions = text.split(/\r?\n/).map(normalizeName).filter(Boolean);
  saveState();
}

/* ===== 6. VYKRESLENÍ (render) ===== */
const $ = id => document.getElementById(id);

function render() {
  const cls = getActiveClass();
  const pool = getPool(cls);

  // výběr třídy
  const select = $('class-select');
  select.innerHTML = '';
  state.classes.forEach(c => {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    select.appendChild(opt);
  });
  select.value = cls.id;

  // počty
  $('counts').textContent = `V losování: ${pool.length} / vyřazeno: ${cls.students.length - pool.length}`;

  renderStudents(cls);
  renderHistory(cls);
  renderResult();
  renderStageVisual(pool);

  // nastavení
  $('auto-exclude').checked = state.settings.autoExclude;
  $('use-questions').checked = state.settings.useQuestions;
  $('duration').value = state.settings.duration;
  $('duration-out').textContent = `${state.settings.duration} s`;
  if (document.activeElement !== $('questions-input')) $('questions-input').value = cls.questions.join('\n');

  const sound = $('sound-toggle');
  sound.setAttribute('aria-pressed', String(state.settings.sound));
  sound.textContent = state.settings.sound ? 'Zvuk: zap' : 'Zvuk: vyp';
  $('theme-toggle').textContent = effectiveTheme() === 'dark' ? 'Světlý režim' : 'Tmavý režim';

  // tlačítka
  $('draw-btn').disabled = isDrawing || pool.length === 0;
  const picked = lastResult && cls.students.find(s => s.id === lastResult.studentId);
  $('exclude-btn').disabled = isDrawing || !picked || picked.out;
  $('reset-btn').disabled = isDrawing;
  document.body.classList.toggle('drawing', isDrawing);
  applyTheme();
}

function renderStudents(cls) {
  const list = $('student-list');
  list.innerHTML = '';
  $('empty-students').hidden = cls.students.length > 0;
  cls.students.forEach(st => {
    const li = document.createElement('li');
    if (st.out) li.classList.add('out');
    if (lastResult && lastResult.studentId === st.id) li.classList.add('picked');

    // Jméno je tlačítko: klik = vyřadit / vrátit do losování
    const nameBtn = document.createElement('button');
    nameBtn.type = 'button';
    nameBtn.className = 'name-btn';
    nameBtn.dataset.action = 'toggle';
    nameBtn.dataset.id = st.id;
    nameBtn.setAttribute('aria-pressed', String(st.out));
    nameBtn.title = st.out ? 'Vrátit do losování' : 'Vyřadit z losování';
    nameBtn.textContent = st.name;                    // textContent = bezpečné (žádné HTML)

    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'remove-btn';
    rm.dataset.action = 'remove';
    rm.dataset.id = st.id;
    rm.setAttribute('aria-label', `Odebrat studenta ${st.name}`);
    rm.textContent = '×';

    li.append(nameBtn, rm);
    list.appendChild(li);
  });
}

function renderHistory(cls) {
  const list = $('history-list');
  list.innerHTML = '';
  $('history-empty').hidden = cls.history.length > 0;
  // nejnovější nahoře
  [...cls.history].reverse().forEach(h => {
    const li = document.createElement('li');
    const n = document.createElement('span');   n.className = 'h-n';    n.textContent = `#${h.n}`;
    const name = document.createElement('span'); name.className = 'h-name'; name.textContent = h.name;
    const time = document.createElement('time'); time.textContent = formatTime(h.time);
    li.append(n, name, time);
    if (h.question) {
      const q = document.createElement('span'); q.className = 'h-q'; q.textContent = h.question;
      li.appendChild(q);
    }
    list.appendChild(li);
  });
}

function formatTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '' : d.toLocaleTimeString('cs-CZ');
}

function renderResult() {
  const label = $('result-label'), name = $('result-name'), q = $('result-question');
  name.classList.remove('reveal');
  $('result').setAttribute('aria-busy', String(isDrawing));
  if (isDrawing) {
    label.textContent = '';
    name.textContent = 'Losuje se…';
    q.textContent = '';
  } else if (lastResult) {
    label.textContent = 'Vylosován(a):';
    name.textContent = lastResult.name;
    q.textContent = lastResult.question ? `Otázka: ${lastResult.question}` : '';
  } else {
    label.textContent = '';
    name.textContent = getPool(getActiveClass()).length ? 'Připraveno' : 'Žádný student k losování';
    q.textContent = '';
  }
}

/* ===== 7. LOSOVÁNÍ (draw) ===== */
function startDraw() {
  if (isDrawing) return;                                   // tlačítko je během animace zablokované
  const cls = getActiveClass();
  const pool = getPool(cls);
  if (pool.length === 0) { say('Není koho losovat – všichni jsou vyřazeni.'); return; }

  // Výsledek se rozhodne HNED na začátku, animace se k němu jen "dotočí".
  const winnerIndex = randomIndex(pool.length);
  const winner = pool[winnerIndex];
  const question = state.settings.useQuestions && cls.questions.length
    ? cls.questions[randomIndex(cls.questions.length)] : '';

  isDrawing = true;
  lastResult = null;
  render();
  unlockAudio();                                           // zvuk smí začít až po kliknutí uživatele

  runAnimation(pool, winnerIndex, state.settings.duration, () => {
    finishDraw(cls, winner, question);
  });
}

function finishDraw(cls, winner, question) {
  cls.history.push({
    n: cls.history.length + 1,
    name: winner.name,
    question,
    time: new Date().toISOString()
  });
  lastResult = { studentId: winner.id, name: winner.name, question };
  if (state.settings.autoExclude) winner.out = true;       // automatické vyřazení
  isDrawing = false;
  saveState();
  render();
  $('result-name').classList.add('reveal');
  playGong();
}

/* (ANIMATION:START) ===== 8. ANIMACE – KOLO ŠTĚSTÍ ===== */
const WHEEL_COLORS = ['#ffd7b5', '#fde68a', '#bfe3c0', '#bcd9f7', '#e4c9f2'];  // pastelové výseče
let wheelRotation = 0;        // aktuální natočení kola ve stupních (0–360)
let wheelSignature = '';      // podle čeho poznáme, že se změnil seznam výsečí

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function wheelColor(i, n) {
  // poslední výseč nesmí mít stejnou barvu jako první (sousedí spolu)
  if (i === n - 1 && n > 1 && i % WHEEL_COLORS.length === 0) return WHEEL_COLORS[2];
  return WHEEL_COLORS[i % WHEEL_COLORS.length];
}

// Postaví kolo: pozadí = conic-gradient (barevné výseče), nad tím jména.
function renderStageVisual(pool) {
  const wheel = $('wheel');
  const signature = pool.map(s => s.id).join('|');
  if (signature === wheelSignature) return;               // nic se nezměnilo → kolo nechat být
  wheelSignature = signature;
  wheelRotation = 0;
  wheel.style.transform = 'rotate(0deg)';
  wheel.innerHTML = '';

  const n = pool.length;
  if (n === 0) { wheel.style.background = 'var(--border)'; return; }

  const seg = 360 / n;                                    // úhel jedné výseče
  const stops = pool.map((_, i) => `${wheelColor(i, n)} ${i * seg}deg ${(i + 1) * seg}deg`);
  wheel.style.background = `conic-gradient(${stops.join(', ')})`;

  if (n <= 30) {                                          // u velkého počtu by se jména slila
    const fontSize = Math.max(0.6, Math.min(1.05, 7 / n + 0.5));
    pool.forEach((st, i) => {
      const label = document.createElement('div');
      label.className = 'wheel-label';
      // 0° v conic-gradient je nahoře, štítek je původně vodorovně (=90°) → odečteme 90
      label.style.transform = `rotate(${(i + 0.5) * seg - 90}deg)`;
      label.style.fontSize = `${fontSize}rem`;
      const span = document.createElement('span');
      span.textContent = st.name;
      label.appendChild(span);
      wheel.appendChild(label);
    });
  }
}

/**
 * Roztočí kolo tak, aby šipka nahoře skončila na výseči vítěze.
 * Úhel výseče i (od vrcholu po směru hodin): střed = (i + 0.5) * seg.
 * Kolo otočené o R stupňů má tento střed na úhlu (střed + R); chceme, aby to
 * bylo 0° (nahoře) → R ≡ -střed (mod 360). K tomu přidáme pár celých otáček.
 */
function runAnimation(pool, winnerIndex, seconds, onDone) {
  const wheel = $('wheel');
  const n = pool.length;
  const seg = 360 / n;
  const jitter = (randomFloat() - 0.5) * seg * 0.7;       // šipka nemíří vždy přesně doprostřed výseče
  const center = (winnerIndex + 0.5) * seg + jitter;

  const start = wheelRotation;
  const delta = mod(-center - start, 360) + (3 + seconds) * 360;   // delší animace = víc otáček
  const target = start + delta;

  if (prefersReducedMotion()) {                           // bez animace
    wheelRotation = mod(target, 360);
    wheel.style.transform = `rotate(${wheelRotation}deg)`;
    setTimeout(onDone, 0);
    return;
  }

  const t0 = performance.now();
  const duration = seconds * 1000;
  let lastSeg = -1, lastTick = 0;

  function frame(now) {
    const t = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - t, 3);                 // easeOutCubic: rychle → pomalu
    const rot = start + delta * eased;
    wheel.style.transform = `rotate(${rot}deg)`;

    // Tikání: pokaždé, když pod šipku najede další výseč
    const segUnderPointer = Math.floor(mod(-rot, 360) / seg);
    if (segUnderPointer !== lastSeg) {
      lastSeg = segUnderPointer;
      if (now - lastTick > 45) { playTick(); lastTick = now; }  // omezení, ať to nehrká
    }

    if (t < 1) {
      requestAnimationFrame(frame);
    } else {
      wheelRotation = mod(target, 360);
      wheel.style.transform = `rotate(${wheelRotation}deg)`;
      onDone();
    }
  }
  requestAnimationFrame(frame);
}
/* (ANIMATION:END) */

/* ===== 9. ZVUK (Web Audio API) – žádné zvukové soubory, tóny se generují ===== */
let audioCtx = null;

function unlockAudio() {          // AudioContext musí vzniknout po gestu uživatele
  if (!state.settings.sound) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch (err) { audioCtx = null; }
}

// Jeden krátký tón: frekvence, typ vlny, hlasitost, délka (s), zpoždění (s)
function beep(freq, type, volume, length, delay = 0) {
  const t = audioCtx.currentTime + delay;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);   // plynulé doznění
  osc.connect(gain).connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

function playTick() {
  if (!state.settings.sound || !audioCtx) return;
  try { beep(1400, 'square', 0.04, 0.04); } catch (err) { /* zvuk není kritický */ }
}

function playGong() {             // několik harmonických tónů s dlouhým doznívaním
  if (!state.settings.sound || !audioCtx) return;
  try {
    [[196, 0.25, 2.2], [196 * 2.76, 0.12, 1.6], [196 * 5.4, 0.06, 1.0]]
      .forEach(([f, v, len]) => beep(f, 'sine', v, len));
  } catch (err) { /* zvuk není kritický */ }
}

/* ===== 10. CELÁ OBRAZOVKA, MOTIV, UDÁLOSTI, START ===== */
function effectiveTheme() {
  if (state.settings.theme) return state.settings.theme;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme() {
  document.documentElement.dataset.theme = effectiveTheme();
}

function toggleTheme() {
  updateSetting('theme', effectiveTheme() === 'dark' ? 'light' : 'dark');   // uloží volbu
}

function toggleFullscreen() {
  const on = !document.body.classList.contains('fs');
  document.body.classList.toggle('fs', on);
  try {
    if (on && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (!on && document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  } catch (err) { /* API nemusí být povoleno – režim funguje i bez něj */ }
}

function bindEvents() {
  $('add-form').addEventListener('submit', e => {
    e.preventDefault();
    addStudent($('add-input').value);
    $('add-input').value = '';
    $('add-input').focus();
  });
  $('bulk-add').addEventListener('click', () => { addMany($('bulk-input').value); $('bulk-input').value = ''; });
  $('csv-input').addEventListener('change', e => { importCsvFile(e.target.files[0]); e.target.value = ''; });

  // Jedna obsluha pro celý seznam (event delegation)
  $('student-list').addEventListener('click', e => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'remove') removeStudent(btn.dataset.id);
    if (btn.dataset.action === 'toggle') toggleOut(btn.dataset.id);
  });

  $('draw-btn').addEventListener('click', startDraw);
  $('exclude-btn').addEventListener('click', excludeLast);
  $('reset-btn').addEventListener('click', resetDraw);

  $('class-select').addEventListener('change', e => switchClass(e.target.value));
  $('class-add').addEventListener('click', addClass);
  $('class-rename').addEventListener('click', renameClass);
  $('class-delete').addEventListener('click', deleteClass);

  $('auto-exclude').addEventListener('change', e => updateSetting('autoExclude', e.target.checked));
  $('use-questions').addEventListener('change', e => updateSetting('useQuestions', e.target.checked));
  $('duration').addEventListener('input', e => updateSetting('duration', Number(e.target.value)));
  $('questions-input').addEventListener('input', e => updateQuestions(e.target.value));

  $('sound-toggle').addEventListener('click', () => updateSetting('sound', !state.settings.sound));
  $('theme-toggle').addEventListener('click', toggleTheme);
  $('fs-toggle').addEventListener('click', toggleFullscreen);
  $('fs-exit').addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) document.body.classList.remove('fs');   // ukončení klávesou Esc
  });

  // Klávesové zkratky: mezerník = losovat, F = celá obrazovka
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
    if (typing) return;
    if (e.code === 'Space' && tag !== 'BUTTON') { e.preventDefault(); startDraw(); }   // na tlačítku mezerník řeší prohlížeč
    else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  });
}

function init() {
  state = loadState();
  bindEvents();
  render();
}

init();
