'use strict';
/**
 * HISTORY RACE – ТАРЫХ ТАЙМАШЫ
 * Authoritative game server: Express (static files + REST) + Socket.IO (real-time).
 *
 * Security model
 *  - Correct answers live ONLY in server memory / data files. They are never sent to
 *    student sockets before the question is closed (the "reveal" phase).
 *  - Scores are computed only on the server. Clients send just {questionIndex, optionIndex}.
 *  - Students join anonymously: a random clientId kept in localStorage is their identity.
 *  - The teacher is authorised by a secret teacherToken returned when the game is created
 *    (and optionally by TEACHER_PIN when creating games / using the question bank).
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { SEED_BANK } = require('./seed-bank');

const PORT = Number(process.env.PORT) || 3000;
const TEACHER_PIN = (process.env.TEACHER_PIN || '').trim();
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const BANK_FILE = path.join(DATA_DIR, 'bank.json');
const RESULTS_FILE = path.join(DATA_DIR, 'results.json');
const SEEDED_FILE = path.join(DATA_DIR, 'seeded.json');   // titles of starter sets already added once

const CAR_COUNT = 20;
const LAP_OPTIONS = [1, 2, 3, 5];
const GRADES = ['5', '6', '7', '7(12)', '8', '9', '10', '11'];   // '7(12)' = 7th grade of the 12-year school
const normGrade = (v) => (v == null ? null : GRADES.includes(String(v)) ? String(v) : null);
const SPEEDS = { slow: 30, normal: 20, fast: 12 };          // default seconds per question
const DIFFICULTY = {                                       // timer multiplier, penalty for wrong answer
  easy: { timeMul: 1.5, wrongPenalty: 0 },
  medium: { timeMul: 1.0, wrongPenalty: 0 },
  hard: { timeMul: 0.75, wrongPenalty: 20 },
};
const COUNTDOWN_MS = 4000;      // 3,2,1,GO
const AUTO_NEXT_MS = 6000;      // delay after reveal when auto-advance is on
const MAX_PLAYERS = 200;

/* ------------------------------------------------------------------ storage */
fs.mkdirSync(DATA_DIR, { recursive: true });
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJSON(file, value) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 1));
  fs.renameSync(tmp, file);
}
let bank = readJSON(BANK_FILE, null);
if (!Array.isArray(bank)) bank = [];
{
  // add each starter set exactly once, so new starter sets also reach an existing bank,
  // while a set the teacher deleted is not brought back
  let seeded = readJSON(SEEDED_FILE, null);
  if (!Array.isArray(seeded)) seeded = bank.map((s) => s.title);   // older installs: what is in the bank counts as seeded
  const fresh = SEED_BANK.filter((s) => !seeded.includes(s.title) && !bank.some((b) => b.title === s.title));
  if (fresh.length) bank.unshift(...fresh.map((s) => ({ ...s, id: newId(), updatedAt: Date.now() })));
  writeJSON(BANK_FILE, bank);
  writeJSON(SEEDED_FILE, [...new Set([...seeded, ...SEED_BANK.map((s) => s.title)])]);
}
let results = readJSON(RESULTS_FILE, []);
if (!Array.isArray(results)) results = [];

/* ------------------------------------------------------------------ helpers */
function newId() { return crypto.randomBytes(8).toString('hex'); }
function str(v, max) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max); }
function normName(n) { return str(n, 60).toLocaleLowerCase('ky'); }
function safeEq(a, b) {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
function pinOk(pin) { return !TEACHER_PIN || safeEq(str(pin, 64), TEACHER_PIN); }

function sanitizeQuestion(q) {
  if (!q || typeof q !== 'object') return null;
  const text = str(q.text, 400);
  const options = Array.isArray(q.options) ? q.options.slice(0, 4).map((o) => str(o, 160)) : [];
  const correct = Number(q.correct);
  if (!text || options.length !== 4 || options.some((o) => !o)) return null;
  if (!Number.isInteger(correct) || correct < 0 || correct > 3) return null;
  let time = Number(q.time);
  time = Number.isFinite(time) && time >= 5 && time <= 180 ? Math.round(time) : 0; // 0 = use game default
  return { text, options, correct, time };
}
function sanitizeQuestions(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 500).map(sanitizeQuestion).filter(Boolean);
}

