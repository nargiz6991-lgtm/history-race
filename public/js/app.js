/**
 * HISTORY RACE – client application (teacher + student interfaces).
 */
import { CARS, carThumb, carName, loadCustomModels } from './cars.js';
import { RaceScene } from './race3d.js';
import { Showroom } from './showroom.js';
import * as SND from './audio.js';
import { Fireworks, confetti } from './fx.js';

/* ================================================================ utils */
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LETTERS = ['A', 'B', 'C', 'D'];
function fmtDate(t) {
  const d = new Date(t), z = (n) => String(n).padStart(2, '0');
  return `${z(d.getDate())}.${z(d.getMonth() + 1)}.${d.getFullYear()}, ${z(d.getHours())}:${z(d.getMinutes())}`;
}
const GRADES = ['5', '6', '7', '7(12)', '8', '9', '10', '11'];   // '7(12)' = 7th grade of the 12-year school
const LAPS = [1, 2, 3, 5];
const DIFF_NAMES = { easy: 'Жеңил', medium: 'Орто', hard: 'Оор' };
function fmtTime(ms) {
  ms = Math.max(0, ms | 0);
  const m = Math.floor(ms / 60000), s = ((ms % 60000) / 1000).toFixed(1);
  return m ? `${m}:${s.padStart(4, '0')}` : `${s} с`;
}
function toast(msg, type = '') {
  const t = document.createElement('div'); t.className = 'toast ' + type; t.textContent = msg;
  $('#toast').appendChild(t); setTimeout(() => t.remove(), 3500);
}
function store(key, val) { if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val)); }
function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function clientId() {
  let id = localStorage.getItem('hr_cid');
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, ''); localStorage.setItem('hr_cid', id); }
  return id;
}
function thumb(p) { return carThumb(p.carId, p.color); }

/* ================================================================ network */
const socket = io({ transports: ['websocket', 'polling'] });
let clockOffset = 0;
const now = () => Date.now() + clockOffset;
function call(ev, data) {
  return new Promise((res) => socket.timeout(10000).emit(ev, data, (err, r) => res(err ? { ok: false, error: 'Сервер жооп бербей жатат' } : r)));
}
async function syncClock() {
  let best = null;
  for (let i = 0; i < 3; i++) {
    const t0 = Date.now(); const r = await call('time:sync', {}); const t1 = Date.now();
    if (r && r.now && (!best || t1 - t0 < best.rtt)) best = { rtt: t1 - t0, off: r.now - (t0 + t1) / 2 };
  }
  if (best) clockOffset = best.off;
}

/* ================================================================ state */
const S = {
  role: null,            // 'teacher' | 'student'
  screen: null,
  state: null,           // public game state from server
  standings: [],
  config: { pinRequired: false },
  teacher: { code: null, token: null, settings: { grade: '7', topic: '', laps: 3, speed: 'normal', difficulty: 'medium', autoNext: false }, questions: [], loadedSetId: null },
  student: { code: null, name: '', carId: 0, color: CARS[0].colors[0], playerId: null, joined: false, myAnswer: null },
  results: null,
  resultsShownFor: null,
};

/* ================================================================ screens & 3D lifecycle */
let bgScene = null, raceScene = null, playScene = null, showroom = null;
const BG_SCREENS = ['s-home', 's-rules', 's-history', 's-join', 's-setup'];
function show(id) {
  if (S.screen === id) return;
  S.screen = id;
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  const bg = BG_SCREENS.includes(id);
  $('#bg3d').style.display = bg ? '' : 'none';
  if (bg) {
    if (!bgScene) bgScene = new RaceScene($('#bg3d'), { quality: 'low', demo: true, labels: false });
    bgScene.setRunning(true);
  } else if (bgScene) bgScene.setRunning(false);
  if (raceScene) raceScene.setRunning(id === 's-race');
  if (playScene) playScene.setRunning(id === 's-play');
  if (showroom) showroom.renderer.setAnimationLoop(id === 's-garage' ? () => showroom._frame() : null);
  if (id !== 's-race') SND.stopEngine();
  if (id !== 's-results' && fireworks) fireworks.stop();
  window.scrollTo(0, 0);
}

/* ================================================================ sound buttons */
function refreshSoundIcons() { $$('[data-sound]').forEach((b) => (b.textContent = SND.soundOn() ? '🔊' : '🔇')); }
document.addEventListener('click', (e) => {
  SND.unlockAudio();
  const sb = e.target.closest('[data-sound]');
  if (sb) { SND.toggleSound(); refreshSoundIcons(); }
  if (e.target.closest('[data-home]')) goHome();
  if (e.target.closest('[data-close]')) e.target.closest('.modal').classList.add('hidden');
}, true);
refreshSoundIcons();

/* ================================================================ prompt modal */
function promptModal(title, text, value = '', type = 'text') {
  return new Promise((resolve) => {
    $('#prompt-title').textContent = title; $('#prompt-text').textContent = text;
    const inp = $('#prompt-input'); inp.type = type; inp.value = value;
    $('#m-prompt').classList.remove('hidden'); setTimeout(() => inp.focus(), 50);
    const done = (v) => { $('#m-prompt').classList.add('hidden'); $('#prompt-form').onsubmit = null; $('#prompt-cancel').onclick = null; resolve(v); };
    $('#prompt-form').onsubmit = (e) => { e.preventDefault(); done(inp.value); };
    $('#prompt-cancel').onclick = () => done(null);
  });
}

/* ================================================================ HOME */
function goHome() {
  show('s-home');
  renderResume();
}
function renderResume() {
  const box = $('#resume'); box.innerHTML = '';
  const t = load('hr_teacher'), st = load('hr_student');
  if (t && t.code) {
    const b = document.createElement('button'); b.className = 'btn btn-ghost'; b.textContent = `↩ Мугалим: оюнду улантуу (${t.code})`;
    b.onclick = () => resumeTeacher(t, true); box.appendChild(b);
  }
  if (st && st.code) {
    const b = document.createElement('button'); b.className = 'btn btn-ghost'; b.textContent = `↩ Окуучу: оюнга кайтуу (${st.code})`;
    b.onclick = () => joinGame(st, true); box.appendChild(b);
  }
  box.classList.toggle('hidden', !box.children.length);
}
$('#h-teacher').onclick = () => createGame();
$('#h-student').onclick = () => openJoin();
$('#h-rules').onclick = () => show('s-rules');
$('#h-history').onclick = () => openHistory();

