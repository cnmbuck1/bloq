// Build 4 Daily Challenge records: per-day best and first completed attempt, streaks and the calendar.
// Pure functions; persistence is in platform/storage. Days are challenge ids (UTC dates, YYYY-MM-DD).
// No penalties, no paid protection. Build 15: Streak Freezes are earned by playing (one every few days in a row,
// a few held at most) and are spent automatically to cover a missed day, so one busy day doesn't end a streak.

import { addDays } from '../engine/daily';

export interface DailyRunSummary {
  score: number;
  placements: number;
  lines: number;
  maxCombo: number;
  maxChain: number;
  overdrives: number;
  /** The run reached the placement limit (rather than running out of legal moves). */
  fullRun: boolean;
}

export interface DailyDayRecord {
  best: number;
  /** Score of the first completed attempt (kept separately; replays never change it). */
  first: number | null;
  attempts: number;
  completed: boolean;
  bestRun: DailyRunSummary | null;
}

export interface DailyRecords {
  version: 1;
  days: Record<string, DailyDayRecord>;
  /** Run ids already recorded, so a restored or reopened result never counts twice. */
  recorded: string[];
  /** Build 15: Streak Freezes held (0..FREEZE_MAX). */
  freezes?: number;
  /** Build 15: missed days a Freeze covered (they keep a streak going but don't add to it). */
  frozen?: string[];
  /** Build 16: missed days the player saved by watching a rewarded ad (also listed in frozen). */
  rescued?: string[];
}

/** Build 15: a Streak Freeze is earned each time the current streak reaches a multiple of this. */
export const FREEZE_EVERY = 5;
/** Build 15: most Streak Freezes held at once. */
export const FREEZE_MAX = 2;

export const emptyDailyRecords = (): DailyRecords => ({ version: 1, days: {}, recorded: [] });

const blankDay = (): DailyDayRecord => ({ best: 0, first: null, attempts: 0, completed: false, bestRun: null });

export function parseDailyRecords(raw: string | null): DailyRecords {
  if (!raw) return emptyDailyRecords();
  try {
    const d = JSON.parse(raw);
    if (d && d.version === 1 && d.days && typeof d.days === 'object') return { ...emptyDailyRecords(), ...d };
  } catch { /* fall through */ }
  return emptyDailyRecords();
}

/** A new attempt at a day's challenge. Returns whether it is a replay. */
export function recordDailyStart(r: DailyRecords, id: string): { records: DailyRecords; replay: boolean } {
  const day = r.days[id] ?? blankDay();
  return { records: { ...r, days: { ...r.days, [id]: { ...day, attempts: day.attempts + 1 } } }, replay: day.attempts > 0 };
}

export interface DailyResultUpdate {
  records: DailyRecords;
  newBest: boolean;
  previousBest: number;
  firstCompletion: boolean;
  /** False when this run id was already recorded (nothing changed). */
  counted: boolean;
}

/** A finished run (placement limit reached or no legal move). Idempotent per run id. */
export function recordDailyResult(r: DailyRecords, id: string, runId: string, run: DailyRunSummary): DailyResultUpdate {
  const day = r.days[id] ?? blankDay();
  if (r.recorded.includes(runId)) return { records: r, newBest: false, previousBest: day.best, firstCompletion: false, counted: false };
  const newBest = run.score > day.best || !day.completed;
  const next: DailyDayRecord = {
    best: Math.max(day.best, run.score),
    first: day.first ?? run.score,
    attempts: Math.max(1, day.attempts),
    completed: true,
    bestRun: newBest ? run : day.bestRun,
  };
  const recorded = [...r.recorded, runId].slice(-200);
  return { records: { ...r, days: { ...r.days, [id]: next }, recorded }, newBest, previousBest: day.best, firstCompletion: !day.completed, counted: true };
}

export interface StreakSummary {
  current: number;
  longest: number;
  completed: number;
  thisMonth: number;
  best: number;
}

/**
 * Streaks over completed days. The current streak counts back from today if today is done, otherwise from
 * yesterday, so an unfinished today never reads as a broken streak.
 */
