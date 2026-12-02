import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_SLOT_TIMES } from "../data/knowledgeBase.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** data/schedule.json относительно корня проекта (не dist/). */
const DATA_DIR = path.resolve(__dirname, "..", "..", "data");
const SCHEDULE_PATH = path.join(DATA_DIR, "schedule.json");

const REMINDER_OFFSET_MS = 2 * 60 * 60 * 1000; // 2 часа
const TEST_REMINDER_MS = 10_000;

export type SlotStatus = "free" | "booked";

export interface ScheduleSlot {
  id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  weekday: string;
  status: SlotStatus;
  bookingId?: string;
}

export interface Booking {
  id: string;
  slotId: string;
  chatId: number;
  userId: number;
  clientName: string;
  serviceName: string;
  price: string;
  date: string;
  time: string;
  createdAt: string;
  reminderAt: string;
  reminderSent: boolean;
  cancelled: boolean;
}

export interface ScheduleStore {
  slots: ScheduleSlot[];
  bookings: Booking[];
  generatedUntil: string;
}

/** Адаптер расписания — готов к замене на Google Calendar API. */
export interface ScheduleAdapter {
  ensureHorizon(days?: number): Promise<void>;
  listFreeSlots(fromDate?: string): Promise<ScheduleSlot[]>;
  isSlotAvailable(date: string, time: string): Promise<boolean>;
  findNearestFree(date: string, afterTime?: string): Promise<ScheduleSlot | null>;
  bookSlot(params: BookSlotParams): Promise<Booking>;
  cancelBooking(bookingId: string): Promise<boolean>;
  getBooking(bookingId: string): Promise<Booking | null>;
  restoreReminders(
    sendReminder: (booking: Booking) => Promise<void>,
  ): Promise<void>;
  scheduleTestReminder(
    bookingId: string,
    sendReminder: (booking: Booking) => Promise<void>,
  ): Promise<void>;
}

export interface BookSlotParams {
  date: string;
  time: string;
  chatId: number;
  userId: number;
  clientName: string;
  serviceName: string;
  price: string;
}

const WEEKDAYS_RU = [
  "воскресенье",
  "понедельник",
  "вторник",
  "среда",
  "четверг",
  "пятница",
  "суббота",
] as const;

const activeTimers = new Map<string, NodeJS.Timeout>();

/** Сериализация записи в schedule.json — защита от гонок bookSlot/cancelBooking. */
let writeChain: Promise<unknown> = Promise.resolve();

function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeChain.then(fn, fn);
  writeChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function todayIso(): string {
  return formatDate(new Date());
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseSlotDateTime(date: string, time: string): Date {
  const [hh, mm] = time.split(":").map(Number);
  const [y, mo, d] = date.split("-").map(Number);
  return new Date(y, mo - 1, d, hh, mm, 0, 0);
}

function slotId(date: string, time: string): string {
  return `${date}T${time}`;
}

function emptyStore(): ScheduleStore {
  return { slots: [], bookings: [], generatedUntil: "" };
}

async function loadStore(): Promise<ScheduleStore> {
  try {
    const raw = await readFile(SCHEDULE_PATH, "utf-8");
    const parsed = JSON.parse(raw) as ScheduleStore;
    return {
      slots: parsed.slots ?? [],
      bookings: parsed.bookings ?? [],
      generatedUntil: parsed.generatedUntil ?? "",
    };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === "ENOENT") {
      return emptyStore();
    }
    throw err;
  }
}

async function saveStore(store: ScheduleStore): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(SCHEDULE_PATH, JSON.stringify(store, null, 2), "utf-8");
}

function generateSlotsForDay(date: Date): ScheduleSlot[] {
  const dateStr = formatDate(date);
  const weekday = WEEKDAYS_RU[date.getDay()];
  const now = new Date();

  return DEFAULT_SLOT_TIMES.map((time) => {
    const dt = parseSlotDateTime(dateStr, time);
    const isPast = dt.getTime() <= now.getTime();
    return {
      id: slotId(dateStr, time),
      date: dateStr,
      time,
      weekday,
      status: isPast ? ("booked" as const) : ("free" as const),
    };
  });
}