/* ================================================================ HISTORY (stored results) */
async function openHistory() {
  show('s-history');
  const list = $('#hist-list'); list.innerHTML = '<div class="loader"></div>';
  try {
    const rows = await (await fetch('/api/results')).json();
    if (!rows.length) { list.innerHTML = '<div class="card muted center">Азырынча сакталган натыйжалар жок.</div>'; return; }
    list.innerHTML = '';
    for (const r of rows) {
      const d = document.createElement('div'); d.className = 'card hist-item';
      d.innerHTML = `<div><b>${esc(r.topic || 'Тарых жарышы')}</b><div class="muted small">${r.grade}-класс · ${fmtDate(r.date)} · ${r.count} окуучу · ${r.qTotal} суроо</div></div><div>🏆 ${esc(r.winner)}</div>`;
      d.onclick = async () => {
        const full = await (await fetch('/api/results/' + r.id)).json();
        renderResults({ ...full, mode: 'archive' });
      };
      list.appendChild(d);
    }
  } catch { list.innerHTML = '<div class="card">Жүктөө катасы</div>'; }
}

/* ================================================================ TEACHER */
async function createGame() {
  let pin = '';
  if (S.config.pinRequired) {
    pin = await promptModal('Мугалимдин PIN коду', 'Оюн түзүү үчүн мектептин PIN кодун киргизиңиз.', '', 'password');
    if (pin === null) return;
  }
  const r = await call('teacher:create', { pin });
  if (!r.ok) return toast(r.error, 'err');
  const prev = S.teacher;
  S.role = 'teacher';
  S.teacher = { code: r.code, token: r.token, settings: { ...prev.settings }, questions: prev.questions.slice(), loadedSetId: prev.loadedSetId };
  S.state = r.game; S.standings = []; S.resultsShownFor = null;
  store('hr_teacher', { code: r.code, token: r.token });
  store('hr_student', null);
  renderSetup();
  show('s-setup');
  if (S.teacher.questions.length || S.teacher.settings.topic) syncTeacher(true);
}

async function resumeTeacher(saved, interactive) {
  const r = await call('teacher:resume', { code: saved.code, token: saved.token });
  if (!r.ok) {
    if (interactive) { toast('Оюн табылган жок (сервер кайра башталган болушу мүмкүн).', 'err'); store('hr_teacher', null); renderResume(); }
    return false;
  }
  S.role = 'teacher';
  S.teacher.code = saved.code; S.teacher.token = saved.token;
  S.teacher.settings = { ...r.game.settingsFull };
  S.teacher.questions = r.game.questions;
  S.standings = r.standings || [];
  if (interactive) { S.screen = null; renderSetup(); }
  onState(r.game);
  onStandings(S.standings);
  return true;
}
const tAuth = () => ({ code: S.teacher.code, token: S.teacher.token });

let syncTimer = null;
function syncTeacher(now) {
  clearTimeout(syncTimer);
  const run = async () => {
    if (S.role !== 'teacher' || !S.state || !['lobby', 'finished'].includes(S.state.phase)) return { ok: true };
    const r = await call('teacher:update', { ...tAuth(), settings: S.teacher.settings, questions: S.teacher.questions });
    if (!r.ok) toast(r.error, 'err');
    return r;
  };
  if (now) return run();
  syncTimer = setTimeout(run, 350);
  return null;
}

function renderSetup() {
  const T = S.teacher, st = T.settings;
  $('#game-code').textContent = T.code;
  const url = `${location.origin}/?code=${T.code}`;
  $('#join-url').textContent = url;
  $('#qr').src = '/api/qr?text=' + encodeURIComponent(url);
  // grade
  $('#set-grade').innerHTML = GRADES.map((g) => `<button data-v="${g}" class="${String(st.grade) === g ? 'on' : ''}">${g}-класс</button>`).join('');
  $('#set-laps').innerHTML = LAPS.map((l) => `<button data-v="${l}" class="${st.laps === l ? 'on' : ''}">${l}</button>`).join('');
  $$('#set-speed button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.speed));
  $$('#set-diff button').forEach((b) => b.classList.toggle('on', b.dataset.v === st.difficulty));
  $('#set-topic').value = st.topic || '';
  $('#set-auto').checked = !!st.autoNext;
  renderQuestions();
  renderLobby();
}
function chipHandler(sel, key, num) {
  $(sel).addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    S.teacher.settings[key] = num ? Number(b.dataset.v) : b.dataset.v;
    $$(sel + ' button').forEach((x) => x.classList.toggle('on', x === b));
    SND.clickSound(); syncTeacher();
  });
}
chipHandler('#set-grade', 'grade', false);
chipHandler('#set-laps', 'laps', true);
chipHandler('#set-speed', 'speed', false);
chipHandler('#set-diff', 'difficulty', false);
$('#set-topic').addEventListener('input', (e) => { S.teacher.settings.topic = e.target.value; syncTeacher(); });
$('#set-auto').addEventListener('change', (e) => { S.teacher.settings.autoNext = e.target.checked; syncTeacher(); });
$('#setup-home').onclick = () => goHome();
$('#copy-url').onclick = async () => {
  try { await navigator.clipboard.writeText($('#join-url').textContent); toast('Шилтеме көчүрүлдү', 'ok'); } catch { toast('Көчүрүү мүмкүн болгон жок', 'err'); }
};

function renderQuestions() {
  const qs = S.teacher.questions;
  $('#q-count').textContent = qs.length;
  const list = $('#q-list');
  if (!qs.length) { list.innerHTML = '<p class="muted">Суроолор жок. «＋ Суроо кошуу» же «📚 Суроолор банкы» баскычын басыңыз.</p>'; updateStartHint(); return; }
  list.innerHTML = qs.map((q, i) => `
    <div class="q-item">
      <div class="q-top">
        <span class="q-num">${i + 1}</span>
        <span class="q-text">${esc(q.text)}</span>
        <span class="q-acts">
          <button class="icon-btn" data-act="up" data-i="${i}" title="Жогору" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="icon-btn" data-act="down" data-i="${i}" title="Төмөн" ${i === qs.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="icon-btn" data-act="edit" data-i="${i}" title="Оңдоо">✎</button>
          <button class="icon-btn" data-act="del" data-i="${i}" title="Өчүрүү">🗑</button>
        </span>
      </div>
      <ol type="A">${q.options.map((o, k) => `<li class="${k === q.correct ? 'correct' : ''}">${esc(o)}${k === q.correct ? ' ✔' : ''}</li>`).join('')}</ol>
      ${q.time ? `<div class="q-time">⏱ ${q.time} сек</div>` : ''}
    </div>`).join('');
  updateStartHint();
}
$('#q-list').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  const i = Number(b.dataset.i), qs = S.teacher.questions;
  if (b.dataset.act === 'edit') return openQuestionForm(i);
  if (b.dataset.act === 'del') { if (!confirm('Бул суроону өчүрөсүзбү?')) return; qs.splice(i, 1); }
  if (b.dataset.act === 'up' && i > 0) [qs[i - 1], qs[i]] = [qs[i], qs[i - 1]];
  if (b.dataset.act === 'down' && i < qs.length - 1) [qs[i + 1], qs[i]] = [qs[i], qs[i + 1]];
  renderQuestions(); syncTeacher();
});

