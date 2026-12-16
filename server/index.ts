/**
 * Servidor de producción: sirve dist/ y el quiz en vivo por WebSocket (/ws) con SQLite.
 * El estado vive en la base: un redeploy o reinicio no pierde la sesión en curso.
 */
import { Database } from 'bun:sqlite';
import type { ServerWebSocket } from 'bun';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { QUESTIONS, questionById } from '../src/quiz/questions.ts';
import type { ClientMsg, HostState, Me, QuestionView, Ranked, ServerMsg, SessionStatus, StageKind, StudentState } from '../src/quiz/protocol.ts';

const PORT = Number(process.env.PORT ?? 8787);
const DIST = resolve(process.env.DIST ?? 'dist');
const KEY = process.env.QUIZ_KEY ?? '';
const DB_PATH = process.env.QUIZ_DB ?? 'data/quiz.db';

/** Correcta: 1000 si es instantánea, baja lineal hasta 500 a los 20 s y queda en 500. Incorrecta: 0. */
const MAX_POINTS = 1000;
const MIN_POINTS = 500;
const DECAY_MS = 20_000;
const MAX_ASKS = 5;
const STAGES: StageKind[] = ['lobby', 'question', 'final'];

if (!KEY) console.warn('QUIZ_KEY vacío: los controles del presentador quedan desactivados.');

mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH, { create: true, strict: true });
db.run('PRAGMA journal_mode = WAL');
db.run(`CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY, started_at INTEGER NOT NULL, ended_at INTEGER,
  stage_kind TEXT NOT NULL DEFAULT 'lobby', stage_q TEXT)`);
db.run(`CREATE TABLE IF NOT EXISTS participants (
  session_id INTEGER NOT NULL, email TEXT NOT NULL, nick TEXT NOT NULL, joined_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, email))`);
db.run(`CREATE TABLE IF NOT EXISTS runs (
  session_id INTEGER NOT NULL, q TEXT NOT NULL, opened_at INTEGER NOT NULL, closed_at INTEGER,
  PRIMARY KEY (session_id, q))`);
db.run(`CREATE TABLE IF NOT EXISTS answers (
  session_id INTEGER NOT NULL, q TEXT NOT NULL, email TEXT NOT NULL, choice INTEGER NOT NULL,
  correct INTEGER NOT NULL, points INTEGER NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (session_id, q, email))`);
db.run(`CREATE TABLE IF NOT EXISTS asks (
  id INTEGER PRIMARY KEY, session_id INTEGER NOT NULL, email TEXT NOT NULL, text TEXT NOT NULL,
  at INTEGER NOT NULL, hidden INTEGER NOT NULL DEFAULT 0)`);

type Session = { id: number; ended_at: number | null; stage_kind: StageKind; stage_q: string | null };
type Run = { opened_at: number; closed_at: number | null };
type Row = { email: string; nick: string; score: number; good: number; bad: number };

const sql = {
  current: db.query<Session, []>('SELECT id, ended_at, stage_kind, stage_q FROM sessions ORDER BY id DESC LIMIT 1'),
  // Solo suman respuestas de preguntas cerradas: el puntaje no delata la correcta mientras está abierta.
  ranking: db.query<Row, [number]>(`
    SELECT p.email, p.nick, COALESCE(SUM(a.points), 0) AS score, COALESCE(SUM(a.correct), 0) AS good,
           COUNT(a.q) - COALESCE(SUM(a.correct), 0) AS bad
    FROM participants p
    LEFT JOIN (SELECT a.* FROM answers a JOIN runs r ON r.session_id = a.session_id AND r.q = a.q
               WHERE r.closed_at IS NOT NULL) a ON a.session_id = p.session_id AND a.email = p.email
    WHERE p.session_id = ? GROUP BY p.email ORDER BY score DESC, p.joined_at ASC`),
  run: db.query<Run, [number, string]>('SELECT opened_at, closed_at FROM runs WHERE session_id = ? AND q = ?'),
  closedRuns: db.query<{ q: string }, [number]>('SELECT q FROM runs WHERE session_id = ? AND closed_at IS NOT NULL ORDER BY closed_at'),
  counts: db.query<{ choice: number; n: number }, [number, string]>('SELECT choice, COUNT(*) AS n FROM answers WHERE session_id = ? AND q = ? GROUP BY choice'),
  answered: db.query<{ nick: string }, [number, string]>(
    'SELECT p.nick FROM answers a JOIN participants p ON p.session_id = a.session_id AND p.email = a.email WHERE a.session_id = ? AND a.q = ? ORDER BY a.at'),
  answerCount: db.query<{ n: number }, [number, string]>('SELECT COUNT(*) AS n FROM answers WHERE session_id = ? AND q = ?'),
  myAnswers: db.query<{ q: string; choice: number; points: number }, [number, string]>('SELECT q, choice, points FROM answers WHERE session_id = ? AND email = ?'),
  myAsks: db.query<{ n: number }, [number, string]>('SELECT COUNT(*) AS n FROM asks WHERE session_id = ? AND email = ?'),
  asks: db.query<{ id: number; text: string }, [number]>('SELECT id, text FROM asks WHERE session_id = ? AND hidden = 0 ORDER BY id DESC LIMIT 30'),
  participant: db.query<{ nick: string }, [number, string]>('SELECT nick FROM participants WHERE session_id = ? AND email = ?'),
  nickOwner: db.query<{ email: string }, [number, string, string]>('SELECT email FROM participants WHERE session_id = ? AND lower(nick) = lower(?) AND email <> ?'),
};

