export type DeckState = { i: number; step: number };

type StepEl = HTMLElement | SVGElement;
const CHANNEL = 'ia-fundamentals-deck';
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Escala el escenario 1920×1080 para que quepa en `box`. */
export function fitStage(stage: HTMLElement, box: HTMLElement) {
  const fit = () => stage.style.setProperty('--scale', String(Math.min(box.clientWidth / 1920, box.clientHeight / 1080)));
  new ResizeObserver(fit).observe(box);
  fit();
}

/** Muestra los elementos con data-step <= step y oculta los con data-step-out <= step. */
export function applySteps(slide: HTMLElement, step: number) {
  slide.querySelectorAll<StepEl>('[data-step]').forEach((el) => el.classList.toggle('on', Number(el.dataset.step) <= step));
  slide.querySelectorAll<StepEl>('[data-step-out]').forEach((el) => el.classList.toggle('off', Number(el.dataset.stepOut) <= step));
}

function parseHash(): DeckState | null {
  const m = location.hash.match(/^#(\d+)(?:\.(\d+))?$/);
  return m ? { i: Number(m[1]) - 1, step: Number(m[2] ?? 0) } : null;
}

/**
 * Navegación del deck. Sincroniza con otras ventanas (deck ↔ presentador) por BroadcastChannel.
 * `main`: la ventana principal escribe el hash (#slide.paso) y abre el presentador con P.
 */
export function initDeck(stage: HTMLElement, opts: { main: boolean; onChange?: (s: DeckState, slides: HTMLElement[], maxSteps: number[]) => void }) {
  const slides = [...stage.querySelectorAll<HTMLElement>(':scope > .slide')];
  const maxSteps = slides.map((s) => {
    let max = 0;
    s.querySelectorAll<StepEl>('[data-step], [data-step-out]').forEach((el) => {
      max = Math.max(max, Number(el.dataset.step ?? 0), Number(el.dataset.stepOut ?? 0));
    });
    return max;
  });
  const section = stage.querySelector<HTMLElement>('[data-sb-section]');
  const count = stage.querySelector<HTMLElement>('[data-sb-count]');
  const progress = stage.querySelector<HTMLElement>('[data-progress]');
  const bc = new BroadcastChannel(CHANNEL);
  let state: DeckState = { i: -1, step: 0 };

  function go(next: DeckState, broadcast = true) {
    const i = clamp(next.i, 0, slides.length - 1);
    const step = clamp(next.step, 0, maxSteps[i]);
    if (i === state.i && step === state.step) return;
    if (i !== state.i) slides.forEach((s, idx) => s.classList.toggle('active', idx === i));
    state = { i, step };
    applySteps(slides[i], step);
    if (section) section.textContent = slides[i].dataset.section ?? '';
    if (count) count.textContent = `${String(i + 1).padStart(2, '0')} / ${slides.length}`;
    if (progress) progress.style.width = `${((i + 1) / slides.length) * 100}%`;
    if (opts.main) history.replaceState(null, '', `#${i + 1}${step ? `.${step}` : ''}`);
    if (broadcast) bc.postMessage(state);
    opts.onChange?.(state, slides, maxSteps);
  }

  const next = () =>
    state.step < maxSteps[state.i] ? go({ i: state.i, step: state.step + 1 }) : go({ i: state.i + 1, step: 0 });
  const prev = () =>
    state.step > 0 ? go({ i: state.i, step: state.step - 1 }) : state.i > 0 && go({ i: state.i - 1, step: maxSteps[state.i - 1] });

  bc.onmessage = (e: MessageEvent<DeckState>) => go(e.data, false);
  addEventListener('hashchange', () => opts.main && go(parseHash() ?? state));
  addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || t.closest('input, textarea, select, [contenteditable]')) return;
    const onButton = t.closest('button') !== null;
    switch (e.key) {
      case ' ':
      case 'Enter':
        if (onButton) return;
        next();
        break;
      case 'ArrowRight':
      case 'ArrowDown':
      case 'PageDown':
        next();
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
      case 'PageUp':
      case 'Backspace':
        prev();
        break;
      case 'Home':
        go({ i: 0, step: 0 });
        break;
      case 'End':
        go({ i: slides.length - 1, step: maxSteps[slides.length - 1] });
        break;
      case 'f':
        document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
        break;
      case 'p':
        if (opts.main) window.open('/presentador/', 'presentador', 'width=1400,height=900');
        break;
      default:
        return;
    }
    e.preventDefault();
  });

  go((opts.main && parseHash()) || { i: 0, step: 0 }, false);
  // El presentador recién abierto pide el estado actual a la ventana principal.
  if (opts.main) bc.addEventListener('message', (e) => e.data === 'hello' && bc.postMessage(state));
  else bc.postMessage('hello');
  return { next, prev };
}