// question editor
let editIndex = -1;
$('#qf-opts').innerHTML = LETTERS.map((L, k) => `
  <label class="qf-opt"><input type="radio" name="qf-correct" value="${k}" ${k === 0 ? 'checked' : ''}>
  <span class="letter o${L}">${L}</span><input class="inp" id="qf-o${k}" maxlength="160" required placeholder="${L} жообу"></label>`).join('');
function openQuestionForm(i) {
  editIndex = i;
  const q = i >= 0 ? S.teacher.questions[i] : { text: '', options: ['', '', '', ''], correct: 0, time: 0 };
  $('#qf-title').textContent = i >= 0 ? `Суроону оңдоо (${i + 1})` : 'Жаңы суроо';
  $('#qf-text').value = q.text;
  q.options.forEach((o, k) => ($('#qf-o' + k).value = o));
  $$('input[name=qf-correct]').forEach((r) => (r.checked = Number(r.value) === q.correct));
  $('#qf-time').value = String(q.time || 0);
  $('#m-question').classList.remove('hidden');
  setTimeout(() => $('#qf-text').focus(), 50);
}
$('#q-add').onclick = () => openQuestionForm(-1);
$('#qf').onsubmit = (e) => {
  e.preventDefault();
  const q = {
    text: $('#qf-text').value.trim(),
    options: [0, 1, 2, 3].map((k) => $('#qf-o' + k).value.trim()),
    correct: Number($('input[name=qf-correct]:checked').value),
    time: Number($('#qf-time').value) || 0,
  };
  if (!q.text || q.options.some((o) => !o)) return toast('Суроону жана 4 жоопту толтуруңуз', 'err');
  if (new Set(q.options.map((o) => o.toLowerCase())).size < 4) return toast('Жооп варианттары ар башка болушу керек', 'err');
  if (editIndex >= 0) S.teacher.questions[editIndex] = q; else S.teacher.questions.push(q);
  $('#m-question').classList.add('hidden');
  renderQuestions(); syncTeacher();
  toast(editIndex >= 0 ? 'Суроо жаңыртылды' : 'Суроо кошулду', 'ok');
};

// question bank
let bankSets = [];
$('#bank-grade').innerHTML += GRADES.map((g) => `<option value="${g}">${g}-класс</option>`).join('');
$('#q-bank').onclick = async () => {
  $('#m-bank').classList.remove('hidden');
  $('#bank-list').innerHTML = '<div class="loader"></div>';
  const r = await call('bank:list', tAuth());
  if (!r.ok) { $('#bank-list').innerHTML = ''; return toast(r.error, 'err'); }
  bankSets = r.sets; renderBank();
};
$('#bank-grade').onchange = renderBank;
$('#bank-search').oninput = renderBank;
function renderBank() {
  const g = $('#bank-grade').value, q = $('#bank-search').value.trim().toLowerCase();
  const rows = bankSets.filter((s) => (!g || String(s.grade) === g) && (!q || (s.title + ' ' + s.topic).toLowerCase().includes(q)));
  $('#bank-list').innerHTML = rows.length ? rows.map((s) => `
    <div class="bank-item">
      <div><b>${esc(s.title)}</b><div class="meta">${s.grade ? s.grade + '-класс · ' : ''}${esc(s.topic || '')} · ${s.count} суроо</div></div>
      <div class="btn-row">
        <button class="btn btn-small btn-cyan" data-b="append" data-id="${s.id}">＋ Кошуу</button>
        <button class="btn btn-small btn-green" data-b="replace" data-id="${s.id}">⇄ Алмаштыруу</button>
        <button class="btn btn-small btn-ghost" data-b="del" data-id="${s.id}">🗑</button>
      </div>
    </div>`).join('') : '<p class="muted">Табылган жок.</p>';
}
$('#bank-list').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-b]'); if (!b) return;
  const id = b.dataset.id;
  if (b.dataset.b === 'del') {
    if (!confirm('Бул топтомду банктан биротоло өчүрөсүзбү?')) return;
    const r = await call('bank:delete', { ...tAuth(), id });
    if (!r.ok) return toast(r.error, 'err');
    bankSets = bankSets.filter((s) => s.id !== id); renderBank(); return;
  }
  const r = await call('bank:get', { ...tAuth(), id });
  if (!r.ok) return toast(r.error, 'err');
  const set = r.set;
  if (b.dataset.b === 'replace') {
    S.teacher.questions = set.questions.map((q) => ({ ...q }));
    S.teacher.loadedSetId = set.id;
    if (set.topic) S.teacher.settings.topic = set.topic;
    if (set.grade) S.teacher.settings.grade = String(set.grade);
  } else {
    S.teacher.questions.push(...set.questions.map((q) => ({ ...q })));
    if (!S.teacher.settings.topic && set.topic) S.teacher.settings.topic = set.topic;
  }
  $('#m-bank').classList.add('hidden');
  renderSetup(); syncTeacher();
  toast(`${set.questions.length} суроо жүктөлдү`, 'ok');
});
$('#q-save-bank').onclick = async () => {
  const T = S.teacher;
  if (!T.questions.length) return toast('Алгач суроолорду кошуңуз', 'err');
  const title = await promptModal('Суроолор банкына сактоо', 'Топтомдун аталышын жазыңыз. Кийинки оюндарда кайра колдоно аласыз.', T.settings.topic || 'Тарых суроолору');
  if (!title) return;
  let id = null;
  if (T.loadedSetId && confirm('Жүктөлгөн топтомду жаңыртасызбы? («Жокко чыгаруу» – жаңы топтом катары сактоо)')) id = T.loadedSetId;
  const r = await call('bank:save', { ...tAuth(), set: { id, title, grade: T.settings.grade, topic: T.settings.topic, questions: T.questions } });
  if (!r.ok) return toast(r.error, 'err');
  T.loadedSetId = r.id;
  toast('Суроолор банкка сакталды', 'ok');
};

function renderLobby() {
  const box = $('#lobby-players'), list = S.standings;
  $('#lobby-count').textContent = list.length;
  if (!list.length) box.innerHTML = '<p class="muted">Окуучулар кодду киргизип кошулушун күтүңүз…</p>';
  else box.innerHTML = list.map((p) => `<div class="lp ${p.connected ? '' : 'off'}" title="${esc(carName(p.carId))}">
      <img src="${thumb(p)}" alt=""><span>${esc(p.name)}</span><button class="kick" data-kick="${p.id}" title="Чыгаруу">✕</button></div>`).join('');
  updateStartHint();
}
document.addEventListener('click', async (e) => {
  const k = e.target.closest('[data-kick]'); if (!k || S.role !== 'teacher') return;
  const p = S.standings.find((x) => x.id === k.dataset.kick);
  if (!confirm(`«${p ? p.name : ''}» оюндан чыгарылсынбы?`)) return;
  const r = await call('teacher:kick', { ...tAuth(), playerId: k.dataset.kick });
  if (!r.ok) toast(r.error, 'err');
});
function updateStartHint() {
  const q = S.teacher.questions.length, p = S.standings.length;
  $('#btn-start').disabled = !q || !p;
  $('#start-hint').textContent = !q ? 'Жарышты баштоо үчүн жок дегенде 1 суроо кошуңуз.' : !p ? 'Жок дегенде 1 окуучу кошулушу керек.' : `${p} окуучу · ${q} суроо · ${S.teacher.settings.laps} айлампа`;
}
$('#btn-start').onclick = async () => {
  SND.unlockAudio();
  const s = await syncTeacher(true);
  if (s && !s.ok) return;
  const r = await call('teacher:start', tAuth());
  if (!r.ok) toast(r.error, 'err');
};