/* ------------------------------------------------------------------ games */
const games = new Map(); // code -> game

function newCode() {
  for (let i = 0; i < 1000; i++) {
    const code = String(crypto.randomInt(100000, 1000000));
    if (!games.has(code)) return code;
  }
  throw new Error('No free codes');
}

function createGame() {
  const code = newCode();
  const game = {
    code,
    teacherToken: crypto.randomBytes(24).toString('hex'),
    createdAt: Date.now(),
    touchedAt: Date.now(),
    settings: { grade: '7', topic: '', laps: 3, speed: 'normal', difficulty: 'medium', autoNext: false },
    questions: [],
    phase: 'lobby',          // lobby | countdown | question | reveal | finished
    paused: false,
    qIndex: -1,
    qLimitMs: 0,
    endsAt: 0,
    remainingMs: 0,
    countdownEndsAt: 0,
    startedAt: 0,
    finishedAt: 0,
    timer: null,
    players: new Map(),      // playerId -> player
    banned: new Set(),
    resultId: null,
  };
  games.set(code, game);
  return game;
}

function newPlayer(clientId, name, carId, color) {
  return {
    id: newId(), clientId, name, norm: normName(name), carId, color,
    joinedAt: Date.now(), socketId: null, connected: true,
    correct: 0, incorrect: 0, score: 0, totalTime: 0, answers: {}, lastAnswerAt: 0,
  };
}
function resetPlayerStats(p) {
  p.correct = 0; p.incorrect = 0; p.score = 0; p.totalTime = 0; p.answers = {}; p.lastAnswerAt = 0;
}

function rankPlayers(game) {
  // 1) more correct answers  2) less total answering time (faster)  3) earlier last correct answer  4) join order
  return [...game.players.values()].sort((a, b) =>
    b.correct - a.correct || a.totalTime - b.totalTime || a.lastAnswerAt - b.lastAnswerAt || a.joinedAt - b.joinedAt);
}
function progressOf(game, p) {
  const n = game.questions.length || 1;
  return Math.min(100, Math.round((p.correct / n) * 1000) / 10);
}
function publicPlayer(game, p, rank) {
  const ans = game.qIndex >= 0 ? p.answers[game.qIndex] : null;
  return {
    id: p.id, name: p.name, carId: p.carId, color: p.color, rank,
    correct: p.correct, incorrect: p.incorrect, score: p.score, totalTime: p.totalTime,
    progress: progressOf(game, p), connected: p.connected,
    answered: !!ans && (game.phase === 'question' || game.phase === 'reveal'),
  };
}
function standings(game) { return rankPlayers(game).map((p, i) => publicPlayer(game, p, i + 1)); }

function questionTimeMs(game, q) {
  const base = q.time || SPEEDS[game.settings.speed] || 20;
  const mul = (DIFFICULTY[game.settings.difficulty] || DIFFICULTY.medium).timeMul;
  return Math.round(base * mul * 1000);
}

/** State that is safe for every client (never contains a correct answer before reveal). */
function publicState(game) {
  const s = {
    code: game.code, phase: game.phase, paused: game.paused,
    settings: { grade: game.settings.grade, topic: game.settings.topic, laps: game.settings.laps,
      speed: game.settings.speed, difficulty: game.settings.difficulty, autoNext: game.settings.autoNext },
    qIndex: game.qIndex, qTotal: game.questions.length,
    serverNow: Date.now(), endsAt: game.endsAt, remainingMs: game.remainingMs, qLimitMs: game.qLimitMs,
    countdownEndsAt: game.countdownEndsAt, playerCount: game.players.size,
    answeredCount: 0, question: null, correctIndex: null, resultId: game.resultId,
  };
  if (game.phase === 'question' || game.phase === 'reveal') {
    const q = game.questions[game.qIndex];
    s.question = { text: q.text, options: q.options };
    for (const p of game.players.values()) if (p.answers[game.qIndex]) s.answeredCount++;
    if (game.phase === 'reveal') s.correctIndex = q.correct;
  }
  return s;
}
function teacherView(game) {
  return { ...publicState(game), questions: game.questions, settingsFull: game.settings };
}

