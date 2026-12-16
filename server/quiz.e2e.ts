/**
 * Prueba de punta a punta del quiz: levanta server/index.ts con una base temporal y juega una sesión
 * con un host y varios alumnos por WebSocket. Correr con `pnpm test`.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QUESTIONS } from '../src/quiz/questions.ts';
import type { ClientMsg, ServerMsg } from '../src/quiz/protocol.ts';

type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;

const dir = mkdtempSync(join(tmpdir(), 'quiz-e2e-'));
const PORT = 20000 + Math.floor(Math.random() * 20000);
const env = { ...process.env, PORT: String(PORT), QUIZ_DB: join(dir, 'quiz.db'), QUIZ_KEY: 'k3y', DIST: dir };
const startServer = async () => {
  const proc = Bun.spawn(['bun', join(import.meta.dir, 'index.ts')], { env, stdout: 'ignore', stderr: 'inherit' });
  for (let i = 0; i < 50 && !(await fetch(`http://localhost:${PORT}/`).catch(() => null)); i++) await Bun.sleep(100);
  return proc;
};
let server = await startServer();

function check(cond: unknown, label: string) {
  if (!cond) {
    console.error(`FALLA  ${label}`);
    server.kill();
    rmSync(dir, { recursive: true, force: true });
    process.exit(1);
  }
  console.log(`ok     ${label}`);
}

async function client() {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const msgs: ServerMsg[] = [];
  let waiters: { test: (m: ServerMsg) => boolean; done: (m: ServerMsg) => void }[] = [];
  ws.onmessage = (e) => {
    const m: ServerMsg = JSON.parse(String(e.data));
    msgs.push(m);
    waiters = waiters.filter((w) => !(w.test(m) && (w.done(m), true)));
  };
  const opened = Promise.withResolvers<void>();
  ws.onopen = () => opened.resolve();
  await opened.promise;
  return {
    send: (m: ClientMsg) => ws.send(JSON.stringify(m)),
    last: <T extends ServerMsg['t']>(t: T) => msgs.findLast((m): m is Of<T> => m.t === t)!,
    /** Espera el próximo mensaje de tipo `t` que cumpla `test`. */
    next<T extends ServerMsg['t']>(t: T, test: (m: Of<T>) => boolean = () => true) {
      const { promise, resolve, reject } = Promise.withResolvers<Of<T>>();
      waiters.push({ test: (m) => m.t === t && test(m as Of<T>), done: (m) => resolve(m as Of<T>) });
      setTimeout(() => reject(new Error(`sin mensaje "${t}" esperado`)), 2000);
      return promise;
    },
  };
}

const [q1, q2, q3] = QUESTIONS;
const wrong = (correct: number) => (correct + 1) % 4;

