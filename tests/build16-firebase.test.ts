import { describe, expect, it } from 'vitest';
import { toFirebase } from '../src/platform/firebase';

// Firebase rules: event and param names start with a letter, use letters/digits/underscores, up to 40 chars,
// at most 25 params, string values up to 100 chars, and some names/prefixes are reserved.
const RESERVED = new Set(['ad_activeview', 'ad_click', 'ad_exposure', 'ad_impression', 'ad_query', 'ad_reward', 'adunit_exposure',
  'app_background', 'app_clear_data', 'app_exception', 'app_remove', 'app_store_refund', 'app_update', 'app_upgrade', 'error',
  'first_open', 'first_visit', 'in_app_purchase', 'notification_open', 'os_update', 'screen_view', 'session_start', 'user_engagement']);
const NAME = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;

const samples: [string, Record<string, number | string | boolean>?][] = [
  ['tutorial_started'], ['tutorial_step', { step: 2, of: 5 }], ['tutorial_completed'], ['tutorial_skipped', { step: 3 }],
  ['first_placement', { ms: 1200, mode: 'classic' }], ['first_overdrive', { ms: 90000, placements: 40, assisted: true, gamesPlayed: 1 }],
  ['game_started', { seed: 123, mode: 'classic', ruleset: 2, rotationMode: 'energy', gameInSession: 1 }],
  ['game_ended', { score: 18000, mode: 'classic', ruleset: 2, level: 5, material: 'emerald', moves: 80, lines: 30, ms: 300000, occupancy: 40, energyLeft: 1, rotations: 3, overdrives: 2, perfect: 0, gameInSession: 2 }],
  ['level_reached', { level: 3, ms: 5000, placements: 10, score: 4000 }], ['overdrive_activated', { placements: 30, score: 9000, ms: 100, mode: 'daily', rescue: false }],
  ['daily_started', { day: '2026-12-03', attempt: 1 }], ['daily_replayed', { day: '2026-12-03', attempt: 2 }],
  ['daily_completed', { day: '2026-12-03', score: 9000, attempt: 1, first: true, placements: 40, streak: 7 }],
  ['streak_milestone', { streak: 7 }], ['streak_freeze_used', { days: 1, left: 0, streak: 6 }], ['streak_freeze_earned', { streak: 5, held: 1 }],
  ['material_unlocked', { material: 'emerald', level: 5 }], ['achievement_unlocked', { id: 'first_pulse' }],
  ['share_selected', { mode: 'daily', day: '2026-12-03', message: 'x'.repeat(300), rank: 4 }],
];

describe('Build 16 Firebase mapping', () => {
  it('forwards the retention and funnel events with valid names and params', () => {
    for (const [e, d] of samples) {
      const ev = toFirebase(e, d);
      expect(ev, e).not.toBeNull();
      expect(ev!.name).toMatch(NAME);
      expect(RESERVED.has(ev!.name)).toBe(false);
      expect(ev!.name.startsWith('firebase_') || ev!.name.startsWith('google_') || ev!.name.startsWith('ga_')).toBe(false);
      const keys = Object.keys(ev!.params);
      expect(keys.length).toBeLessThanOrEqual(25);
      for (const k of keys) expect(k).toMatch(NAME);
      for (const v of Object.values(ev!.params)) {
        expect(['string', 'number']).toContain(typeof v);
        if (typeof v === 'string') expect(v.length).toBeLessThanOrEqual(100);
      }
    }
  });

  it('keeps per-move events on the device', () => {
    for (const e of ['piece_placed', 'invalid_placement', 'lines_cleared', 'pulse_activated', 'rotation_performed', 'session_started', 'game_launched']) {
      expect(toFirebase(e, { x: 1 })).toBeNull();
    }
  });

  it('renames to Firebase recommended game events and converts values', () => {
    expect(toFirebase('level_reached', { level: 4 })!.name).toBe('level_up');
    expect(toFirebase('tutorial_started')!.name).toBe('tutorial_begin');
    expect(toFirebase('achievement_unlocked', { id: 'a1' })).toEqual({ name: 'unlock_achievement', params: { achievement_id: 'a1' } });
    const end = toFirebase('game_ended', { score: 10, mode: 'classic', ms: 2000, moves: 7, seed: 9 })!;
    expect(end).toEqual({ name: 'game_end', params: { mode: 'classic', score: 10, placements: 7, duration_ms: 2000 } });
    expect(toFirebase('first_overdrive', { assisted: true })!.params.assisted).toBe(1);
    expect(toFirebase('daily_replayed', { day: 'd', attempt: 2 })).toEqual({ name: 'daily_start', params: { day: 'd', attempt: 2, replay: 1 } });
  });
});