async function ensureHorizonInternal(
  store: ScheduleStore,
  days = 7,
): Promise<ScheduleStore> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);

  const end = new Date(start);
  end.setDate(end.getDate() + days - 1);
  const until = formatDate(end);

  const existingIds = new Set(store.slots.map((s) => s.id));

  for (let i = 0; i < days; i++) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    for (const slot of generateSlotsForDay(day)) {
      if (!existingIds.has(slot.id)) {
        store.slots.push(slot);
        existingIds.add(slot.id);
      } else {
        // Помечаем прошедшие свободные слоты как занятые (недоступные).
        const existing = store.slots.find((s) => s.id === slot.id);
        if (
          existing &&
          existing.status === "free" &&
          parseSlotDateTime(existing.date, existing.time).getTime() <=
            Date.now()
        ) {
          existing.status = "booked";
        }
      }
    }
  }

  store.generatedUntil = until;
  store.slots.sort((a, b) => a.id.localeCompare(b.id));
  await saveStore(store);
  return store;
}

function clearTimer(bookingId: string): void {
  const t = activeTimers.get(bookingId);
  if (t) {
    clearTimeout(t);
    activeTimers.delete(bookingId);
  }
}

/**
 * Планирует напоминание. Если целевое время уже прошло, но визит ещё в будущем
 * (запись меньше чем за 2 часа до начала) — отправляет через ~1 сек.
 */
function armReminder(
  booking: Booking,
  sendReminder: (booking: Booking) => Promise<void>,
  delayMs: number,
): void {
  clearTimer(booking.id);

  if (booking.cancelled || booking.reminderSent) {
    return;
  }

  const visitAt = parseSlotDateTime(booking.date, booking.time).getTime();
  const now = Date.now();
  if (visitAt <= now) {
    return;
  }

  const effectiveDelay = delayMs <= 0 ? 1_000 : delayMs;

  const timer = setTimeout(() => {
    void (async () => {
      activeTimers.delete(booking.id);
      try {
        await withWriteLock(async () => {
          const store = await loadStore();
          const current = store.bookings.find((b) => b.id === booking.id);
          if (!current || current.cancelled || current.reminderSent) {
            return;
          }
          await sendReminder(current);
          current.reminderSent = true;
          await saveStore(store);
        });
      } catch (err) {
        console.error(
          `[schedule] Failed to send reminder for ${booking.id}:`,
          err,
        );
      }
    })();
  }, effectiveDelay);

  // Не блокируем завершение процесса из-за таймеров напоминаний.
  if (typeof timer.unref === "function") {
    timer.unref();
  }

  activeTimers.set(booking.id, timer);
}

class JsonScheduleAdapter implements ScheduleAdapter {
  async ensureHorizon(days = 7): Promise<void> {
    const store = await loadStore();
    await ensureHorizonInternal(store, days);
  }

  async listFreeSlots(fromDate?: string): Promise<ScheduleSlot[]> {
    let store = await loadStore();
    store = await ensureHorizonInternal(store, 7);
    const from = fromDate ?? todayIso();
    const now = Date.now();

    return store.slots.filter((s) => {
      if (s.status !== "free") return false;
      if (s.date < from) return false;
      return parseSlotDateTime(s.date, s.time).getTime() > now;
    });
  }

  async isSlotAvailable(date: string, time: string): Promise<boolean> {
    const free = await this.listFreeSlots();
    return free.some((s) => s.date === date && s.time === time);
  }

  async findNearestFree(
    date: string,
    afterTime?: string,
  ): Promise<ScheduleSlot | null> {
    const free = await this.listFreeSlots();
    const candidates = free.filter((s) => {
      if (s.date > date) return true;
      if (s.date < date) return false;
      if (!afterTime) return true;
      return s.time >= afterTime;
    });
    return candidates[0] ?? null;
  }

