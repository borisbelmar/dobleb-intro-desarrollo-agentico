import { renderSVG } from 'uqr';
import { connectQuiz } from './quiz-socket';
import type { HostState, StageKind } from '../quiz/protocol';

const KEY_STORE = 'ia-fundamentals-host';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** QR y URL de /live/ según el host actual: dev y producción apuntan a sí mismos. */
export function fillQr(root: ParentNode) {
  const url = `${location.origin}/live/`;
  root.querySelectorAll('[data-quiz-qr]').forEach((el) => (el.innerHTML = renderSVG(url, { border: 2 })));
  root.querySelectorAll('[data-quiz-url]').forEach((el) => (el.textContent = `${location.host}/live`));
}

/**
 * Controles del presentador. La clave llega una vez por `?host=CLAVE` y queda en localStorage;
 * sin clave el deck es solo lectura y las slides del quiz muestran su contenido estático.
 */
export function initQuizHost(stage: HTMLElement) {
  fillQr(stage);
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get('host');
  if (fromUrl !== null) {
    localStorage.setItem(KEY_STORE, fromUrl);
    params.delete('host');
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
  }
  const key = localStorage.getItem(KEY_STORE);
  if (!key) return { onSlide() {} };

  let state: HostState | null = null;
  let slide: HTMLElement | null = null;
  let want: { kind: StageKind; q?: string } = { kind: 'lobby' };
  let pending = '';

  const sock = connectQuiz({
    open: () => sock.send({ t: 'host', key }),
    message(m) {
      if (m.t === 'error' && m.code === 'key') {
        localStorage.removeItem(KEY_STORE);
        alert(m.msg);
      }
      if (m.t !== 'host') return;
      document.documentElement.classList.add('quiz-host');
      state = m;
      pending = '';
      sync();
      render();
    },
  });

  /** El servidor sigue la slide del deck: le avisa cada vez que cambia el tipo de slide. */
  function sync() {
    const id = `${want.kind}:${want.q ?? ''}`;
    if (state?.session !== 'live' || id === `${state.stage}:${state.q ?? ''}` || id === pending) return;
    pending = id;
    sock.send({ t: 'stage', ...want });
  }

  stage.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const live = state?.session === 'live';
    if (t.closest('[data-start]') && (!live || confirm('Hay un cuestionario en curso. ¿Lanzar uno nuevo? El ranking parte de cero.'))) {
      sock.send({ t: 'start', ...want });
    } else if (t.closest('[data-close]')) {
      sock.send({ t: 'close' });
    } else if (t.closest('[data-end]') && confirm('¿Cerrar el cuestionario? Los alumnos ven su resultado final.')) {
      sock.send({ t: 'end' });
    } else if (t.closest<HTMLElement>('[data-ask-id]')) {
      sock.send({ t: 'hide', id: Number(t.closest<HTMLElement>('[data-ask-id]')!.dataset.askId) });
    }
  });

  function render() {
    if (!state || !slide) return;
    const live = state.session === 'live';
    const top3 = state.top3.length
      ? `<ol class="top3">${state.top3.map((r) => `<li><span>${esc(r.nick)}</span><b>${r.score}</b></li>`).join('')}</ol>`
      : '<p class="muted small">Sin puntajes todavía.</p>';

    const join = slide.querySelector<HTMLElement>('[data-quiz-join]');
    if (join) {
      join.querySelector('[data-join-status]')!.textContent = live
        ? `En curso · ${state.participants} participante${state.participants === 1 ? '' : 's'}`
        : 'Sin cuestionario activo';
      join.querySelector('[data-start]')!.textContent = live ? 'Lanzar uno nuevo' : 'Lanzar cuestionario';
    }

    const quiz = slide.querySelector<HTMLElement>('[data-quiz-q]');
    if (quiz) {
      const q = live && state.question?.id === quiz.dataset.quizQ ? state.question : undefined;
      const result = q?.result;
      quiz.classList.toggle('quiz-on', !!q);
      quiz.classList.toggle('closed', !!result);
      quiz.querySelectorAll<HTMLElement>('[data-opt]').forEach((opt, i) => {
        opt.classList.toggle('hi', result?.correct === i);
        opt.classList.toggle('dim', !!result && result.correct !== i);
        opt.querySelector('[data-count]')!.textContent = result ? String(result.counts[i]) : '';
      });
      quiz.querySelector('[data-explain]')!.textContent = result?.explain ?? '';
      const close = quiz.querySelector<HTMLButtonElement>('[data-close]')!;
      close.hidden = !q;
      close.disabled = !!result;
      close.textContent = result ? 'Encuesta cerrada' : 'Cerrar encuesta';
      if (q) {
        quiz.querySelector('[data-live]')!.innerHTML = result
          ? `<div class="quiz-stats"><div><b>${result.good}</b><span>buenas</span></div><div class="bad"><b>${result.bad}</b><span>malas</span></div></div>
             <p class="label">Top 3</p>${top3}`
          : `<p class="quiz-count"><b>${q.answered.length}</b> respuesta${q.answered.length === 1 ? '' : 's'}</p>
             <div class="chips">${q.answered.slice(-18).reverse().map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div>`;
      }
    }

    const final = slide.querySelector<HTMLElement>('[data-quiz-final]');
    if (final) {
      const on = state.session !== 'none';
      final.classList.toggle('quiz-on', on);
      if (on) {
        final.querySelector('[data-asks]')!.innerHTML = state.asks.length
          ? state.asks.map((a) => `<li data-ask-id="${a.id}" title="Clic para ocultar">${esc(a.text)}</li>`).join('')
          : '<li class="empty">Todavía no llegan preguntas.</li>';
        final.querySelector('[data-final-live]')!.innerHTML =
          `<p class="label">Top 3</p>${top3}<p class="muted small">${state.participants} participantes</p>`;
      }
      const end = final.querySelector<HTMLButtonElement>('[data-end]')!;
      end.disabled = !live;
      end.textContent = live ? 'Cerrar cuestionario' : 'Cuestionario cerrado';
    }
  }

  return {
    /** Llamar en cada cambio de slide o paso del deck. */
    onSlide(next: HTMLElement) {
      slide = next;
      const q = next.querySelector<HTMLElement>('[data-quiz-q]')?.dataset.quizQ;
      want = q ? { kind: 'question', q } : next.querySelector('[data-quiz-final]') ? { kind: 'final' } : { kind: 'lobby' };
      sync();
      render();
    },
  };
}
