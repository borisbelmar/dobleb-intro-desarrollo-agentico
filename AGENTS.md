# ia-fundamentals — Agent Guidelines

Presentación "Desarrollo potenciado por agentes": clase introductoria de 90 min, online, para primer año de ingeniería informática (Chile). Astro 7, una slide = un componente, más un quiz en vivo (Bun + WebSocket + SQLite) que los alumnos juegan desde el celular. Publicada en https://ia-fundamentals.dobleb.cl.

## Comandos

```bash
pnpm dev               # http://localhost:4321 — Astro 7 se daemoniza: detener con `pnpm astro dev stop`
pnpm dev:quiz          # servidor del quiz en :8787 con QUIZ_KEY=dev; `pnpm dev` le pasa /ws por proxy
pnpm build             # dist/ estático
pnpm start             # server/index.ts: sirve dist/ + /ws, igual que producción (puerto 8787 si no hay PORT)
pnpm test              # prueba de punta a punta del quiz (levanta el servidor con una base temporal)
pnpm check             # astro check + tsc -p server. Requiere TypeScript 6: astro check no soporta TS 7
```

Atajos del deck: flechas / PageDown / PageUp avanzan y retroceden (incluye pasos), `P` abre `/presentador/`, `F` pantalla completa, `Home`/`End`. La URL `#14.2` es slide 14, paso 2.

## Estructura

```
src/
  slides/NN-seccion/NN-slug.astro   ← una slide por archivo; el orden es alfabético por ruta
  lib/slides.ts                     ← carga por glob; SECTIONS mapea carpeta → nombre visible
  components/
    Slide.astro                     ← contenido de la slide (título, cuerpo, slot "notes")
    Stage.astro                     ← escenario 1920×1080 + statusbar + progreso (lo usan ambas páginas)
    Window.astro                    ← ventana estilo macOS; con `code` + `lang` resalta con Shiki
    LayersDiagram.astro             ← diagrama de capas (props: highlight, reveal)
    Decode.astro                    ← efecto decode del sitio, sin JS
    TempSampler.astro               ← widget de temperatura (JS vanilla)
    QuizQuestion.astro              ← slide de una pregunta del quiz (prop: id)
  scripts/deck.ts                   ← navegación, pasos, hash, sync por BroadcastChannel
  scripts/quiz-host.ts              ← controles del presentador en el deck + QR
  scripts/quiz-socket.ts            ← WebSocket con reconexión (deck y alumnos)
  quiz/questions.ts                 ← preguntas; `correct` solo lo usa el servidor
  quiz/protocol.ts                  ← mensajes del WebSocket (tipos compartidos)
  pages/index.astro                 ← deck
  pages/presentador.astro           ← notas, vista previa, cronómetro
  pages/live.astro                  ← app del alumno (/live/)
  styles/global.css                 ← tokens + todas las clases utilitarias
server/index.ts                     ← Bun: sirve dist/, WebSocket /ws y SQLite
server/quiz.e2e.ts                  ← `pnpm test`
GLOSSARY.md                         ← vocabulario canónico de la clase
```

- Nueva slide: crear el archivo, no se registra en ningún lado. Reordenar = renombrar.
- Nueva sección: crear la carpeta `NN-slug/` **y** agregarla a `SECTIONS` en `src/lib/slides.ts`; si falta, el build falla a propósito.

## Escribir una slide

```astro
---
import Slide from '../../components/Slide.astro';
import Window from '../../components/Window.astro';
const code = `def promedio(notas, pesos):
    ...`;
---
<Slide title='Título con <span class="accent">acento</span>'>
  <p class="lead">Una idea por slide.</p>
  <div data-step="1"><Window title="notas.py" code={code} lang="python" /></div>
  <Fragment slot="notes">
    <p>Qué decir, transición y tiempo aproximado.</p>
  </Fragment>
</Slide>
```