/* ---------------- teacher race screen ---------------- */
function ensureRaceScene() {
  if (!raceScene) {
    raceScene = new RaceScene($('#race-view'), { quality: 'high' });
    $('#speedo').innerHTML = speedoSVG();
    raceScene.onFrame(() => {
      const kmh = Math.min(360, raceScene.leaderSpeed() * 3.6 * 0.9);
      updateSpeedo($('#speedo'), kmh);
    });
  }
  raceScene.setLaps(S.state.settings.laps);
  raceScene.setSpeed(S.state.settings.speed);
}
function enterRace() {
  ensureRaceScene();
  show('s-race');
  $('#hud-code').textContent = S.state.code;
  $('#hud-topic').textContent = `${S.state.settings.grade}-класс · ${S.state.settings.topic || 'Тарых'}`;
  SND.startEngine();
  renderRaceStandings();
}
function renderRaceStandings() {
  if (!raceScene) return;
  const top = S.standings.slice(0, 5);
  raceScene.setRacers(top.map((p) => ({ ...p })));
  renderTop5($('#top5'), top);
  renderDrawer();
  $('#rc-pcount').textContent = S.standings.length;
  const laps = S.state ? S.state.settings.laps : 1;
  const lead = top[0] ? top[0].progress : 0;
  $('#hud-lap').textContent = `Айлампа ${Math.min(laps, Math.floor((lead / 100) * laps + 1e-6) + 1)}/${laps}`;
}
const t5Els = new Map();
function renderTop5(box, top) {
  const ids = new Set(top.map((p) => p.id));
  for (const [id, el] of t5Els) if (!ids.has(id)) { el.remove(); t5Els.delete(id); }
  top.forEach((p, i) => {
    let el = t5Els.get(p.id);
    if (!el) { el = document.createElement('div'); el.className = 't5'; box.appendChild(el); t5Els.set(p.id, el); el.style.transform = `translateY(calc(${5} * (var(--row) + 8px)))`; void el.offsetWidth; }
    el.className = `t5 p${i + 1}`;
    el.style.transform = `translateY(calc(${i} * (var(--row) + 8px)))`;
    el.innerHTML = `<span class="medal">${i + 1}</span><img src="${thumb(p)}" alt="">
      <div class="info"><b>${esc(p.name)}</b><small>${esc(carName(p.carId))}</small><div class="bar"><i style="width:${p.progress}%"></i></div></div>
      <div class="nums">${Math.round(p.progress)}%<small>✓ ${p.correct}</small></div>`;
  });
}
function flashTop5(id, ok) {
  const el = t5Els.get(id); if (!el) return;
  el.classList.remove('boost', 'miss'); void el.offsetWidth; el.classList.add(ok ? 'boost' : 'miss');
  setTimeout(() => el.classList.remove('boost', 'miss'), 1200);
}
function renderDrawer() {
  if (!$('#drawer').classList.contains('open')) return;
  const answering = S.state && S.state.phase === 'question';
  $('#drawer-list').innerHTML = S.standings.map((p) => `
    <div class="dl ${p.connected ? '' : 'off'}">
      <span class="r">${p.rank}</span><img src="${thumb(p)}" alt="">
      <span class="n"><b><i class="dot"></i>${esc(p.name)}</b><small>${esc(carName(p.carId))} · ✓${p.correct} ✗${p.incorrect} · ${p.score} упай</small></span>
      <span class="ans" title="Жооп берди">${answering ? (p.answered ? '✅' : '⏳') : ''}</span>
      <button class="kick" data-kick="${p.id}" title="Чыгаруу">✕</button>
    </div>`).join('') || '<p class="muted">Окуучулар жок</p>';
}
$('#rc-players').onclick = () => { $('#drawer').classList.add('open'); renderDrawer(); };
$('#drawer-close').onclick = () => $('#drawer').classList.remove('open');
$('#rc-next').onclick = async () => { const r = await call('teacher:next', tAuth()); if (!r.ok) toast(r.error, 'err'); };
$('#rc-pause').onclick = async () => { const r = await call('teacher:pause', tAuth()); if (!r.ok) toast(r.error, 'err'); };
$('#rc-finish').onclick = async () => {
  if (!confirm('Жарышты азыр аяктайсызбы? Жыйынтыктар чыгарылат.')) return;
  const r = await call('teacher:finish', tAuth()); if (!r.ok) toast(r.error, 'err');
};
$('#rc-q').onclick = () => $('#race-q').classList.toggle('hidden');
$('#rc-cam').onclick = () => {
  const m = raceScene.cycleCamera();
  toast('Камера: ' + ({ auto: 'Автоматтык', chase: 'Артынан', tv: 'Телеэфир', overview: 'Үстүнөн' }[m]));
};
$('#rc-full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {});
};

function updateRaceHUD() {
  const st = S.state; if (!st || S.role !== 'teacher') return;
  $('#hud-q').textContent = st.qIndex >= 0 ? `Суроо ${Math.min(st.qIndex + 1, st.qTotal)}/${st.qTotal}` : 'Старт';
  $('#hud-ans').textContent = (st.phase === 'question' || st.phase === 'reveal') ? `${st.answeredCount}/${st.playerCount} жооп` : `${st.playerCount} окуучу`;
  const next = $('#rc-next'), pause = $('#rc-pause');
  next.disabled = !['question', 'reveal'].includes(st.phase);
  if (st.phase === 'question') next.textContent = '✔ Жоопту ачуу';
  else if (st.phase === 'reveal') next.textContent = st.qIndex + 1 >= st.qTotal ? '🏁 Жыйынтык' : '⏭ Кийинки суроо';
  else next.textContent = '⏭ Кийинки';
  pause.disabled = st.phase !== 'question';
  pause.textContent = st.paused ? '▶ Улантуу' : '⏸ Тыныгуу';
  // question card on projector
  const rq = $('#race-q');
  if (st.question) {
    $('#rq-text').textContent = st.question.text;
    $('#rq-opts').innerHTML = st.question.options.map((o, k) => {
      const cls = st.phase === 'reveal' ? (k === st.correctIndex ? 'right' : 'dim') : '';
      return `<div class="rq-opt o${LETTERS[k]} ${cls}"><b>${LETTERS[k]}</b>${esc(o)}</div>`;
    }).join('');
    if (S._lastQ !== st.qIndex) { rq.classList.remove('hidden'); S._lastQ = st.qIndex; }
  } else rq.classList.add('hidden');
  const banner = $('#race-banner');
  if (st.paused) { banner.className = 'banner'; banner.textContent = '⏸ ТЫНЫГУУ'; }
  else if (!banner.classList.contains('finish')) banner.classList.add('hidden');
  renderDrawer();
}

