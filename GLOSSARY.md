# Desarrollo potenciado por agentes

Vocabulario canónico de la clase introductoria a IA generativa en el desarrollo de software (primer año de ingeniería informática). Se usa en las slides, las notas y las respuestas a estudiantes. Se escribe en español; el término inglés va entre paréntesis la primera vez, salvo los que la industria solo usa en inglés.

## Fundamentos

**IA generativa**:
IA que produce contenido nuevo (texto, código, imágenes) en vez de solo clasificar o predecir una etiqueta.
_Evitar_: IA creativa

**LLM**:
Modelo de lenguaje grande: predice el siguiente token a partir de los anteriores. No tiene memoria entre llamadas.
_Evitar_: la IA, el bot, cerebro

**Token**:
Trozo de texto que el modelo lee y escribe; unidad de costo y de límite de contexto.
_Evitar_: palabra

**Prompt**:
Texto de entrada que se le entrega al modelo en una llamada.
_Evitar_: comando, orden

**Temperatura**:
Parámetro que controla cuánto se arriesga el modelo al elegir el siguiente token.
_Evitar_: creatividad

**Alucinación**:
Respuesta plausible y falsa que el modelo entrega con la misma seguridad que una verdadera.
_Evitar_: error, bug, mentira

## Capas

**Asistente**:
LLM con un system prompt y una sesión; responde, pero no actúa en el mundo.
_Evitar_: chatbot, copiloto

**System prompt**:
Instrucciones invisibles para el usuario que fijan el rol y las reglas del asistente o agente.
_Evitar_: prompt del sistema oculto, configuración

**Sesión**:
Historial de mensajes que se reenvía completo al modelo en cada turno; es lo que da la ilusión de memoria.
_Evitar_: memoria, conversación (como sinónimo técnico)

**Agente**:
Objetivo + herramientas + bucle con verificación + límites, alrededor de un modelo. Es un espectro, no una caja.
_Evitar_: bot, copiloto, IA autónoma

**Bucle**:
Ciclo pensar → actuar → observar que el agente repite hasta cumplir el objetivo o chocar con un límite.
_Evitar_: loop (salvo entre paréntesis), iteración

**Orquestación**:
Coordinación de varios agentes que trabajan en paralelo o por roles hacia un mismo objetivo.
_Evitar_: multiagente (como sustantivo suelto), cambiar de modelo

**Subagente**:
Agente lanzado por otro agente para una subtarea, con su propio contexto aislado.
_Evitar_: worker, hilo

**Arnés** (harness):
Todo lo que no es el modelo: bucle, herramientas, permisos, gestión de contexto e interfaz.
_Evitar_: wrapper, cliente, app

**Ingeniería de arneses** (harness engineering):
Disciplina de diseñar y ajustar el arnés para que un modelo rinda en un trabajo concreto.
_Evitar_: prompt engineering

## Piezas del agente

**Herramienta** (tool):
Función que el agente puede pedir ejecutar (leer un archivo, correr un comando, buscar en la web); el modelo la pide, el arnés la ejecuta.
_Evitar_: herramienta para nombrar productos como ChatGPT o Copilot (esos son productos)

**MCP** (Model Context Protocol):
Estándar abierto para conectar agentes con sistemas externos a través de servidores que exponen herramientas y datos.
_Evitar_: plugin, API (como sinónimo)

**Skill**:
Procedimiento empaquetado (un runbook) que el agente carga solo cuando lo necesita: escrito una vez, invocado siempre igual.
_Evitar_: receta, plantilla, prompt guardado

**RAG** (retrieval-augmented generation):
Buscar fragmentos relevantes en una fuente de documentos y ponerlos en el contexto antes de responder.
_Evitar_: entrenar con mis documentos

**Memoria**:
Notas que persisten entre sesiones y que el arnés vuelve a poner en el contexto.
_Evitar_: sesión, historial

**Instrucciones del proyecto**:
Archivo versionado (`AGENTS.md`, `CLAUDE.md`) que el agente lee al empezar a trabajar en un repositorio.
_Evitar_: system prompt (es otra capa)

**Permisos**:
Reglas que definen qué puede hacer el agente sin preguntar.
_Evitar_: seguridad (como sinónimo)

## Contexto

**Ventana de contexto** (context window):
Cantidad máxima de tokens que el modelo considera en una llamada: la mesa de trabajo, no el disco duro.
_Evitar_: memoria, contexto (en el sentido de "proyecto")

**Ingeniería de contexto** (context engineering):
Decidir qué entra a la ventana de contexto, cuándo y cuánto.
_Evitar_: prompt engineering

**Context rot**:
Degradación del rendimiento del modelo a medida que la ventana de contexto se llena.
_Evitar_: olvido, bug de memoria

**Compactación**:
Reemplazar el historial de una sesión por un resumen para liberar ventana de contexto; algo se pierde.
_Evitar_: limpieza, reinicio

## Modelos y proveedores

**Modelo fundacional**:
Modelo entrenado con datos amplios que sirve de base para muchos usos.
_Evitar_: modelo base (como sinónimo exacto)

**Modelo de frontera**:
Modelo más capaz disponible en un momento dado; la categoría envejece en meses.
_Evitar_: el mejor modelo

**Pesos abiertos** (open weights):
Modelo cuyos parámetros se pueden descargar y ejecutar en máquina propia.
_Evitar_: open source (como sinónimo exacto)

**Modelo rápido / de uso general / de razonamiento**:
Tres velocidades que balancean costo, latencia y calidad; el de razonamiento gasta tokens pensando antes de responder.
_Evitar_: modelo tonto, modelo inteligente

**Laboratorio**:
Empresa que entrena modelos (Anthropic, Google, OpenAI, DeepSeek).
_Evitar_: proveedor (ambiguo)

**Agregador**:
Servicio que da acceso a modelos de muchos laboratorios con una sola cuenta y API (OpenRouter).
_Evitar_: proveedor de modelos