- `layout`: `default` (título arriba), `center` (statement centrado, sin título), `cover` (portada y cierre, sin kicker).
- Notas del presentador obligatorias en cada slide.
- Pasos: `data-step="n"` aparece en la pulsación n; `data-step-out="n"` desaparece en la n. Funciona en SVG. `Window` no reenvía atributos: envolverla en un `<div data-step>`.
- El kicker `NN // SECCIÓN` y la statusbar salen de la carpeta; no escribirlos a mano.
- Clases disponibles (global.css): `.lead .statement .muted .small .mono .accent .warn .danger .label .big`, `ul.list`/`ol.list`, `.row .grid-2 .grid-3 .grid-4 .fill`, `.card(.hi/.warn/.danger)`, `.tag(.muted/.warn)`, `.callout(.warn)`, `table.t`, `.flow .node(.hi) .arrow`, `.toks`, `.chat .msg(.sys/.user/.ai/.tool)`, dentro de ventana `.prompt .out .ok .err .hl`, `.cursor`, `.rgb-idle`.
- Layout propio: `<style>` con scope en la slide, solo con `var(--…)`. Nunca hex fuera de `:root`.

## Escenario y tamaños

- Lienzo fijo 1920×1080 escalado al viewport. Área útil bajo el título ≈ 1640×700 px.
- Texto `p/li` 34px (~48px por línea), texto en `.card` 28px, código mono 26px (~39px por línea, ~15.6px por carácter).
- Código: ≤ ~45 caracteres por línea en media columna, ≤ ~95 a ancho completo, ≤ 14 líneas por ventana.
- Mínimo 26px en cualquier texto visible: la clase se comparte por video y la compresión borra lo fino. Máximo ~6 bullets.

## Trampas conocidas

- `.slide p` (34px) le gana a una clase simple. Las utilidades que se usan en `<p>` van prefijadas `.slide .x` en global.css (`.statement`, `.label`, `.big`, `.callout`); una utilidad nueva de tipografía necesita lo mismo.
- En el markup de Astro `{` abre una expresión: JSON, código y llaves literales van en constantes del frontmatter.
- El presentador clona el DOM de la slide siguiente para la vista previa: los widgets se inicializan con `querySelectorAll` al cargar y en la copia quedan estáticos. Eso es esperado.
- Las animaciones CSS se reinician al mostrarse la slide (pasa de `display: none` a `block`); por eso `Decode` no necesita JS.
- Con `pnpm dev`, el HMR recarga la página y corta scripts largos del navegador: verificar con el sitio quieto.
- `tsconfig.json` tiene `types: []` y excluye `server/`: los tipos de Bun pisan los del DOM (`addEventListener` deja de tipar `KeyboardEvent`). El servidor se revisa con `server/tsconfig.json`.
- `.msg` es la burbuja del chat en global.css: no reutilizar ese nombre en otras páginas.
- El servidor guarda en memoria el gzip de cada archivo de `dist/`: después de `pnpm build`, reiniciar `pnpm start`.
- Probar varios alumnos en un mismo navegador: las pestañas comparten localStorage, así que todas toman la última identidad guardada.

## Quiz en vivo

```mermaid
sequenceDiagram
  participant D as Deck (host)
  participant S as server/index.ts
  participant A as Alumnos /live/
  D->>S: host(clave), start
  D->>S: stage(slide actual)
  S->>A: estado (pregunta abierta)
  A->>S: answer
  S->>D: quién respondió
  D->>S: close
  S->>A: correcta, puntos, top 3
```