/* speedometer */
function speedoSVG() {
  let ticks = '';
  for (let v = 0; v <= 360; v += 20) {
    const a = (-120 + (v / 360) * 240) * Math.PI / 180, big = v % 40 === 0;
    const r1 = big ? 70 : 75, r2 = 84;
    ticks += `<line x1="${100 + Math.sin(a) * r1}" y1="${100 - Math.cos(a) * r1}" x2="${100 + Math.sin(a) * r2}" y2="${100 - Math.cos(a) * r2}" stroke="${v >= 280 ? '#ff3b4f' : '#cfd6ff'}" stroke-width="${big ? 3 : 1.5}"/>`;
    if (big) ticks += `<text x="${100 + Math.sin(a) * 58}" y="${104 - Math.cos(a) * 58}" fill="#9aa3c7" font-size="10" text-anchor="middle" font-weight="700">${v}</text>`;
  }
  return `<svg viewBox="0 0 200 170">
    <defs><linearGradient id="sg" x1="0" x2="1"><stop offset="0" stop-color="#00e5ff"/><stop offset=".7" stop-color="#ff2bd6"/><stop offset="1" stop-color="#ff3b4f"/></linearGradient></defs>
    <circle cx="100" cy="100" r="95" fill="rgba(8,10,28,.85)" stroke="rgba(120,140,255,.3)" stroke-width="2"/>
    <path d="${arcPath(88, -120, 120)}" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="7"/>
    <path class="sp-arc" d="${arcPath(88, -120, -120)}" fill="none" stroke="url(#sg)" stroke-width="7" stroke-linecap="round"/>
    ${ticks}
    <g class="sp-needle" style="transform-origin:100px 100px;transform:rotate(-120deg)"><polygon points="97,100 103,100 100,24" fill="#ff2bd6"/></g>
    <circle cx="100" cy="100" r="9" fill="#fff"/>
    <text class="sp-val" x="100" y="140" fill="#fff" font-size="26" font-weight="900" text-anchor="middle">0</text>
    <text x="100" y="156" fill="#9aa3c7" font-size="10" text-anchor="middle">км/саат · лидер</text></svg>`;
}
function arcPath(r, a0, a1) {
  const p = (a) => [100 + Math.sin(a * Math.PI / 180) * r, 100 - Math.cos(a * Math.PI / 180) * r];
  const [x0, y0] = p(a0), [x1, y1] = p(Math.max(a0 + 0.01, a1));
  return `M${x0},${y0} A${r},${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1},${y1}`;
}
let speedShown = 0;
function updateSpeedo(box, kmh) {
  if (!Number.isFinite(kmh)) kmh = 0;
  speedShown += (kmh - speedShown) * 0.15;
  if (!Number.isFinite(speedShown)) speedShown = 0;
  const a = -120 + (speedShown / 360) * 240;
  const n = box.querySelector('.sp-needle'); if (!n) return;
  n.style.transform = `rotate(${a}deg)`;
  box.querySelector('.sp-arc').setAttribute('d', arcPath(88, -120, a));
  box.querySelector('.sp-val').textContent = Math.round(speedShown);
}

/* ================================================================ STUDENT */
function openJoin(prefill) {
  const saved = load('hr_student') || {};
  const code = prefill || new URLSearchParams(location.search).get('code') || '';
  $('#j-code').value = code || '';
  $('#j-name').value = saved.name || localStorage.getItem('hr_name') || '';
  show('s-join');
  setTimeout(() => (code ? $('#j-name') : $('#j-code')).focus(), 100);
}
$('#j-code').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); });
$('#join-form').onsubmit = async (e) => {
  e.preventDefault();
  const code = $('#j-code').value.trim(), name = $('#j-name').value.replace(/\s+/g, ' ').trim();
  if (!/^\d{6}$/.test(code)) return toast('6 сандан турган кодду жазыңыз', 'err');
  if (name.length < 2) return toast('Толук аты-жөнүңүздү жазыңыз', 'err');
  const r = await call('game:check', { code, name, clientId: clientId() });
  if (!r.ok) return toast(r.error, 'err');
  S.student.code = code; S.student.name = name;
  localStorage.setItem('hr_name', name);
  openGarage(false);
};

