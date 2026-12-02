export interface OrderRow {
  id: string;
  dateTime: string;
  username: string;
  firstName: string;
  phone: string;
  service: string;
  amount: number;
  status: string;
}

export interface ParsedOperation {
  service: string;
  amount: number;
  phone: string;
  status: string;
}

export type SessionStep = "idle" | "awaiting_phone";

export interface SessionData {
  step: SessionStep;
}

export function createInitialSession(): SessionData {
  return { step: "idle" };
}

export interface WeeklyBalanceSummary {
  income: number;
  expense: number;
  net: number;
  operationsCount: number;
  topCategories: Array<{ name: string; total: number }>;
}