- **Clave del presentador**: abrir el deck una vez con `?host=CLAVE` (la de `QUIZ_KEY`); queda en localStorage y se borra de la URL. Sin clave no aparecen los botones y las slides del quiz se ven estáticas. Clave errónea: alerta y se borra.
- **Sesión**: "Lanzar cuestionario" en `00-apertura/02-participa` crea una sesión nueva (cierra la anterior; el ranking parte de cero). Termina con "Cerrar cuestionario" en `09-brujula/05-preguntas`. El estado vive en SQLite: un redeploy en plena clase no lo pierde.
- **El servidor sigue la slide del deck**: en una slide con `[data-quiz-q]` la pregunta se abre para los alumnos; en `[data-quiz-final]` ven su resultado y el cuadro de preguntas; en cualquier otra, su puntaje, top 3 e historial. Si pasas de largo por una pregunta y nadie respondió, al volver el reloj parte de nuevo.
- **Puntaje**: correcta = 1000 si es instantánea, baja lineal hasta 500 a los 20 s; incorrecta 0. Solo suman preguntas cerradas, así el puntaje no delata la correcta.
- **Alumnos**: cualquier correo válido + apodo (2–20 caracteres, único por sesión). No hay verificación del correo. Máximo 5 preguntas al profe por alumno; en la slide final, clic en una pregunta la oculta.
- **Agregar una pregunta**: sumarla a `src/quiz/questions.ts` (texto ≤ 90 caracteres, alternativas ≤ 48) y crear `src/slides/NN-seccion/NN-quiz.astro` con `<QuizQuestion id="qN" />`. Las alternativas correctas están en el repo público.

## Estilo

- Tokens de dobleb.cl (`../dobleb-website-v2/DESIGN.md`): fondo `#0d1117`, acento verde `#5eff8a` como único acento, Inter + JetBrains Mono (descargadas en build con la API `fonts` de Astro).
- Sin scanlines, parpadeo, banda de glitch ni viñeta: con video comprimido se ven como ruido. Glitch/decode solo en portada y cierre.
- Sin Tailwind: CSS propio y estilos con scope.

## Contenido y voz

- Español. Tuteo en las slides ("Pruébalo"). Frases cortas, sin signos de exclamación, sin emoji. Palabras clave en `<code>`.
- `GLOSSARY.md` manda. Término en inglés entre paréntesis la primera vez (herramienta (tool), arnés (harness), ventana de contexto (context window)).
- Decisiones de vocabulario ya tomadas:
  - **practicante**, no "pasante" (analogía del LLM: practicante brillante con amnesia anterógrada).
  - **Skill = runbook**: "escrito una vez, invocado siempre igual". Nunca "receta": en el blog del autor es algo negativo.
  - **Arnés** = "todo lo que no es el modelo". **Agente** = objetivo + herramientas + bucle con verificación + límites; es un espectro, no una caja.
  - **bucle**, no "loop". **Orquestación** = solo coordinar varios agentes. **Herramienta** = solo lo que el agente llama; ChatGPT o Copilot son "productos".
- Hilo conductor: calculadora de notas chilena (1.0–7.0, aprueba con 4.0, Prueba 1 30% / Prueba 2 30% / Proyecto 40%).
  - Ojo: en Python `round(3.95, 1)` da `4.0`. El bug real es `promedio([3.8, 4.1], [1, 1])` → `3.9499999999999997` → `round` → `3.9`. La corrección es `Decimal` con `ROUND_HALF_UP`.
- Lecturas: posts del autor en dobleb.cl (`/es/blog/...`) más canónicas (arXiv 1706.03762, Anthropic context engineering, Chroma context rot, modelcontextprotocol.io, agentskills.io).

## Datos con fecha

Modelos, precios, planes y ofertas están **verificados al 16-dic-2026** y envejecen en semanas. Viven en `03-modelos/04-costo`, `05-proveedores`, `06-lineup`, `08-arneses/02-panorama` y `09-brujula/01-suscripcion`. Al actualizarlos, cambiar también la fecha visible.

- Google AI Plus gratis para universitarios en Chile vence el **31-dic-2026**: quitar el aviso de `09-brujula/01-suscripcion` después de esa fecha.
- Copilot Student está marcado "verificar": no se pudo confirmar si sigue aceptando altas nuevas.
- Gemini CLI ya no sirve con cuentas personales (desde 18-jun-2026); el reemplazo es Antigravity CLI (`agy`).

