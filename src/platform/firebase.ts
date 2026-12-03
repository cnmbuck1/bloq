// Build 16: Firebase Analytics (Google Analytics for Firebase) on iOS.
//
// The in-game event log in analytics.ts stays the source of truth and keeps working offline and in the web preview.
// This file forwards a chosen subset of those events to Firebase, renamed to Firebase's conventions where a
// recommended name exists (tutorial_begin, level_up, unlock_achievement, share, ...), so the Firebase console's
// built-in game reports fill in. Per-move events (piece_placed, rotation_performed, ...) stay local: they would
// be noisy, costly to export and say little that game_end doesn't.
//
// Forwarding only happens when all three are true:
//   1. the app was built with BLOQ_FIREBASE=1 (the TestFlight workflow sets it when the FIREBASE_IOS_PLIST
//      secret exists and copies GoogleService-Info.plist into the app), so the native SDK is configured;
//   2. it runs inside the native iOS app (never the web preview);
//   3. the player hasn't turned off "Share anonymous stats" in Settings.
//
// Monetization: ad, purchase and consent events (logged by the ads / Remove Ads work) are mapped below too, so
// they reach Firebase as soon as they are tracked. Firebase's own ad_impression and in_app_purchase are logged
// automatically by the SDKs, so BLOQ's names avoid them.

import { Capacitor, registerPlugin } from '@capacitor/core';

/** The methods of the native @capacitor-firebase/analytics plugin that BLOQ uses. Its own JS wrapper isn't
 *  imported because its web fallback pulls in the Firebase JS SDK, which the app doesn't need. */
interface NativeFirebaseAnalytics {
  logEvent(o: { name: string; params?: Record<string, string | number> }): Promise<void>;
  setUserProperty(o: { key: string; value: string | null }): Promise<void>;
  setEnabled(o: { enabled: boolean }): Promise<void>;
}

type Params = Record<string, number | string | boolean>;
export interface FirebaseEvent { name: string; params: Record<string, string | number> }

const enabledAtBuild = typeof __FIREBASE__ !== 'undefined' && __FIREBASE__;
const plugin = enabledAtBuild && Capacitor.isNativePlatform()
  ? registerPlugin<NativeFirebaseAnalytics>('FirebaseAnalytics')
  : null;
let consent = true;
let synced = false;

/** True when events actually leave the device. */
export function firebaseActive() { return !!plugin && consent; }

/** Settings toggle: stops (or resumes) collection in the SDK itself, not just in this file. */
export function setFirebaseConsent(on: boolean) {
  if (synced && consent === on) return;
  consent = on; synced = true;
  plugin?.setEnabled({ enabled: on }).catch(() => {});
}

// Firebase limits: names up to 40 characters, up to 25 params, string values up to 100 characters.
function clean(d: Params | undefined, keep: string[] | null, rename: Record<string, string> = {}): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  if (!d) return out;
  for (const k of (keep ?? Object.keys(d)).slice(0, 25)) {
    const v = d[k];
    if (v === undefined || v === null) continue;
    const key = rename[k] ?? k;
    out[key] = typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'string' ? v.slice(0, 100) : v;
  }
  return out;
}