export function streaks(r: DailyRecords, today: string): StreakSummary {
  const done = Object.keys(r.days).filter((k) => r.days[k].completed).sort();
  const set = new Set(done);
  const frozen = new Set(r.frozen ?? []);
  let current = 0;
  // Frozen days bridge the streak without counting toward it.
  let d = set.has(today) ? today : addDays(today, -1);
  while (set.has(d) || frozen.has(d)) { if (set.has(d)) current++; d = addDays(d, -1); }
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const k of done) {
    let joined = false;
    if (prev) {
      let g = addDays(prev, 1);
      while (g < k && frozen.has(g)) g = addDays(g, 1);
      joined = g === k;
    }
    run = joined ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = k;
  }
  const month = today.slice(0, 7);
  return {
    current, longest, completed: done.length,
    thisMonth: done.filter((k) => k.startsWith(month)).length,
    best: done.reduce((m, k) => Math.max(m, r.days[k].best), 0),
  };
}

/**
 * Build 15: spends Streak Freezes on missed days. If the days since the last completed (or already frozen) day,
 * up to yesterday, are all missed, there is a streak behind them, and enough Freezes are held, each missed day is
 * covered by one Freeze. Otherwise nothing changes (the streak is over and the Freezes are kept for the next one).
 * Idempotent: once covered, the gap is gone.
 */
export function applyStreakFreezes(r: DailyRecords, today: string): { records: DailyRecords; used: string[] } {
  const held = r.freezes ?? 0;
  if (held <= 0) return { records: r, used: [] };
  const frozen = new Set(r.frozen ?? []);
  const kept = (d: string) => !!r.days[d]?.completed || frozen.has(d);
  const gap: string[] = [];
  let d = addDays(today, -1);
  while (!kept(d) && gap.length <= held) { gap.push(d); d = addDays(d, -1); }
  // Nothing missed, more missed days than Freezes, or no completed day behind the gap (no streak to save).
  if (!gap.length || gap.length > held || !r.days[d]?.completed && !frozen.has(d)) return { records: r, used: [] };
  const used = gap.reverse();
  return { records: { ...r, freezes: held - used.length, frozen: [...(r.frozen ?? []), ...used].slice(-60) }, used };
}

/**
 * Build 15: called once when a day's challenge is completed for the first time, with the streak that completion
 * made. Every FREEZE_EVERY days in a row earns a Freeze, up to FREEZE_MAX held.
 */
export function awardStreakFreeze(r: DailyRecords, current: number): { records: DailyRecords; awarded: boolean } {
  const held = r.freezes ?? 0;
  if (current <= 0 || current % FREEZE_EVERY !== 0 || held >= FREEZE_MAX) return { records: r, awarded: false };
  return { records: { ...r, freezes: held + 1 }, awarded: true };
}

/** Build 16: a streak can be saved with a rewarded ad at most once in this many days. */
export const RESCUE_EVERY_DAYS = 7;
/** Build 16: smallest streak worth offering to save. */
export const RESCUE_MIN_STREAK = 2;

/**
 * Build 16: a streak that just broke and can be saved by watching a rewarded ad. Only when exactly one day (yesterday)
 * was missed, no Freeze covered it, the streak behind it is at least RESCUE_MIN_STREAK, and no ad rescue happened in the
 * last RESCUE_EVERY_DAYS days. The offer lapses by itself at the next reset (the gap is then two days).
 */
export function rescuableStreak(r: DailyRecords, today: string): { day: string; streak: number } | null {
  const yesterday = addDays(today, -1);
  const frozen = new Set(r.frozen ?? []);
  if (r.days[yesterday]?.completed || frozen.has(yesterday)) return null;
  const before = addDays(today, -2);
  if (!r.days[before]?.completed && !frozen.has(before)) return null;
  const streak = streaks(r, yesterday).current;
  if (streak < RESCUE_MIN_STREAK) return null;
  const recent = (r.rescued ?? []).some((d) => d > addDays(today, -RESCUE_EVERY_DAYS - 1));
  if (recent) return null;
  return { day: yesterday, streak };
}