/* ---------------- garage / showroom ---------------- */
let garageCar = 0, garageColor = CARS[0].colors[0], garageChanging = false;
function openGarage(changing) {
  garageChanging = changing;
  const saved = load('hr_student');
  if (saved && saved.carId != null && saved.code === S.student.code) { garageCar = saved.carId; garageColor = saved.color; }
  show('s-garage');
  if (!showroom) showroom = new Showroom($('#showroom'));
  buildCarGrid();
  selectGarageCar(garageCar, garageColor);
}
let gridBuilt = false;
function buildCarGrid() {
  if (gridBuilt) return; gridBuilt = true;
  const grid = $('#car-grid');
  grid.innerHTML = CARS.map((c) => `<div class="car-card" data-car="${c.id}"><img alt="${esc(c.name)}"><b>${esc(c.name)}</b></div>`).join('');
  // render thumbnails progressively so the UI stays responsive
  let i = 0;
  const step = () => {
    if (i >= CARS.length) return;
    const img = grid.querySelector(`[data-car="${i}"] img`); img.src = carThumb(i, CARS[i].colors[0]);
    i++; setTimeout(step, 16);
  };
  step();
  grid.addEventListener('click', (e) => {
    const c = e.target.closest('[data-car]'); if (!c) return;
    const id = Number(c.dataset.car);
    selectGarageCar(id, CARS[id].colors[0]); SND.clickSound();
    $('.garage-stage').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
function selectGarageCar(id, color) {
  garageCar = (id + CARS.length) % CARS.length;
  const c = CARS[garageCar];
  garageColor = c.colors.includes(color) ? color : c.colors[0];
  $('#g-name').textContent = c.name;
  $('#g-index').textContent = `${garageCar + 1} / ${CARS.length}`;
  $('#g-colors').innerHTML = c.colors.map((col) => `<button style="background:${col}" data-col="${col}" class="${col === garageColor ? 'on' : ''}" title="${col}"></button>`).join('');
  $$('.car-card').forEach((el) => el.classList.toggle('on', Number(el.dataset.car) === garageCar));
  showroom.setCar(garageCar, garageColor);
}
$('#g-colors').addEventListener('click', (e) => {
  const b = e.target.closest('[data-col]'); if (!b) return;
  garageColor = b.dataset.col; SND.clickSound();
  $$('#g-colors button').forEach((x) => x.classList.toggle('on', x === b));
  showroom.setCar(garageCar, garageColor);
});
$('#g-prev').onclick = () => selectGarageCar(garageCar - 1);
$('#g-next').onclick = () => selectGarageCar(garageCar + 1);
$('#garage-back').onclick = () => (garageChanging ? show('s-play') : openJoin(S.student.code));
$('#g-select').onclick = async () => {
  SND.unlockAudio();
  await joinGame({ code: S.student.code, name: S.student.name, carId: garageCar, color: garageColor }, true);
};

async function joinGame(info, interactive) {
  const r = await call('student:join', { ...info, clientId: clientId() });
  if (!r.ok) {
    if (interactive) toast(r.error, 'err');
    if (/табылган жок|чыгарды/.test(r.error || '')) { store('hr_student', null); renderResume(); }
    return false;
  }
  S.role = 'student';
  Object.assign(S.student, { code: info.code, name: info.name, carId: info.carId, color: info.color, playerId: r.playerId, joined: true });
  S.student.myAnswer = r.myAnswer ? { q: r.state.qIndex, ...r.myAnswer } : (S.student.myAnswer && S.student.myAnswer.q === r.state.qIndex ? S.student.myAnswer : null);
  store('hr_student', { code: info.code, name: info.name, carId: info.carId, color: info.color });
  store('hr_teacher', null);
  if (interactive) { S.screen = null; S.resultsShownFor = null; }
  $('#p-car').src = carThumb(info.carId, info.color);
  $('#p-name').textContent = info.name;
  $('#p-carname').textContent = carName(info.carId);
  $('#p-code').textContent = info.code;
  S.standings = r.standings;
  onState(r.state);
  onStandings(r.standings);
  return true;
}
$('#p-change-car').onclick = () => openGarage(true);

function ensurePlayScene() {
  if (!playScene) playScene = new RaceScene($('#play-race'), { quality: 'low' });
  playScene.setLaps(S.state.settings.laps);
  playScene.setSpeed(S.state.settings.speed);
}
function enterPlay() {
  show('s-play');
  ensurePlayScene();
  renderPlayStandings();
}
function renderPlayStandings() {
  const me = S.standings.find((p) => p.id === S.student.playerId);
  $('#p-rank').textContent = me ? `${me.rank}/${S.standings.length}` : '–';
  $('#p-score').textContent = me ? me.score : 0;
  $('#p-count').textContent = S.standings.length;
  const top = S.standings.slice(0, 5);
  const shown = top.map((p) => ({ ...p, me: p.id === S.student.playerId }));
  if (me && me.rank > 5) shown.push({ ...me, me: true });
  if (playScene) playScene.setRacers(shown);
  $('#p-top5').innerHTML = shown.map((p, i) => `${i === 5 ? '<div class="mt-sep">⋮</div>' : ''}
    <div class="mt p${p.rank} ${p.me ? 'me' : ''}"><span class="r">${p.rank}</span><img src="${thumb(p)}" alt=""><b>${esc(p.name)}</b><span>${Math.round(p.progress)}% · ✓${p.correct}</span></div>`).join('');
}

function renderStudentPanel() {
  const st = S.state;
  const wait = $('#p-wait'), qp = $('#p-question'), pause = $('#p-pause');
  wait.classList.toggle('hidden', st.phase !== 'lobby' && st.phase !== 'countdown');
  $('#p-change-car').classList.toggle('hidden', st.phase !== 'lobby');
  pause.classList.toggle('hidden', !st.paused);
  const inQ = (st.phase === 'question' || st.phase === 'reveal') && !st.paused;
  qp.classList.toggle('hidden', !inQ);
  if (!inQ) return;
  const my = S.student.myAnswer && S.student.myAnswer.q === st.qIndex ? S.student.myAnswer : null;
  $('#p-qnum').textContent = `Суроо ${st.qIndex + 1}/${st.qTotal}`;
  $('#p-qtext').textContent = st.question.text;
  const key = st.qIndex + ':' + st.phase + ':' + (my ? my.option : 'x');
  if (S._optKey !== key) {
    S._optKey = key;
    $('#p-opts').innerHTML = st.question.options.map((o, k) => {
      let cls = '';
      if (st.phase === 'reveal') cls = k === st.correctIndex ? 'right' : (my && my.option === k ? 'wrong' : 'dim');
      else if (my) cls = my.option === k ? 'chosen' : 'dim';
      return `<button class="p-opt o${LETTERS[k]} ${cls}" data-opt="${k}" ${my || st.phase === 'reveal' ? 'disabled' : ''}><b>${LETTERS[k]}</b><span>${esc(o)}</span></button>`;
    }).join('');
  }
  const status = $('#p-status');
  if (st.phase === 'reveal') {
    if (!my || my.option < 0) status.innerHTML = `<span class="bad">⌛ Убакыт бүттү – жооп берилген жок.</span> Туура жооп: <b>${LETTERS[st.correctIndex]}</b>`;
    else status.innerHTML = my.correct ? '<span class="ok">✔ Туура! Машинаңыз алдыга атылды!</span>' : `<span class="bad">✖ Туура эмес.</span> Туура жооп: <b>${LETTERS[st.correctIndex]}</b>`;
    status.innerHTML += '<div class="muted small">Мугалим кийинки суроону ачканын күтүңүз…</div>';
  } else status.innerHTML = my ? '<span class="muted">Жооп кабыл алынды. Башкалар күтүлүүдө…</span>' : '';
}
$('#p-opts').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-opt]'); if (!b || b.disabled) return;
  const st = S.state; if (st.phase !== 'question' || st.paused) return;
  const option = Number(b.dataset.opt), q = st.qIndex;
  $$('#p-opts .p-opt').forEach((x) => { x.disabled = true; x.classList.add(x === b ? 'chosen' : 'dim'); });
  const r = await call('student:answer', { qIndex: q, option });
  if (!r.ok) { toast(r.error, 'err'); S._optKey = null; renderStudentPanel(); return; }
  S.student.myAnswer = { q, option, correct: r.correct };
  S._optKey = null; renderStudentPanel();
  showFeedback(r.correct, r.gained, r.ms);
});
function showFeedback(ok, gained, ms) {
  const fb = $('#feedback');
  fb.className = 'feedback' + (ok ? ' ok-flash' : '');
  fb.innerHTML = ok
    ? `<div class="fb ok"><div class="big">✔</div><div class="t">ТУУРА! ⚡ ТУРБО!</div><small>+${gained} упай · ${fmtTime(ms)}</small></div>`
    : `<div class="fb bad"><div class="big">✖</div><div class="t">Туура эмес</div><small>Машина ылдамдабады${gained < 0 ? ` · ${gained} упай` : ''}</small></div>`;
  if (ok) SND.correctSound(); else SND.wrongSound();
  if (navigator.vibrate) navigator.vibrate(ok ? [40, 30, 40] : 200);
  clearTimeout(showFeedback.t); showFeedback.t = setTimeout(() => fb.classList.add('hidden'), 1700);
}