  async bookSlot(params: BookSlotParams): Promise<Booking> {
    return withWriteLock(async () => {
      let store = await loadStore();
      store = await ensureHorizonInternal(store, 7);

      const id = slotId(params.date, params.time);
      const slot = store.slots.find((s) => s.id === id);

      if (!slot || slot.status !== "free") {
        throw new Error(
          `Слот ${params.date} ${params.time} недоступен для бронирования.`,
        );
      }

      const visitAt = parseSlotDateTime(params.date, params.time);
      if (visitAt.getTime() <= Date.now()) {
        throw new Error(
          `Слот ${params.date} ${params.time} уже в прошлом и недоступен.`,
        );
      }

      const reminderAt = new Date(visitAt.getTime() - REMINDER_OFFSET_MS);
      const bookingId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      const booking: Booking = {
        id: bookingId,
        slotId: slot.id,
        chatId: params.chatId,
        userId: params.userId,
        clientName: params.clientName,
        serviceName: params.serviceName,
        price: params.price,
        date: params.date,
        time: params.time,
        createdAt: new Date().toISOString(),
        reminderAt: reminderAt.toISOString(),
        reminderSent: false,
        cancelled: false,
      };

      slot.status = "booked";
      slot.bookingId = bookingId;
      store.bookings.push(booking);
      await saveStore(store);

      return booking;
    });
  }

  async cancelBooking(bookingId: string): Promise<boolean> {
    return withWriteLock(async () => {
      const store = await loadStore();
      const booking = store.bookings.find((b) => b.id === bookingId);
      if (!booking || booking.cancelled) {
        return false;
      }

      booking.cancelled = true;
      clearTimer(bookingId);

      const slot = store.slots.find((s) => s.id === booking.slotId);
      if (slot) {
        const stillFuture =
          parseSlotDateTime(slot.date, slot.time).getTime() > Date.now();
        slot.status = stillFuture ? "free" : "booked";
        delete slot.bookingId;
      }

      await saveStore(store);
      return true;
    });
  }

  async getBooking(bookingId: string): Promise<Booking | null> {
    const store = await loadStore();
    return store.bookings.find((b) => b.id === bookingId) ?? null;
  }

  async restoreReminders(
    sendReminder: (booking: Booking) => Promise<void>,
  ): Promise<void> {
    const store = await loadStore();
    const now = Date.now();

    for (const booking of store.bookings) {
      if (booking.cancelled || booking.reminderSent) continue;

      const reminderMs = new Date(booking.reminderAt).getTime() - now;
      if (reminderMs <= 0) {
        // Визит уже близко или прошёл — отправим напоминание сразу, если визит ещё в будущем.
        const visitMs =
          parseSlotDateTime(booking.date, booking.time).getTime() - now;
        if (visitMs > 0) {
          armReminder(booking, sendReminder, 1_000);
        } else {
          booking.reminderSent = true;
        }
      } else {
        armReminder(booking, sendReminder, reminderMs);
      }
    }

    await saveStore(store);
  }

  async scheduleTestReminder(
    bookingId: string,
    sendReminder: (booking: Booking) => Promise<void>,
  ): Promise<void> {
    const booking = await this.getBooking(bookingId);
    if (!booking || booking.cancelled) {
      throw new Error("Запись не найдена или уже отменена.");
    }
    armReminder(booking, sendReminder, TEST_REMINDER_MS);
  }

  /** Планирует реальное напоминание за 2 часа до визита (или сразу, если окно уже ближе). */
  scheduleBookingReminder(
    booking: Booking,
    sendReminder: (booking: Booking) => Promise<void>,
  ): void {
    const delay = new Date(booking.reminderAt).getTime() - Date.now();
    armReminder(booking, sendReminder, delay);
  }
}

export const scheduleService = new JsonScheduleAdapter();

/** Форматирует свободные слоты для промпта LLM. */
export function formatSlotsForPrompt(slots: ScheduleSlot[]): string {
  if (slots.length === 0) {
    return "Свободных слотов на ближайшие 7 дней нет.";
  }

  const byDate = new Map<string, ScheduleSlot[]>();
  for (const s of slots) {
    const list = byDate.get(s.date) ?? [];
    list.push(s);
    byDate.set(s.date, list);
  }

  const lines: string[] = [];
  for (const [date, daySlots] of byDate) {
    const times = daySlots.map((s) => s.time).join(", ");
    const weekday = daySlots[0]?.weekday ?? "";
    lines.push(`${date} (${weekday}): ${times}`);
  }
  return lines.join("\n");
}

export function formatVisitDateRu(date: string, time: string): string {
  const [y, m, d] = date.split("-");
  return `${d}.${m}.${y} в ${time}`;
}
