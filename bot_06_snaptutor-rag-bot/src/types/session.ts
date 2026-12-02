export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface SessionData {
  /** Строго последние 4 сообщения (скользящее окно). */
  history: ChatMessage[];
  /** Краткое условие последней задачи (для передачи человеку). */
  lastProblemSummary?: string;
}

export function createInitialSession(): SessionData {
  return { history: [] };
}

/**
 * Добавляет сообщение в историю и жёстко обрезает до 4 последних.
 */
export function appendToHistory(
  session: SessionData,
  message: ChatMessage,
): void {
  session.history.push(message);
  session.history = session.history.slice(-4);
}

/** Полная очистка памяти диалога. */
export function clearSession(session: SessionData): void {
  session.history = [];
  session.lastProblemSummary = undefined;
}