/* ================================================================ COUNTDOWN */
let cdShown = null;
function runCountdown() {
  const st = S.state;
  const box = $('#countdown'), span = box.querySelector('span');
  const scenes = [raceScene, playScene].filter(Boolean);
  const tick = () => {
    if (!S.state || S.state.phase !== 'countdown') { box.classList.add('hidden'); cdShown = null; return; }
    const left = st.countdownEndsAt - now();
    const label = left > 3000 ? '3' : left > 2000 ? '2' : left > 1000 ? '1' : 'GO!';
    if (label !== cdShown) {
      cdShown = label; box.classList.remove('hidden');
      span.textContent = label; span.className = label === 'GO!' ? 'go' : '';
      span.style.animation = 'none'; void span.offsetWidth; span.style.animation = '';
      SND.beep(label === 'GO!');
      const n = { 3: 2, 2: 4, 1: 5 }[label];
      scenes.forEach((s) => s.setStartLights(n || 0, label === 'GO!'));
    }
    requestAnimationFrame(tick);
  };
  tick();
}

/* ================================================================ TIMERS */
setInterval(() => {
  const st = S.state; if (!st) return;
  if (st.phase !== 'question') {
    if (S.role === 'teacher') { $('#hud-timer span').textContent = st.phase === 'reveal' ? '✔' : '–'; $('#hud-timer .t-fg').style.strokeDashoffset = 0; }
    return;
  }
  const left = st.paused ? st.remainingMs : Math.max(0, st.endsAt - now());
  const frac = st.qLimitMs ? left / st.qLimitMs : 0;
  const secs = Math.ceil(left / 1000);
  if (S.role === 'teacher') {
    const t = $('#hud-timer');
    t.querySelector('span').textContent = secs;
    t.querySelector('.t-fg').style.strokeDashoffset = 276.5 * (1 - frac);
    t.classList.toggle('warn', frac < 0.5 && frac >= 0.2); t.classList.toggle('danger', frac < 0.2);
  } else {
    $('#p-time').textContent = secs;
    $('#p-timebar').style.transform = `scaleX(${frac})`;
    $('#p-timebar').style.background = frac < 0.2 ? '#ff3b4f' : '';
  }
}, 100);

/* ================================================================ RESULTS */
let fireworks = null;
const TROPHY = (c1, c2) => `<svg class="trophy" viewBox="0 0 64 64"><defs><linearGradient id="tg${c1.slice(1)}" x1="0" x2="1"><stop offset="0" stop-color="${c2}"/><stop offset=".5" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
  <path d="M18 6h28v14c0 9-6 16-14 16S18 29 18 20z" fill="url(#tg${c1.slice(1)})"/><path d="M18 10H8c0 9 5 14 11 15M46 10h10c0 9-5 14-11 15" fill="none" stroke="${c1}" stroke-width="4"/>
  <rect x="28" y="35" width="8" height="10" fill="${c2}"/><rect x="20" y="45" width="24" height="6" rx="2" fill="url(#tg${c1.slice(1)})"/><rect x="16" y="51" width="32" height="7" rx="2" fill="${c2}"/>
  <path d="M27 14l5-3 5 3-2 6h-6z" fill="rgba(255,255,255,.6)"/></svg>`;
const TROPHIES = [TROPHY('#ffd54a', '#b8860b'), TROPHY('#e9edf3', '#8a94a3'), TROPHY('#f0a466', '#8a4a1c')];