try {
  const intruder = await client();
  intruder.send({ t: 'host', key: 'nope' });
  check((await intruder.next('error')).code === 'key', 'clave de presentador errónea rechazada');
  intruder.send({ t: 'start', kind: 'lobby' });

  const host = await client();
  host.send({ t: 'host', key: 'k3y' });
  check((await host.next('host')).session === 'none', 'host aceptado; el start sin clave no creó sesión');

  // El orden de conexión decide quién se queda con un apodo repetido.
  const ana = await client();
  const beto = await client();
  const copia = await client();
  const otro = await client();
  ana.send({ t: 'join', email: ' Ana@Uni.CL ', nick: 'Ana' });
  check((await ana.next('joined')).email === 'ana@uni.cl', 'correo normalizado');
  beto.send({ t: 'join', email: 'beto@uni.cl', nick: 'Beto' });
  await beto.next('joined');
  copia.send({ t: 'join', email: 'copia@uni.cl', nick: 'ana' });
  await copia.next('joined');
  otro.send({ t: 'join', email: 'no-es-correo', nick: 'Otro' });
  check((await otro.next('error')).code === 'join', 'correo inválido rechazado');
  otro.send({ t: 'join', email: 'otro@uni.cl', nick: 'X' });
  check((await otro.next('error')).msg.includes('apodo'), 'apodo de 1 carácter rechazado');

  const copiaError = copia.next('error');
  host.send({ t: 'start', kind: 'lobby' });
  check((await ana.next('state', (m) => m.session === 'live')).me?.nick === 'Ana', 'alumno con correo previo inscrito al lanzar');
  check((await copiaError).msg.includes('apodo'), 'apodo repetido sin distinguir mayúsculas rechazado');

  ana.send({ t: 'stage', kind: 'question', q: q1.id });
  ana.send({ t: 'close' });
  await Bun.sleep(150);
  check(ana.last('state').stage === 'lobby', 'un alumno no controla el quiz');

  host.send({ t: 'stage', kind: 'question', q: q1.id });
  const open = await ana.next('state', (m) => m.stage === 'question');
  check(open.question?.status === 'open' && !open.question.result, 'pregunta abierta sin la correcta');
  ana.send({ t: 'answer', q: q1.id, choice: q1.correct });
  const answered = await ana.next('state', (m) => m.question?.mine !== undefined);
  check(answered.me?.score === 0 && answered.question?.points === undefined, 'puntaje oculto mientras la pregunta está abierta');
  beto.send({ t: 'answer', q: q1.id, choice: wrong(q1.correct) });
  await beto.next('state', (m) => m.question?.mine !== undefined);
  ana.send({ t: 'answer', q: q1.id, choice: wrong(q1.correct) });
  beto.send({ t: 'answer', q: q1.id, choice: 9 });
  await Bun.sleep(150);
  check(host.last('host').question?.answered.join() === 'Ana,Beto', 'el host ve quién respondió, en orden');

  host.send({ t: 'close' });
  const closed = await ana.next('state', (m) => m.question?.status === 'closed');
  const result = closed.question!.result!;
  check(result.correct === q1.correct && result.good === 1 && result.bad === 1, 'al cerrar: correcta, 1 buena, 1 mala');
  check(closed.question!.mine === q1.correct, 'la segunda respuesta del mismo alumno se ignora');
  check(closed.question!.points! >= 990, `respuesta inmediata ≈ 1000 puntos (${closed.question!.points})`);
  check(closed.me!.score === closed.question!.points && closed.top3[0].nick === 'Ana', 'ranking al cerrar');
  beto.send({ t: 'answer', q: q1.id, choice: q1.correct });
  await Bun.sleep(150);
  check(beto.last('state').question?.mine === wrong(q1.correct), 'no se responde una pregunta cerrada');

  // Pasar de largo por una pregunta sin respuestas no castiga: el reloj parte de nuevo al volver.
  host.send({ t: 'stage', kind: 'question', q: q2.id });
  await beto.next('state', (m) => m.question?.id === q2.id);
  await Bun.sleep(1500);
  host.send({ t: 'stage', kind: 'lobby' });
  await beto.next('state', (m) => m.stage === 'lobby');
  host.send({ t: 'stage', kind: 'question', q: q2.id });
  await beto.next('state', (m) => m.question?.id === q2.id);
  beto.send({ t: 'answer', q: q2.id, choice: q2.correct });
  await beto.next('state', (m) => m.question?.mine !== undefined);
  host.send({ t: 'close' });
  const back = await beto.next('state', (m) => m.question?.status === 'closed');
  check(back.question!.points! >= 990, `reloj reiniciado al volver a la pregunta (${back.question!.points})`);
  check(back.history.length === 2 && back.me?.good === 1 && back.me.bad === 1, 'historial y buenas/malas del alumno');

  host.send({ t: 'stage', kind: 'question', q: q3.id });
  await ana.next('state', (m) => m.question?.id === q3.id);
  await Bun.sleep(2000);
  ana.send({ t: 'answer', q: q3.id, choice: q3.correct });
  await ana.next('state', (m) => m.question?.mine !== undefined);
  host.send({ t: 'close' });
  const slow = await ana.next('state', (m) => m.question?.status === 'closed');
  check(slow.question!.points! >= 930 && slow.question!.points! <= 952, `a los 2 s vale ≈ 950 (${slow.question!.points})`);

  ana.send({ t: 'ask', text: 'antes del final' });
  host.send({ t: 'stage', kind: 'final' });
  await ana.next('state', (m) => m.stage === 'final');
  for (let i = 0; i < 7; i++) ana.send({ t: 'ask', text: `pregunta ${i}` });
  await Bun.sleep(300);
  const asks = host.last('host').asks;
  check(asks.length === 5 && ana.last('state').asks === 5, 'máximo 5 preguntas por alumno y ninguna antes del final');
  host.send({ t: 'hide', id: asks[0].id });
  check((await host.next('host', (m) => m.asks.length === 4)).asks.every((a) => a.id !== asks[0].id), 'el host oculta una pregunta');

  host.send({ t: 'end' });
  check((await ana.next('state', (m) => m.session === 'ended')).me!.score > 0, 'al cerrar el cuestionario se conserva el puntaje');

  server.kill();
  await server.exited;
  server = await startServer();
  const again = await client();
  again.send({ t: 'join', email: 'beto@uni.cl', nick: 'Beto' });
  const restored = await again.next('state', (m) => m.me !== undefined);
  check(restored.session === 'ended' && restored.me!.score === back.question!.points, 'el estado sobrevive a un reinicio');
} catch (e) {
  check(false, String(e));
}

server.kill();
rmSync(dir, { recursive: true, force: true });
console.log('todo ok');
process.exit(0);