/* ------------------------------------------------------------------ broadcasting */
let io;
const pendingStand = new Map();
function emitState(game) {
  io.to('g:' + game.code).emit('state', publicState(game));
  io.to('t:' + game.code).emit('teacherState', teacherView(game));
}
function emitStandings(game, immediate) {
  const send = () => { pendingStand.delete(game.code); io.to('g:' + game.code).emit('standings', standings(game)); };
  if (immediate) { clearTimeout(pendingStand.get(game.code)); return send(); }
  if (!pendingStand.has(game.code)) pendingStand.set(game.code, setTimeout(send, 80));
}
function clearTimer(game) { if (game.timer) { clearTimeout(game.timer); game.timer = null; } }

/* ------------------------------------------------------------------ race flow */
function startRace(game) {
  for (const p of game.players.values()) resetPlayerStats(p);
  game.phase = 'countdown'; game.paused = false; game.qIndex = -1; game.resultId = null;
  game.startedAt = Date.now(); game.finishedAt = 0;
  game.countdownEndsAt = Date.now() + COUNTDOWN_MS;
  clearTimer(game);
  game.timer = setTimeout(() => openQuestion(game, 0), COUNTDOWN_MS);
  emitState(game); emitStandings(game, true);
}

function openQuestion(game, index) {
  clearTimer(game);
  if (index >= game.questions.length) return finishRace(game);
  game.phase = 'question'; game.paused = false; game.qIndex = index;
  const q = game.questions[index];
  game.qLimitMs = questionTimeMs(game, q);
  game.endsAt = Date.now() + game.qLimitMs; game.remainingMs = game.qLimitMs;
  game.timer = setTimeout(() => closeQuestion(game), game.qLimitMs + 250);
  emitState(game); emitStandings(game, true);
}

function closeQuestion(game) {
  if (game.phase !== 'question') return;
  clearTimer(game);
  const penalty = (DIFFICULTY[game.settings.difficulty] || DIFFICULTY.medium).wrongPenalty;
  for (const p of game.players.values()) {
    if (!p.answers[game.qIndex]) {                       // no answer = incorrect, full time
      p.answers[game.qIndex] = { option: -1, correct: false, ms: game.qLimitMs, missed: true };
      p.incorrect++; p.totalTime += game.qLimitMs; p.score = Math.max(0, p.score - penalty);
    }
  }
  game.phase = 'reveal'; game.paused = false; game.remainingMs = 0;
  if (game.settings.autoNext) game.timer = setTimeout(() => nextStep(game), AUTO_NEXT_MS);
  emitState(game); emitStandings(game, true);
}

function nextStep(game) {
  if (game.phase === 'question') return closeQuestion(game);
  if (game.phase !== 'reveal') return;
  if (game.qIndex + 1 >= game.questions.length) return finishRace(game);
  openQuestion(game, game.qIndex + 1);
}

function finishRace(game) {
  clearTimer(game);
  if (game.phase === 'question') closeQuestion(game);
  clearTimer(game);
  game.phase = 'finished'; game.paused = false; game.finishedAt = Date.now();
  const ranked = rankPlayers(game);
  const record = {
    id: newId(), code: game.code, date: game.finishedAt, grade: game.settings.grade,
    topic: game.settings.topic, laps: game.settings.laps, difficulty: game.settings.difficulty,
    qTotal: game.questions.length,
    players: ranked.map((p, i) => ({
      rank: i + 1, name: p.name, carId: p.carId, color: p.color, correct: p.correct,
      incorrect: p.incorrect, score: p.score, totalTime: p.totalTime, progress: progressOf(game, p),
    })),
  };
  if (record.players.length) {
    results.unshift(record);
    results = results.slice(0, 300);
    try { writeJSON(RESULTS_FILE, results); } catch (e) { console.error('results write failed', e); }
    game.resultId = record.id;
  }
  emitState(game); emitStandings(game, true);
}