/** Build 16: covers the missed day like a Freeze (without spending one) after the rewarded ad paid out. */
export function rescueStreak(r: DailyRecords, today: string): DailyRecords {
  const offer = rescuableStreak(r, today);
  if (!offer) return r;
  return { ...r, frozen: [...(r.frozen ?? []), offer.day].slice(-60), rescued: [...(r.rescued ?? []), offer.day].slice(-30) };
}

export type CalendarState = 'completed' | 'frozen' | 'today' | 'missed' | 'future' | 'before';

export interface CalendarDay { id: string; day: number; state: CalendarState }

/** One month of the calendar (month is 1–12). Days before the player's first Daily are neutral, not missed. */
export function monthCalendar(r: DailyRecords, today: string, year: number, month: number): { leading: number; days: CalendarDay[] } {
  const first = Object.keys(r.days).sort()[0] ?? today;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const leading = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7; // Monday first
  const days: CalendarDay[] = [];
  for (let i = 1; i <= count; i++) {
    const id = `${year}-${String(month).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
    const rec = r.days[id];
    const state: CalendarState = rec?.completed ? 'completed' : r.frozen?.includes(id) ? 'frozen' : id === today ? 'today' : id > today ? 'future' : id < first ? 'before' : 'missed';
    days.push({ id, day: i, state });
  }
  return { leading, days };
}

export interface WeekDay extends CalendarDay { /** Monday = 0. */ dow: number; isToday: boolean }

/**
 * Build 5: the seven-day activity strip on the Daily landing screen: Monday to Sunday of the current (UTC) week,
 * with the same states as the full calendar. Today stays marked even once completed.
 */
export function weekStrip(r: DailyRecords, today: string): WeekDay[] {
  const [y, m, d] = today.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  const first = Object.keys(r.days).sort()[0] ?? today;
  const out: WeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const dt = new Date(t + (i - dow) * 86_400_000);
    const id = dt.toISOString().slice(0, 10);
    const state: CalendarState = r.days[id]?.completed ? 'completed' : r.frozen?.includes(id) ? 'frozen' : id === today ? 'today' : id > today ? 'future' : id < first ? 'before' : 'missed';
    out.push({ id, day: dt.getUTCDate(), state, dow: i, isToday: id === today });
  }
  return out;
}

/** Build 5: the player's best Daily days, highest first (the history screen's personal records). */
export function bestDays(r: DailyRecords, n = 5): { id: string; best: number }[] {
  return Object.entries(r.days).filter(([, v]) => v.completed && v.best > 0).map(([id, v]) => ({ id, best: v.best }))
    .sort((a, b) => b.best - a.best || (a.id < b.id ? -1 : 1)).slice(0, n);
}

// ---------------------------------------------------------------- Build 10: local dates for shared challenges

/**
 * Every player still gets the same challenge (its id is a UTC day, and it resets at UTC midnight), but dates are
 * shown in the player's own time zone. A challenge is labelled with the local date on which it starts, so west of
 * UTC (where the reset lands in the evening) it carries the previous local date, and it stays the current challenge
 * across local midnight until the shared reset. Returns the day shift from challenge id to label (0 or -1).
 * `offsetMinutes` is Date.getTimezoneOffset(): positive west of UTC.
 */
export function labelShift(offsetMinutes: number): number {
  return offsetMinutes > 0 ? -1 : 0;
}

/** The records re-keyed by local label date (for the week strip and the month calendar). */
export function recordsByLabel(r: DailyRecords, shift: number): DailyRecords {
  if (!shift) return r;
  const days: Record<string, DailyDayRecord> = {};
  for (const [id, v] of Object.entries(r.days)) days[addDays(id, shift)] = v;
  return { ...r, days, frozen: (r.frozen ?? []).map((id) => addDays(id, shift)) };
}

/** A local calendar date as YYYY-MM-DD. */
export function localDateId(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