// ---------- Vistas ----------

type Ctx = { s: Session | null; status: SessionStatus; ranking: Row[]; top3: Ranked[]; question?: QuestionView; closed: string[] };

function questionView(sid: number, id: string): QuestionView | undefined {
  const q = questionById(id);
  const run = q && sql.run.get(sid, id);
  if (!q || !run) return;
  const view: QuestionView = {
    id, n: QUESTIONS.indexOf(q) + 1, total: QUESTIONS.length, text: q.text, options: q.options,
    status: run.closed_at ? 'closed' : 'open',
  };
  if (run.closed_at) {
    const counts = q.options.map(() => 0);
    for (const { choice, n } of sql.counts.all(sid, id)) counts[choice] = n;
    const total = counts.reduce((a, b) => a + b, 0);
    view.result = { correct: q.correct, counts, good: counts[q.correct], bad: total - counts[q.correct], explain: q.explain };
  }
  return view;
}

function context(): Ctx {
  const s = sql.current.get();
  if (!s) return { s: null, status: 'none', ranking: [], top3: [], closed: [] };
  const ranking = sql.ranking.all(s.id);
  return {
    s,
    status: s.ended_at ? 'ended' : 'live',
    ranking,
    top3: ranking.filter((r) => r.score > 0).slice(0, 3).map(({ nick, score }) => ({ nick, score })),
    question: s.stage_kind === 'question' && s.stage_q ? questionView(s.id, s.stage_q) : undefined,
    closed: sql.closedRuns.all(s.id).map((r) => r.q),
  };
}

function studentState(ctx: Ctx, email?: string): StudentState {
  const { s, ranking } = ctx;
  const state: StudentState = {
    t: 'state', session: ctx.status, stage: s?.stage_kind ?? 'lobby', top3: ctx.top3, history: [], asks: 0, maxAsks: MAX_ASKS,
  };
  if (!s || !email) return state;
  const idx = ranking.findIndex((r) => r.email === email);
  if (idx < 0) return state;
  const { nick, score, good, bad } = ranking[idx];
  state.me = { email, nick, score, good, bad, rank: idx + 1 } satisfies Me;
  const mine = new Map(sql.myAnswers.all(s.id, email).map((a) => [a.q, a]));
  if (ctx.question) {
    const a = mine.get(ctx.question.id);
    // La pregunta abierta no revela puntos: se ven al cerrar.
    state.question = { ...ctx.question, mine: a?.choice, points: ctx.question.result ? (a?.points ?? 0) : undefined };
  }
  state.history = ctx.closed.map((id) => {
    const q = questionById(id)!;
    const a = mine.get(id);
    return { text: q.text, options: q.options, correct: q.correct, mine: a?.choice, points: a?.points ?? 0 };
  });
  state.asks = sql.myAsks.get(s.id, email)?.n ?? 0;
  return state;
}

function hostState(ctx: Ctx): HostState {
  const { s, ranking, question } = ctx;
  return {
    t: 'host', session: ctx.status, stage: s?.stage_kind ?? 'lobby', q: s?.stage_q ?? undefined,
    question: s && question ? { ...question, answered: sql.answered.all(s.id, question.id).map((r) => r.nick) } : undefined,
    participants: ranking.length,
    top3: ctx.top3,
    asks: s ? sql.asks.all(s.id) : [],
  };
}

// ---------- Sockets ----------

type Data = { host: boolean; email?: string; nick?: string };
type WS = ServerWebSocket<Data>;
const sockets = new Set<WS>();
const send = (ws: WS, msg: ServerMsg) => ws.send(JSON.stringify(msg));