function pauseRace(game) {
  if (game.phase !== 'question' || game.paused) return false;
  clearTimer(game);
  game.paused = true; game.remainingMs = Math.max(0, game.endsAt - Date.now());
  emitState(game); return true;
}
function resumeRace(game) {
  if (game.phase !== 'question' || !game.paused) return false;
  game.paused = false; game.endsAt = Date.now() + game.remainingMs;
  game.timer = setTimeout(() => closeQuestion(game), game.remainingMs + 250);
  emitState(game); return true;
}

function replay(game) {
  clearTimer(game);
  for (const p of game.players.values()) resetPlayerStats(p);
  game.phase = 'lobby'; game.paused = false; game.qIndex = -1; game.resultId = null;
  game.endsAt = 0; game.remainingMs = 0;
  emitState(game); emitStandings(game, true);
}

function submitAnswer(game, player, qIndex, option) {
  if (game.phase !== 'question' || game.paused) return { ok: false, error: 'Суроо жабык' };
  if (qIndex !== game.qIndex) return { ok: false, error: 'Бул суроонун убактысы бүттү' };
  if (player.answers[qIndex]) return { ok: false, error: 'Сиз буга чейин жооп бердиңиз' };
  if (!Number.isInteger(option) || option < 0 || option > 3) return { ok: false, error: 'Туура эмес жооп' };
  const now = Date.now();
  const remaining = game.endsAt - now;
  if (remaining < -400) return { ok: false, error: 'Убакыт бүттү' };
  const q = game.questions[qIndex];
  const ms = Math.min(game.qLimitMs, Math.max(0, game.qLimitMs - remaining));
  const correct = option === q.correct;
  let gained = 0;
  if (correct) {
    gained = 100 + Math.round(50 * Math.max(0, remaining) / game.qLimitMs);
    player.correct++; player.score += gained; player.lastAnswerAt = now;
  } else {
    const penalty = (DIFFICULTY[game.settings.difficulty] || DIFFICULTY.medium).wrongPenalty;
    player.incorrect++; player.score = Math.max(0, player.score - penalty); gained = -penalty;
  }
  player.totalTime += ms;
  player.answers[qIndex] = { option, correct, ms };
  io.to('g:' + game.code).emit('boost', { playerId: player.id, correct });
  emitStandings(game);
  // everyone (connected) answered -> close early
  const active = [...game.players.values()].filter((p) => p.connected);
  if (active.length && active.every((p) => p.answers[qIndex])) {
    clearTimer(game);
    game.timer = setTimeout(() => closeQuestion(game), 700);
  }
  io.to('t:' + game.code).emit('teacherState', teacherView(game));
  io.to('g:' + game.code).emit('answered', { count: [...game.players.values()].filter((p) => p.answers[qIndex]).length });
  return { ok: true, correct, gained, ms };
}

