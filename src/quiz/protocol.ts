/** Mensajes JSON del WebSocket /ws entre el servidor (server/index.ts), el deck (host) y los alumnos (/live/). */

export type StageKind = 'lobby' | 'question' | 'final';
export type SessionStatus = 'none' | 'live' | 'ended';
export type Ranked = { nick: string; score: number };

export type QuestionView = {
  id: string;
  n: number;
  total: number;
  text: string;
  options: string[];
  status: 'open' | 'closed';
  /** Solo con status "closed". */
  result?: { correct: number; counts: number[]; good: number; bad: number; explain: string };
};

export type ClientMsg =
  | { t: 'join'; email: string; nick: string }
  | { t: 'answer'; q: string; choice: number }
  | { t: 'ask'; text: string }
  | { t: 'host'; key: string }
  | { t: 'start'; kind: StageKind; q?: string }
  | { t: 'stage'; kind: StageKind; q?: string }
  | { t: 'close' }
  | { t: 'end' }
  | { t: 'hide'; id: number };

export type Me = { email: string; nick: string; score: number; good: number; bad: number; rank: number };

export type StudentState = {
  t: 'state';
  session: SessionStatus;
  stage: StageKind;
  /** Pregunta en pantalla; `mine`/`points` son la respuesta de este alumno. */
  question?: QuestionView & { mine?: number; points?: number };
  /** Sin `me`: el alumno no está inscrito en la sesión actual. */
  me?: Me;
  top3: Ranked[];
  /** Preguntas ya cerradas, en orden. */
  history: { text: string; options: string[]; correct: number; mine?: number; points: number }[];
  /** Preguntas para el profe que este alumno ya envió. */
  asks: number;
  maxAsks: number;
};

export type HostState = {
  t: 'host';
  session: SessionStatus;
  stage: StageKind;
  q?: string;
  question?: QuestionView & { answered: string[] };
  participants: number;
  top3: Ranked[];
  asks: { id: number; text: string }[];
};

export type ServerMsg =
  | StudentState
  | HostState
  | { t: 'joined'; email: string; nick: string }
  | { t: 'error'; msg: string; code?: 'key' | 'join' };