function broadcast() {
  const ctx = context();
  const host = JSON.stringify(hostState(ctx));
  for (const ws of sockets) ws.data.host ? ws.send(host) : send(ws, studentState(ctx, ws.data.email));
}
function notifyHosts(ctx = context()) {
  const host = JSON.stringify(hostState(ctx));
  for (const ws of sockets) if (ws.data.host) ws.send(host);
}

const live = () => {
  const s = sql.current.get();
  return s && !s.ended_at ? s : null;
};

/** Inscribe al alumno en la sesión. Devuelve un error legible o null. */
function enroll(sid: number, email: string, nick: string): string | null {
  if (sql.nickOwner.get(sid, nick, email)) return 'Ese apodo ya está en uso. Elige otro.';
  db.run(
    'INSERT INTO participants (session_id, email, nick, joined_at) VALUES (?, ?, ?, ?) ON CONFLICT (session_id, email) DO UPDATE SET nick = excluded.nick',
    [sid, email, nick, Date.now()],
  );
  return null;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function setStage(sid: number, kind: StageKind, q: string | null) {
  db.run('UPDATE sessions SET stage_kind = ?, stage_q = ? WHERE id = ?', [kind, q, sid]);
  if (kind !== 'question' || !q) return;
  const run = sql.run.get(sid, q);
  if (!run) db.run('INSERT INTO runs (session_id, q, opened_at) VALUES (?, ?, ?)', [sid, q, Date.now()]);
  // Si el presentador pasó de largo y vuelve, el reloj parte de nuevo mientras nadie haya respondido.
  else if (!run.closed_at && !sql.answerCount.get(sid, q)?.n) db.run('UPDATE runs SET opened_at = ? WHERE session_id = ? AND q = ?', [Date.now(), sid, q]);
}

/** Valida el stage que manda el deck. */
function parseStage(m: { kind: StageKind; q?: string }): { kind: StageKind; q: string | null } | null {
  if (!STAGES.includes(m.kind)) return null;
  if (m.kind !== 'question') return { kind: m.kind, q: null };
  return typeof m.q === 'string' && questionById(m.q) ? { kind: m.kind, q: m.q } : null;
}

function handleStudent(ws: WS, m: ClientMsg) {
  if (m.t === 'join') {
    const email = String(m.email ?? '').trim().toLowerCase();
    const nick = String(m.nick ?? '').replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim();
    if (email.length > 254 || !EMAIL.test(email)) return send(ws, { t: 'error', code: 'join', msg: 'Correo no válido.' });
    if (nick.length < 2 || nick.length > 20) return send(ws, { t: 'error', code: 'join', msg: 'El apodo debe tener entre 2 y 20 caracteres.' });
    const s = live();
    const err = s && enroll(s.id, email, nick);
    if (err) return send(ws, { t: 'error', code: 'join', msg: err });
    Object.assign(ws.data, { email, nick });
    send(ws, { t: 'joined', email, nick });
    const ctx = context();
    send(ws, studentState(ctx, email));
    return notifyHosts(ctx);
  }

  const s = live();
  const email = ws.data.email;
  if (!s || !email || !sql.participant.get(s.id, email)) return;

  if (m.t === 'answer') {
    const q = questionById(m.q);
    const run = q && sql.run.get(s.id, m.q);
    const ok = q && run && !run.closed_at && s.stage_kind === 'question' && s.stage_q === m.q;
    if (!ok || !Number.isInteger(m.choice) || m.choice < 0 || m.choice >= q.options.length) return;
    const correct = m.choice === q.correct;
    const elapsed = Math.min(Math.max(Date.now() - run.opened_at, 0), DECAY_MS);
    const points = correct ? Math.round(MAX_POINTS - ((MAX_POINTS - MIN_POINTS) * elapsed) / DECAY_MS) : 0;
    db.run('INSERT OR IGNORE INTO answers (session_id, q, email, choice, correct, points, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [s.id, m.q, email, m.choice, correct ? 1 : 0, points, Date.now()]);
  } else if (m.t === 'ask') {
    const text = String(m.text ?? '').replace(/[\p{Cc}]/gu, ' ').trim().slice(0, 280);
    if (!text || s.stage_kind !== 'final' || (sql.myAsks.get(s.id, email)?.n ?? 0) >= MAX_ASKS) return;
    db.run('INSERT INTO asks (session_id, email, text, at) VALUES (?, ?, ?, ?)', [s.id, email, text, Date.now()]);
  } else return;

  const ctx = context();
  send(ws, studentState(ctx, email));
  notifyHosts(ctx);
}

function handleHost(m: ClientMsg) {
  const s = live();
  switch (m.t) {
    case 'start': {
      const stage = parseStage(m);
      if (!stage) return;
      const now = Date.now();
      db.transaction(() => {
        if (s) db.run('UPDATE sessions SET ended_at = ? WHERE id = ?', [now, s.id]);
        const id = Number(db.run('INSERT INTO sessions (started_at) VALUES (?)', [now]).lastInsertRowid);
        setStage(id, stage.kind, stage.q);
        // Los alumnos que ya dejaron su correo entran solos a la sesión nueva.
        for (const other of sockets) {
          const { email, nick } = other.data;
          if (!other.data.host && email && nick) {
            const err = enroll(id, email, nick);
            if (err) send(other, { t: 'error', code: 'join', msg: err });
          }
        }
      })();
      break;
    }
    case 'stage': {
      const stage = parseStage(m);
      if (!s || !stage) return;
      setStage(s.id, stage.kind, stage.q);
      break;
    }
    case 'close':
      if (!s || s.stage_kind !== 'question' || !s.stage_q) return;
      db.run('UPDATE runs SET closed_at = ? WHERE session_id = ? AND q = ? AND closed_at IS NULL', [Date.now(), s.id, s.stage_q]);
      break;
    case 'end':
      if (!s) return;
      db.run('UPDATE sessions SET ended_at = ? WHERE id = ?', [Date.now(), s.id]);
      break;
    case 'hide':
      if (!s) return;
      db.run('UPDATE asks SET hidden = 1 WHERE id = ? AND session_id = ?', [m.id, s.id]);
      return notifyHosts();
    default:
      return;
  }
  broadcast();
}

function keyMatches(key: unknown) {
  if (!KEY || typeof key !== 'string') return false;
  const a = Buffer.from(key);
  const b = Buffer.from(KEY);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------- HTTP ----------

const gzipCache = new Map<string, Uint8Array<ArrayBuffer>>();
const COMPRESSIBLE = /^(text\/|application\/(javascript|json|xml)|image\/svg)/;

async function serveStatic(req: Request, pathname: string): Promise<Response> {
  let rel: string;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return new Response('Solicitud inválida', { status: 400 });
  }
  const path = join(DIST, rel.endsWith('/') ? `${rel}index.html` : rel);
  if (path !== DIST && !path.startsWith(DIST + sep)) return new Response('No encontrado', { status: 404 });
  const file = Bun.file(path);
  if (!(await file.exists())) {
    // Igual que nginx (try_files $uri/): /presentador → /presentador/
    if (!rel.endsWith('/') && (await Bun.file(join(path, 'index.html')).exists())) {
      return new Response(null, { status: 301, headers: { Location: `${pathname}/` } });
    }
    return new Response('No encontrado', { status: 404 });
  }
  const headers: Record<string, string> = { 'Content-Type': file.type };
  if (pathname.startsWith('/_astro/')) headers['Cache-Control'] = 'public, max-age=31536000, immutable';
  if (COMPRESSIBLE.test(file.type) && req.headers.get('accept-encoding')?.includes('gzip')) {
    let body = gzipCache.get(path);
    if (!body) gzipCache.set(path, (body = Bun.gzipSync(await file.bytes()) as Uint8Array<ArrayBuffer>));
    return new Response(body, { headers: { ...headers, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } });
  }
  return new Response(file, { headers });
}

const server = Bun.serve({
  port: PORT,
  async fetch(req, server) {
    const { pathname } = new URL(req.url);
    if (pathname === '/ws') {
      return server.upgrade(req, { data: { host: false } }) ? undefined : new Response('Se esperaba WebSocket', { status: 426 });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response(null, { status: 405 });
    return serveStatic(req, pathname);
  },
  websocket: {
    data: {} as Data,
    maxPayloadLength: 4096,
    open(ws) {
      sockets.add(ws);
      send(ws, studentState(context()));
    },
    close(ws) {
      sockets.delete(ws);
    },
    message(ws, raw) {
      let m: ClientMsg;
      try {
        m = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (m?.t === 'host') {
        const ok = keyMatches(m.key);
        ws.data.host = ok;
        send(ws, ok ? hostState(context()) : { t: 'error', code: 'key', msg: 'Clave de presentador inválida.' });
      } else if (ws.data.host) handleHost(m);
      else handleStudent(ws, m);
    },
  },
});

console.log(`ia-fundamentals en :${server.port} · dist=${DIST} · db=${DB_PATH}`);
