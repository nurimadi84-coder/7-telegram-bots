export type FsmStep =
  | "idle"
  | "awaiting_name"
  | "awaiting_phone"
  | "awaiting_comment";

export interface SessionData {
  step: FsmStep;
  lead: {
    name?: string;
    phone?: string;
    comment?: string;
  };
}

export function createInitialSession(): SessionData {
  return { step: "idle", lead: {} };
}