/* ------------------------------------------------------------------ http */
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '1mb' }));
app.use('/vendor/three', express.static(path.join(__dirname, 'node_modules/three'), { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.get('/api/config', (_req, res) => res.json({ pinRequired: !!TEACHER_PIN, grades: GRADES, laps: LAP_OPTIONS, cars: CAR_COUNT }));
app.get('/api/results', (_req, res) => res.json(results.map((r) => ({
  id: r.id, date: r.date, grade: r.grade, topic: r.topic, qTotal: r.qTotal, count: r.players.length,
  winner: r.players[0] ? r.players[0].name : '',
}))));
app.get('/api/results/:id', (req, res) => {
  const r = results.find((x) => x.id === req.params.id);
  if (!r) return res.status(404).json({ error: 'not found' });
  res.json(r);
});
app.get('/api/qr', async (req, res) => {
  const text = str(req.query.text, 300);
  if (!/^https?:\/\//.test(text)) return res.status(400).end();
  try {
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
    res.type('image/svg+xml').set('Cache-Control', 'public, max-age=3600').send(svg);
  } catch { res.status(500).end(); }
});
app.get('/healthz', (_req, res) => res.json({ ok: true, games: games.size }));

const server = http.createServer(app);
io = new Server(server, { cors: { origin: false }, pingInterval: 10000, pingTimeout: 8000, maxHttpBufferSize: 1e6 });

/* ------------------------------------------------------------------ sockets */
io.on('connection', (socket) => {
  const ctx = { role: null, code: null, playerId: null, failedJoins: [] };
  const reply = (ack, payload) => { if (typeof ack === 'function') ack(payload); };

  function teacherGame(data) {
    const game = games.get(str(data && data.code, 6));
    if (!game || !data || !safeEq(str(data.token, 100), game.teacherToken)) return null;
    game.touchedAt = Date.now();
    return game;
  }
  function attachTeacher(game) {
    ctx.role = 'teacher'; ctx.code = game.code;
    socket.join('t:' + game.code); socket.join('g:' + game.code);
  }

  /* ---------- teacher ---------- */
  socket.on('teacher:create', (data, ack) => {
    if (!pinOk(data && data.pin)) return reply(ack, { ok: false, error: 'PIN туура эмес' });
    const game = createGame();
    attachTeacher(game);
    reply(ack, { ok: true, code: game.code, token: game.teacherToken, game: teacherView(game) });
    emitStandings(game, true);
  });

  socket.on('teacher:resume', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Оюн табылган жок' });
    attachTeacher(game);
    reply(ack, { ok: true, game: teacherView(game), standings: standings(game) });
  });

  socket.on('teacher:update', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Уруксат жок' });
    if (!['lobby', 'finished'].includes(game.phase)) return reply(ack, { ok: false, error: 'Жарыш жүрүп жатканда өзгөртүүгө болбойт' });
    const s = data.settings || {};
    const g = normGrade(s.grade); if (g) game.settings.grade = g;
    game.settings.topic = str(s.topic, 120);
    const l = Number(s.laps); if (LAP_OPTIONS.includes(l)) game.settings.laps = l;
    if (SPEEDS[s.speed]) game.settings.speed = s.speed;
    if (DIFFICULTY[s.difficulty]) game.settings.difficulty = s.difficulty;
    game.settings.autoNext = !!s.autoNext;
    if (Array.isArray(data.questions)) game.questions = sanitizeQuestions(data.questions);
    if (game.phase === 'finished') { game.phase = 'lobby'; game.resultId = null; for (const p of game.players.values()) resetPlayerStats(p); }
    emitState(game); emitStandings(game, true);
    reply(ack, { ok: true, game: teacherView(game) });
  });

  socket.on('teacher:start', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Уруксат жок' });
    if (game.phase !== 'lobby') return reply(ack, { ok: false, error: 'Жарыш мурунтан башталган' });
    if (!game.questions.length) return reply(ack, { ok: false, error: 'Алгач суроолорду кошуңуз' });
    if (!game.players.size) return reply(ack, { ok: false, error: 'Азырынча бир да окуучу кошулган жок' });
    startRace(game); reply(ack, { ok: true });
  });
  socket.on('teacher:next', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Уруксат жок' });
    if (!['question', 'reveal'].includes(game.phase)) return reply(ack, { ok: false, error: 'Азыр мүмкүн эмес' });
    if (game.paused) resumeRace(game);
    nextStep(game); reply(ack, { ok: true });
  });
  socket.on('teacher:pause', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Уруксат жок' });
    const ok = game.paused ? resumeRace(game) : pauseRace(game);
    reply(ack, ok ? { ok: true, paused: game.paused } : { ok: false, error: 'Суроо учурунда гана тындырууга болот' });
  });
  socket.on('teacher:finish', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Уруксат жок' });
    if (!['countdown', 'question', 'reveal'].includes(game.phase)) return reply(ack, { ok: false, error: 'Жарыш жүрбөй жатат' });
    finishRace(game); reply(ack, { ok: true });
  });
  socket.on('teacher:replay', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Уруксат жок' });
    replay(game); reply(ack, { ok: true });
  });
  socket.on('teacher:kick', (data, ack) => {
    const game = teacherGame(data);
    if (!game) return reply(ack, { ok: false, error: 'Уруксат жок' });
    const p = game.players.get(str(data.playerId, 40));
    if (!p) return reply(ack, { ok: false, error: 'Оюнчу табылган жок' });
    game.players.delete(p.id); game.banned.add(p.clientId);
    if (p.socketId) {
      const s = io.sockets.sockets.get(p.socketId);
      if (s) { s.emit('kicked'); s.leave('g:' + game.code); }
    }
    emitState(game); emitStandings(game, true); reply(ack, { ok: true });
  });

  /* ---------- question bank (teacher only) ---------- */
  socket.on('bank:list', (data, ack) => {
    if (!teacherGame(data)) return reply(ack, { ok: false, error: 'Уруксат жок' });
    reply(ack, { ok: true, sets: bank.map((s) => ({ id: s.id, title: s.title, grade: s.grade, topic: s.topic, count: s.questions.length, updatedAt: s.updatedAt })) });
  });
  socket.on('bank:get', (data, ack) => {
    if (!teacherGame(data)) return reply(ack, { ok: false, error: 'Уруксат жок' });
    const set = bank.find((s) => s.id === data.id);
    reply(ack, set ? { ok: true, set } : { ok: false, error: 'Табылган жок' });
  });
  socket.on('bank:save', (data, ack) => {
    if (!teacherGame(data)) return reply(ack, { ok: false, error: 'Уруксат жок' });
    const s = data.set || {};
    const questions = sanitizeQuestions(s.questions);
    const title = str(s.title, 120);
    if (!title || !questions.length) return reply(ack, { ok: false, error: 'Аталышы жана жок дегенде 1 суроо керек' });
    let set = s.id ? bank.find((x) => x.id === s.id) : null;
    if (!set) { set = { id: newId() }; bank.unshift(set); }
    Object.assign(set, { title, grade: normGrade(s.grade), topic: str(s.topic, 120), questions, updatedAt: Date.now() });
    try { writeJSON(BANK_FILE, bank); } catch (e) { return reply(ack, { ok: false, error: 'Сактоо катасы' }); }
    reply(ack, { ok: true, id: set.id });
  });
  socket.on('bank:delete', (data, ack) => {
    if (!teacherGame(data)) return reply(ack, { ok: false, error: 'Уруксат жок' });
    const before = bank.length;
    bank = bank.filter((s) => s.id !== data.id);
    if (bank.length !== before) writeJSON(BANK_FILE, bank);
    reply(ack, { ok: true });
  });

  /* ---------- student ---------- */
  socket.on('student:join', (data, ack) => {
    const now = Date.now();
    ctx.failedJoins = ctx.failedJoins.filter((t) => now - t < 60000);
    if (ctx.failedJoins.length >= 12) return reply(ack, { ok: false, error: 'Өтө көп аракет. 1 мүнөттөн кийин кайталаңыз.' });
    const code = str(data && data.code, 6);
    const game = games.get(code);
    if (!game) { ctx.failedJoins.push(now); return reply(ack, { ok: false, error: 'Мындай коддогу оюн табылган жок' }); }
    const clientId = str(data.clientId, 64);
    const name = str(data.name, 40);
    const carId = Number(data.carId);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(data.color)) ? String(data.color) : '#e10600';
    if (clientId.length < 8) return reply(ack, { ok: false, error: 'Түзмөк аныкталган жок' });
    if (game.banned.has(clientId)) return reply(ack, { ok: false, error: 'Мугалим сизди бул оюндан чыгарды' });
    if (name.length < 2) return reply(ack, { ok: false, error: 'Аты-жөнүңүздү толук жазыңыз' });
    if (!Number.isInteger(carId) || carId < 0 || carId >= CAR_COUNT) return reply(ack, { ok: false, error: 'Машина тандаңыз' });

    const norm = normName(name);
    let player = [...game.players.values()].find((p) => p.clientId === clientId);
    const sameName = [...game.players.values()].find((p) => p.norm === norm);
    if (player) {
      // same device re-joining (refresh / reconnection): keep progress, allow car change only in lobby
      if (sameName && sameName !== player) return reply(ack, { ok: false, error: 'Бул ат менен окуучу оюнда бар' });
      if (game.phase === 'lobby' || game.phase === 'finished') { player.name = name; player.norm = norm; player.carId = carId; player.color = color; }
    } else {
      if (sameName) return reply(ack, { ok: false, error: 'Бул аты-жөн менен окуучу оюнга кошулуп калган. Бир окуучу бир жолу гана катыша алат.' });
      if (game.players.size >= MAX_PLAYERS) return reply(ack, { ok: false, error: 'Оюн толук' });
      player = newPlayer(clientId, name, carId, color);
      game.players.set(player.id, player);
    }
    // only one live socket per player
    if (player.socketId && player.socketId !== socket.id) {
      const old = io.sockets.sockets.get(player.socketId);
      if (old) { old.emit('replaced'); old.leave('g:' + game.code); }
    }
    player.socketId = socket.id; player.connected = true;
    ctx.role = 'student'; ctx.code = game.code; ctx.playerId = player.id;
    socket.join('g:' + game.code);
    game.touchedAt = now;
    const mine = game.qIndex >= 0 ? player.answers[game.qIndex] : null;
    reply(ack, { ok: true, playerId: player.id, state: publicState(game), standings: standings(game),
      myAnswer: mine ? { option: mine.option, correct: mine.correct } : null });
    emitState(game); emitStandings(game);
  });

  socket.on('student:answer', (data, ack) => {
    if (ctx.role !== 'student') return reply(ack, { ok: false, error: 'Оюнга кошулуңуз' });
    const game = games.get(ctx.code);
    const player = game && game.players.get(ctx.playerId);
    if (!player || player.socketId !== socket.id) return reply(ack, { ok: false, error: 'Оюнга кайра кошулуңуз' });
    reply(ack, submitAnswer(game, player, Number(data && data.qIndex), Number(data && data.option)));
  });

  socket.on('game:check', (data, ack) => {
    const now = Date.now();
    ctx.failedJoins = ctx.failedJoins.filter((t) => now - t < 60000);
    if (ctx.failedJoins.length >= 12) return reply(ack, { ok: false, error: 'Өтө көп аракет. 1 мүнөттөн кийин кайталаңыз.' });
    const game = games.get(str(data && data.code, 6));
    if (!game) { ctx.failedJoins.push(now); return reply(ack, { ok: false, error: 'Мындай коддогу оюн табылган жок' }); }
    const norm = normName(data.name);
    const clientId = str(data.clientId, 64);
    const taken = [...game.players.values()].find((p) => p.norm === norm && p.clientId !== clientId);
    if (taken) return reply(ack, { ok: false, error: 'Бул аты-жөн менен окуучу оюнга кошулуп калган. Бир окуучу бир жолу гана катыша алат.' });
    reply(ack, { ok: true, phase: game.phase, topic: game.settings.topic });
  });

  socket.on('time:sync', (_d, ack) => reply(ack, { now: Date.now() }));

  socket.on('disconnect', () => {
    if (ctx.role !== 'student') return;
    const game = games.get(ctx.code);
    const player = game && game.players.get(ctx.playerId);
    if (player && player.socketId === socket.id) {
      player.connected = false; player.socketId = null;
      emitState(game); emitStandings(game);
    }
  });
});

// clean up games idle for more than 8 hours
setInterval(() => {
  const now = Date.now();
  for (const [code, g] of games) if (now - g.touchedAt > 8 * 3600e3) { clearTimer(g); games.delete(code); }
}, 10 * 60e3).unref();

server.listen(PORT, () => {
  console.log(`HISTORY RACE running on http://localhost:${PORT}` + (TEACHER_PIN ? ' (teacher PIN enabled)' : ''));
});