/** Local event name -> Firebase event name and the params worth sending. `null` keeps all params. */
const MAP: Record<string, { name: string; keep: string[] | null; rename?: Record<string, string> }> = {
  // First-session funnel
  tutorial_started: { name: 'tutorial_begin', keep: [] },
  tutorial_step: { name: 'tutorial_step', keep: ['step', 'of'] },
  tutorial_completed: { name: 'tutorial_complete', keep: [] },
  tutorial_skipped: { name: 'tutorial_skip', keep: ['step'] },
  first_placement: { name: 'first_placement', keep: ['ms', 'mode'] },
  first_line: { name: 'first_line', keep: ['ms', 'placements', 'mode'] },
  first_pulse: { name: 'first_pulse', keep: ['ms', 'placements', 'mode'] },
  first_overdrive: { name: 'first_overdrive', keep: ['ms', 'placements', 'assisted', 'gamesPlayed'], rename: { gamesPlayed: 'games_played' } },
  // Runs
  game_started: { name: 'game_start', keep: ['mode', 'gameInSession'], rename: { gameInSession: 'game_in_session' } },
  game_ended: {
    name: 'game_end',
    keep: ['mode', 'score', 'level', 'material', 'moves', 'lines', 'ms', 'overdrives', 'perfect', 'rotations', 'gameInSession'],
    rename: { ms: 'duration_ms', moves: 'placements', gameInSession: 'game_in_session' },
  },
  game_abandoned: { name: 'game_abandon', keep: ['mode', 'score', 'moves'], rename: { moves: 'placements' } },
  immediate_replay: { name: 'game_replay', keep: ['mode'] },
  level_reached: { name: 'level_up', keep: ['level', 'ms', 'placements', 'score'] },
  overdrive_activated: { name: 'overdrive_start', keep: ['mode', 'placements', 'score', 'ms', 'rescue'] },
  overdrive_completed: { name: 'overdrive_end', keep: ['score'] },
  perfect_clear: { name: 'perfect_clear', keep: ['lines', 'chain'] },
  // Daily and streaks
  daily_started: { name: 'daily_start', keep: ['day', 'attempt'] },
  daily_replayed: { name: 'daily_start', keep: ['day', 'attempt'] },
  daily_completed: { name: 'daily_complete', keep: ['day', 'score', 'attempt', 'first', 'streak'] },
  streak_milestone: { name: 'streak_milestone', keep: ['streak'] },
  streak_freeze_earned: { name: 'streak_freeze_earn', keep: ['streak', 'held'] },
  streak_freeze_used: { name: 'streak_freeze_use', keep: ['days', 'left', 'streak'] },
  // Progression and social
  material_unlocked: { name: 'material_unlock', keep: ['material', 'level'] },
  material_selected: { name: 'material_select', keep: ['mode', 'material'] },
  achievement_unlocked: { name: 'unlock_achievement', keep: ['id'], rename: { id: 'achievement_id' } },
  share_selected: { name: 'share', keep: ['mode', 'level', 'rank'], rename: { mode: 'content_type' } },
  leaderboard_viewed: { name: 'leaderboard_view', keep: ['board', 'gameCenter'], rename: { gameCenter: 'game_center' } },
  // Monetization (tracked by the ads and Remove Ads code; params: placement, reason, result, product)
  ad_rewarded_offered: { name: 'ad_rewarded_offered', keep: null },
  ad_rewarded_shown: { name: 'ad_rewarded_shown', keep: null },
  ad_rewarded_completed: { name: 'ad_rewarded_completed', keep: null },
  ad_rewarded_failed: { name: 'ad_rewarded_failed', keep: null },
  ad_interstitial_shown: { name: 'ad_interstitial_shown', keep: null },
  ad_interstitial_skipped: { name: 'ad_interstitial_skipped', keep: null },
  iap_purchase_started: { name: 'iap_purchase_started', keep: null },
  iap_purchase_completed: { name: 'iap_purchase_completed', keep: null },
  iap_purchase_failed: { name: 'iap_purchase_failed', keep: null },
  iap_restore_completed: { name: 'iap_restore_completed', keep: null },
  consent_att_result: { name: 'consent_att_result', keep: null },
};

/** Pure mapping, exported for tests. Returns null for events that stay on the device. */
export function toFirebase(e: string, d?: Params): FirebaseEvent | null {
  const m = MAP[e];
  if (!m) return null;
  const params = clean(d, m.keep, m.rename);
  if (e === 'daily_replayed') params.replay = 1;
  return { name: m.name, params };
}

export function forward(e: string, d?: Params) {
  if (!plugin || !consent) return;
  const ev = toFirebase(e, d);
  if (ev) plugin.logEvent(ev).catch(() => {});
}

/** User properties: a handful of coarse buckets for segmenting reports (Firebase allows 25). */
export function setPlayerProperties(p: { gamesPlayed: number; bestLevel: number; streak: number; tutorialDone: boolean }) {
  if (!plugin || !consent) return;
  const bucket = (n: number, edges: number[]) => {
    for (let i = edges.length - 1; i >= 0; i--) if (n >= edges[i]) return `${edges[i]}+`;
    return '0';
  };
  const props: Record<string, string> = {
    games_played: bucket(p.gamesPlayed, [1, 5, 20, 50, 200]),
    best_level: String(Math.min(p.bestLevel, 99)),
    daily_streak: bucket(p.streak, [1, 3, 7, 14, 30]),
    tutorial_done: p.tutorialDone ? 'yes' : 'no',
  };
  for (const [key, value] of Object.entries(props)) plugin.setUserProperty({ key, value }).catch(() => {});
}