## Demo en vivo

`08-arneses/04-demo` es solo el título "Demo en vivo": el contenido lo decide el presentador en el momento. Si la demo es la calculadora de notas, ojo: el `AGENTS.md` de ejemplo de `06-anatomia/02-instrucciones` incluye la regla `ROUND_HALF_UP` y con ella el agente acierta a la primera, sin bucle de error y corrección.

## Verificación

1. `pnpm check` y `pnpm build` sin errores; `pnpm test` si se toca el quiz.
2. Visual: `pnpm dev`, abrir `http://localhost:4321/#N.99` (paso máximo) para cada slide tocada y confirmar que nada se sale. Chequeo rápido de desborde desde la consola, recorriendo todas las slides:

```js
const ss = [...document.querySelectorAll('[data-stage] > .slide')];
for (let i = 0; i < ss.length; i++) {
  location.hash = `#${i + 1}.99`; await new Promise(r => setTimeout(r, 60));
  const r0 = ss[i].getBoundingClientRect(), k = r0.width / 1920;
  const out = [...ss[i].querySelectorAll('*')].filter(e => !e.closest('.notes') && e.getBoundingClientRect().bottom > r0.top + 1030 * k);
  if (out.length) console.log(i + 1, ss[i].dataset.section, out.length);
}
```

3. Si cambia navegación o notas: abrir `/presentador/` junto al deck y confirmar que avanzan juntos.
4. Quiz en el navegador: `pnpm build && QUIZ_KEY=dev pnpm start`, deck en `http://localhost:8787/?host=dev`, alumnos en `/live/` con viewport de celular.

## Despliegue

- Dos entornos en el proyecto Dokploy "IA Fundamentals", ambos con la app "Deck" (build `Dockerfile`), y cada push a su rama despliega solo (webhook de GitHub):

  | Rama   | Entorno Dokploy | URL                                    |
  |--------|-----------------|----------------------------------------|
  | `dev`  | development     | https://dev.ia-fundamentals.dobleb.cl  |
  | `main` | production      | https://ia-fundamentals.dobleb.cl      |

- Flujo: trabajar y pushear en `dev`, revisar en dev, después mergear `dev` → `main`.
- `Dockerfile`: `node:24-alpine` + `pnpm@12.23.0` para compilar, `oven/bun:1-alpine` para servir (`server/index.ts` en el puerto 80, sin `node_modules`). El build descarga las fuentes de Google: necesita red.
- Cada app necesita en Dokploy: variable de entorno `QUIZ_KEY` (clave del presentador) y un volumen montado en `/data` (base `/data/quiz.db`). Sin volumen, cada deploy borra el quiz; sin `QUIZ_KEY`, no hay controles del presentador. Al mergear a `main` por primera vez, configurar ambos en la app de producción antes del deploy.
- Dominios: CNAME → `dobleb.cl` sin proxy en Cloudflare (gestionados desde el proveedor DNS `dobleb-cloudflare` de Dokploy), Let's Encrypt, puerto 80.
- Dominio nuevo: crear primero el registro DNS y después el dominio en Dokploy. Si Traefik pide el certificado antes de que exista el DNS, falla, sirve `TRAEFIK DEFAULT CERT` y no reintenta solo; reescribir el dominio igual no basta (Traefik ignora config sin cambios). Para forzar el reintento: desactivar HTTPS del dominio y volver a activarlo.
- Verificar después de desplegar: `curl -s https://ia-fundamentals.dobleb.cl/ | grep -o 'data-kicker="' | wc -l` debe dar el total de slides (el CSS inline también menciona `data-kicker`, por eso el `="`). El contenedor nuevo tarda unos segundos en reemplazar al anterior después de que el deploy queda `done`.

## Commits

Conventional Commits en español: `feat:`, `fix:`, `content:` (texto de slides), `style:`. El repo es público.
