// Build 1 analytics: local only. Events go to a capped ring buffer in local storage, with a
// timestamp and an anonymous random session id. No network, no SDKs, no personal data.
// Swap `sink` for a real provider later without touching call sites.

import { KEYS, load, store } from './storage';
import { forward } from './firebase';

export type AnalyticsEvent =
  | 'streak_freeze_used' | 'streak_freeze_earned' | 'first_overdrive'
  | 'game_launched' | 'tutorial_started' | 'tutorial_completed' | 'tutorial_skipped'
  | 'game_started' | 'piece_placed' | 'invalid_placement' | 'lines_cleared' | 'pulse_activated'
  | 'chain_size' | 'game_ended' | 'game_restarted' | 'game_abandoned' | 'saved_run_replaced' | 'share_selected'
  | 'rotation_performed' | 'rotation_denied' | 'rotation_then_placed' | 'rotation_then_clear' | 'save_reset'
  // Build 3
  | 'level_reached' | 'energy_restored_level_up' | 'material_tier_reached' | 'material_unlocked' | 'material_selected'
  | 'achievement_unlocked'
  // Build 4
  | 'first_placement' | 'first_line' | 'first_pulse' | 'combo_protected' | 'overdrive_energy_earned' | 'overdrive_ready'
  | 'overdrive_activated' | 'overdrive_completed' | 'perfect_clear' | 'game_completed' | 'immediate_replay'
  | 'daily_started' | 'daily_completed' | 'daily_replayed' | 'leaderboard_viewed' | 'session_started'
  // Build 16: ads and the Remove Ads purchase
  | 'ad_rewarded_offered' | 'ad_rewarded_shown' | 'ad_rewarded_completed' | 'ad_rewarded_failed'
  | 'ad_interstitial_shown' | 'ad_interstitial_skipped'
  | 'iap_purchase_started' | 'iap_purchase_completed' | 'iap_purchase_failed' | 'iap_restore_completed' | 'consent_att_result'
  // Build 16 (Firebase)
  | 'tutorial_step' | 'streak_milestone';

export interface LoggedEvent { t: number; s: string; e: AnalyticsEvent; d?: Record<string, number | string | boolean> }

// Build 14: 3000 events (~400 KB) were re-serialised and written to storage every 2 s of play, a main-thread stall
// that grew as the log filled. The log is smaller and written at most every 20 s, in idle time (and on hide).
const MAX_EVENTS = 800;
const FLUSH_MS = 20000;
const sessionId = (() => {
  try { return crypto.randomUUID(); } catch { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
})();

let buffer: LoggedEvent[] | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function events(): LoggedEvent[] {
  if (!buffer) {
    try { buffer = JSON.parse(load(KEYS.analytics) ?? '[]'); } catch { buffer = []; }
    if (!Array.isArray(buffer)) buffer = [];
    if (buffer!.length > MAX_EVENTS) buffer!.splice(0, buffer!.length - MAX_EVENTS);
  }
  return buffer!;
}

export function flushAnalytics() {
  if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
  store(KEYS.analytics, JSON.stringify(events()));
}

export function track(e: AnalyticsEvent, d?: LoggedEvent['d']) {
  const list = events();
  list.push({ t: Date.now(), s: sessionId, e, d });
  // Build 16: a chosen subset also goes to Firebase Analytics on iOS (see firebase.ts).
  forward(e, d);
  if (list.length > MAX_EVENTS) list.splice(0, list.length - MAX_EVENTS);
  // Batch writes so a fast run of placements doesn't hit storage every time.
  if (!flushTimer) {
    flushTimer = setTimeout(() => {
      const w = window as unknown as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
      if (w.requestIdleCallback) w.requestIdleCallback(() => flushAnalytics(), { timeout: 3000 }); else flushAnalytics();
    }, FLUSH_MS);
  }
}

/** Development export for playtesting: the whole log as pretty JSON. */
export function exportAnalytics(): string {
  return JSON.stringify({ exportedAt: new Date().toISOString(), session: sessionId, events: events() }, null, 2);
}

export function clearAnalytics() { buffer = []; flushAnalytics(); }