function renderResults(data) {
  S.results = data;
  show('s-results');
  const players = data.players || [];
  $('#res-sub').textContent = `${data.topic || 'Тарых жарышы'} · ${data.grade}-класс · ${data.qTotal} суроо · ${players.length} окуучу` + (data.date ? ' · ' + fmtDate(data.date) : '');
  // podium (2 - 1 - 3)
  const order = [1, 0, 2];
  $('#podium').innerHTML = order.map((i) => {
    const p = players[i]; if (!p) return '<div></div>';
    return `<div class="pod p${i + 1}">${TROPHIES[i]}<img class="car" src="${thumb(p)}" alt=""><div class="nm">${esc(p.name)}</div>
      <div class="sc">${esc(carName(p.carId))}<br>✓${p.correct} · ${p.score} упай · ${fmtTime(p.totalTime)}</div><div class="block">${i + 1}</div></div>`;
  }).join('');
  $('#runners').innerHTML = players.slice(3, 5).map((p) => `<div class="runner"><span class="r">${p.rank}</span><img src="${thumb(p)}" alt="">
    <div><b>${esc(p.name)}</b><small>${esc(carName(p.carId))} · ✓${p.correct} · ${p.score} упай</small></div></div>`).join('');
  const myId = S.role === 'student' && data.mode === 'live' ? S.student.playerId : null;
  const myName = S.role === 'student' && data.mode === 'live' ? S.student.name : null;
  $('#rank-body').innerHTML = players.map((p) => {
    const me = (myId && p.id === myId) || (!p.id && myName && p.name === myName);
    return `<tr class="t${p.rank} ${me ? 'me' : ''}"><td class="num"><b>${p.rank}</b></td><td><b>${esc(p.name)}</b></td>
      <td><span class="car-cell"><img src="${thumb(p)}" alt="">${esc(carName(p.carId))}</span></td>
      <td class="num ok">${p.correct}</td><td class="num bad">${p.incorrect}</td><td class="num"><b>${p.score}</b></td><td class="num">${fmtTime(p.totalTime)}</td></tr>`;
  }).join('') || '<tr><td colspan="7" class="muted">Катышуучулар жок</td></tr>';
  // student: own place
  const mp = $('#my-place');
  const mine = myId ? players.find((p) => p.id === myId) : null;
  if (mine) { mp.classList.remove('hidden'); mp.innerHTML = `Сиздин орун: <b>${mine.rank}</b> / ${players.length} · ✓ ${mine.correct} туура · ${mine.score} упай`; }
  else mp.classList.add('hidden');
  // buttons
  const teacherLive = S.role === 'teacher' && data.mode === 'live';
  $('#r-replay').classList.toggle('hidden', !teacherLive);
  $('#r-new').classList.toggle('hidden', !teacherLive);
  // celebration
  if (!fireworks) fireworks = new Fireworks($('#fw'));
  if (players.length && data.mode !== 'archive') { fireworks.start(14); SND.fanfare(); confetti(document.body, 140); }
  else if (players.length) fireworks.start(4);
}
$('#r-replay').onclick = async () => {
  if (!confirm('Ушул эле суроолор жана окуучулар менен жарышты кайра баштайсызбы? (Упайлар нөлдөнөт)')) return;
  const r = await call('teacher:replay', tAuth()); if (!r.ok) toast(r.error, 'err');
};
$('#r-new').onclick = () => { if (confirm('Жаңы оюн түзүлөт (жаңы код). Улантасызбы?')) createGame(); };
$('#r-rating').onclick = () => { const c = $('#rank-card'); c.scrollIntoView({ behavior: 'smooth' }); c.classList.remove('glow'); void c.offsetWidth; c.classList.add('glow'); };
$('#r-home').onclick = () => { if (S.role === 'student') store('hr_student', null); goHome(); };
$('#r-download').onclick = () => {
  const d = S.results; if (!d) return;
  const rows = [['Орун', 'Окуучу', 'Машина', 'Туура', 'Туура эмес', 'Упай', 'Убакыт (сек)', 'Прогресс %']];
  for (const p of d.players) rows.push([p.rank, p.name, carName(p.carId), p.correct, p.incorrect, p.score, (p.totalTime / 1000).toFixed(1), p.progress ?? '']);
  const meta = [[`HISTORY RACE – ${d.topic || ''}`], [`Класс: ${d.grade}`, `Суроолор: ${d.qTotal}`, `Күнү: ${fmtDate(d.date || Date.now())}`], []];
  const csv = '﻿' + [...meta, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `history-race-${(d.topic || 'natyiyja').replace(/[^\p{L}\d]+/gu, '_').slice(0, 40)}-${new Date(d.date || Date.now()).toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};

function liveResults() {
  return {
    mode: 'live', topic: S.state.settings.topic, grade: S.state.settings.grade, qTotal: S.state.qTotal, date: Date.now(), code: S.state.code,
    players: S.standings.map((p) => ({ ...p })),
  };
}

/* ================================================================ STATE HANDLING */
function onState(st) {
  const prev = S.state;
  S.state = st;
  if (st.serverNow) clockOffset = clockOffset || st.serverNow - Date.now();
  if (S.role === 'teacher') {
    if (st.phase === 'lobby') {
      if (S.screen !== 's-setup') { renderSetup(); show('s-setup'); }
      S.resultsShownFor = null;
      updateStartHint();
    } else if (st.phase === 'finished') {
      if (S.resultsShownFor !== st.resultId + ':' + st.code) {
        S.resultsShownFor = st.resultId + ':' + st.code;
        if (S.screen === 's-race') {
          const b = $('#race-banner'); b.className = 'banner finish'; b.textContent = '🏁 ФИНИШ! 🏁';
          SND.boostSound();
          setTimeout(() => { b.className = 'banner hidden'; renderResults(liveResults()); }, 2600);
        } else renderResults(liveResults());
      }
    } else {
      if (S.screen !== 's-race') enterRace();
      if (st.phase === 'countdown' && (!prev || prev.phase !== 'countdown')) { raceScene.setRacers([]); renderRaceStandings(); runCountdown(); }
      if (st.phase === 'question' && prev && prev.phase === 'countdown') raceScene.setStartLights(0, true);
      updateRaceHUD();
    }
  } else if (S.role === 'student') {
    if (st.phase === 'finished') {
      if (S.resultsShownFor !== st.resultId + ':' + st.code) {
        S.resultsShownFor = st.resultId + ':' + st.code;
        setTimeout(() => renderResults(liveResults()), 1200);
      }
      return;
    }
    S.resultsShownFor = null;
    if (S.screen !== 's-play' && S.screen !== 's-garage') enterPlay();
    if (playScene && st.settings) { playScene.setLaps(st.settings.laps); playScene.setSpeed(st.settings.speed); }
    if (st.phase === 'countdown' && (!prev || prev.phase !== 'countdown')) { if (playScene) playScene.setRacers([]); renderPlayStandings(); runCountdown(); }
    if (st.phase === 'lobby') S.student.myAnswer = null;
    if (st.phase === 'question' && (!prev || prev.qIndex !== st.qIndex)) {
      if (!S.student.myAnswer || S.student.myAnswer.q !== st.qIndex) S.student.myAnswer = null;
      SND.beep(false);
    }
    renderStudentPanel();
  }
}
function onStandings(list) {
  S.standings = list;
  if (S.role === 'teacher') {
    if (S.screen === 's-setup') renderLobby();
    if (S.screen === 's-race') renderRaceStandings();
  } else if (S.role === 'student') {
    renderPlayStandings();
  }
  if (S.screen === 's-results' && S.results && S.results.mode === 'live' && S.state && S.state.phase === 'finished') {
    // late standings after finish -> refresh table silently
    const fresh = liveResults();
    if (JSON.stringify(fresh.players.map((p) => p.id + p.score)) !== JSON.stringify(S.results.players.map((p) => p.id + p.score))) renderResults(fresh);
  }
}

socket.on('state', onState);
socket.on('standings', onStandings);
socket.on('answered', ({ count }) => {
  if (!S.state) return; S.state.answeredCount = count;
  if (S.role === 'teacher') updateRaceHUD();
});
let lastBoostSnd = 0;
socket.on('boost', ({ playerId, correct }) => {
  if (raceScene && S.screen === 's-race') {
    raceScene.boost(playerId, correct); flashTop5(playerId, correct);
    if (correct && performance.now() - lastBoostSnd > 400) { lastBoostSnd = performance.now(); SND.boostSound(); }
  }
  if (playScene && S.screen === 's-play') playScene.boost(playerId, correct);
});
socket.on('kicked', () => { toast('Мугалим сизди оюндан чыгарды', 'err'); store('hr_student', null); S.role = null; goHome(); });
socket.on('replaced', () => { toast('Бул оюнга башка терезеден/түзмөктөн кирдиңиз', 'err'); S.role = null; goHome(); });

let wasConnected = false;
socket.on('connect', async () => {
  $('#conn').classList.add('hidden');
  syncClock();
  if (wasConnected) {
    if (S.role === 'teacher' && S.teacher.token) await resumeTeacher({ code: S.teacher.code, token: S.teacher.token }, false);
    else if (S.role === 'student' && S.student.joined) await joinGame(S.student, false);
  }
  wasConnected = true;
});
socket.on('disconnect', () => { if (wasConnected) $('#conn').classList.remove('hidden'); });

/* ================================================================ boot */
(async function boot() {
  try { S.config = await (await fetch('/api/config')).json(); } catch { /* defaults */ }
  await loadCustomModels();
  const code = new URLSearchParams(location.search).get('code');
  if (code && /^\d{6}$/.test(code)) openJoin(code); else goHome();
})();
