import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/engine/config';
import { activateOverdrive, canContinue, continueGame, newGame, stateIsOver, type GameState } from '../src/engine/game';
import { applyPlan, greedyPlan } from '../src/engine/sim';
import { RESCUE_EVERY_DAYS, emptyDailyRecords, rescuableStreak, rescueStreak, streaks, type DailyRecords } from '../src/game/dailyRecords';
import { AD_RULES, freshAdState, gameFinished, interstitialDecision, interstitialShown, parseAdState, rewardedWatched, startSession } from '../src/game/adPolicy';

const cfg = DEFAULT_CONFIG;

/** Plays a Classic game with the greedy bot until it is over. */
function playToEnd(seed: number): GameState {
  let st = newGame(seed, cfg);
  for (let i = 0; i < 2000 && !st.over; i++) {
    const plan = greedyPlan(st, cfg);
    if (!plan) {
      const od = activateOverdrive(st, cfg);
      if (!od.ok) break;
      st = od.state; continue;
    }
    const next = applyPlan(st, plan, cfg);
    if (!next) break;
    st = next.state;
  }
  return st;
}

describe('Build 16 Continue', () => {
  it('clears space, deals a playable tray, keeps the score, and only once per game', () => {
    let checked = 0;
    for (const seed of [1, 7, 42, 99, 1234]) {
      const over = playToEnd(seed);
      if (!over.over) continue;
      checked++;
      expect(canContinue(over)).toBe(true);
      const filled = over.board.cells.filter(Boolean).length;
      const out = continueGame(over, cfg)!;
      expect(out).not.toBeNull();
      expect(out.state.over).toBe(false);
      expect(stateIsOver(out.state, cfg)).toBe(false);
      expect(out.state.score).toBe(over.score);
      expect(out.state.combo).toBe(0);
      expect(out.state.continued).toBe(true);
      expect(out.state.board.cells.filter(Boolean).length).toBe(filled - out.cleared.length);
      expect(out.cleared.length).toBeGreaterThan(0);
      // Second time round: no more continues.
      const ended = { ...out.state, over: true };
      expect(canContinue(ended)).toBe(false);
      expect(continueGame(ended, cfg)).toBeNull();
    }
    expect(checked).toBeGreaterThanOrEqual(3);
  });

  it('is never offered for the Daily Challenge, the tutorial, or a game still in play', () => {
    const live = newGame(3, cfg);
    expect(canContinue(live)).toBe(false);
    expect(canContinue({ ...live, over: true, mode: 'daily' })).toBe(false);
    expect(canContinue({ ...live, over: true, mode: 'tutorial' })).toBe(false);
  });
});

const run = { score: 100, placements: 30, lines: 5, maxCombo: 1, maxChain: 0, overdrives: 0, fullRun: true };
function rec(done: string[], extra: Partial<DailyRecords> = {}): DailyRecords {
  const r = emptyDailyRecords();
  for (const d of done) r.days[d] = { best: 100, first: 100, attempts: 1, completed: true, bestRun: run };
  return { ...r, ...extra };
}

describe('Build 16 streak rescue', () => {
  it('offers to save a streak broken by exactly one missed day', () => {
    const r = rec(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(streaks(r, '2026-12-05').current).toBe(0);
    expect(rescuableStreak(r, '2026-12-05')).toEqual({ day: '2026-12-04', streak: 3 });
    const saved = rescueStreak(r, '2026-12-05');
    expect(saved.frozen).toEqual(['2026-12-04']);
    expect(saved.rescued).toEqual(['2026-12-04']);
    expect(streaks(saved, '2026-12-05').current).toBe(3);
    expect(rescuableStreak(saved, '2026-12-05')).toBeNull();
  });

  it('no offer for two missed days, a one-day streak, nothing missed, or a recent rescue', () => {
    expect(rescuableStreak(rec(['2026-12-01', '2026-12-02']), '2026-12-05')).toBeNull();
    expect(rescuableStreak(rec(['2026-12-03']), '2026-12-05')).toBeNull();
    expect(rescuableStreak(rec(['2026-12-03', '2026-12-04']), '2026-12-05')).toBeNull();
    const recent = rec(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-02', '2026-12-03'], { frozen: ['2026-12-01'], rescued: ['2026-12-01'] });
    expect(rescuableStreak(recent, '2026-12-05')).toBeNull();
    // Allowed again once RESCUE_EVERY_DAYS have passed.
    const old = { ...recent, rescued: ['2026-11-20'] };
    expect(RESCUE_EVERY_DAYS).toBe(7);
    expect(rescuableStreak(old, '2026-12-05')?.streak).toBe(5);
  });
});

describe('Build 16 ad pacing', () => {
  const now = 10_000_000;
  const seasoned = () => {
    let s = freshAdState();
    for (let i = 0; i <= AD_RULES.GRACE_SESSIONS; i++) s = startSession(s);
    return gameFinished(gameFinished(s));
  };

  it('no interstitials in the first sessions or after Remove Ads', () => {
    let s = gameFinished(gameFinished(gameFinished(freshAdState())));
    for (let i = 0; i < AD_RULES.GRACE_SESSIONS; i++) {
      s = startSession(s);
      expect(interstitialDecision(s, now, false)).toEqual({ show: false, reason: 'grace' });
    }
    expect(interstitialDecision(startSession(s), now, false)).toEqual({ show: true });
    expect(interstitialDecision(seasoned(), now, true)).toEqual({ show: false, reason: 'ads_removed' });
  });

  it('at most one every few games and minutes, and not right after a rewarded ad', () => {
    const after = interstitialShown(seasoned(), now);
    expect(interstitialDecision(gameFinished(after), now + 10 * 60_000, false)).toEqual({ show: false, reason: 'games' });
    const two = gameFinished(gameFinished(after));
    expect(interstitialDecision(two, now + 60_000, false)).toEqual({ show: false, reason: 'time' });
    expect(interstitialDecision(two, now + AD_RULES.MIN_MS_BETWEEN, false)).toEqual({ show: true });
    const rewarded = rewardedWatched(two, now + AD_RULES.MIN_MS_BETWEEN);
    expect(interstitialDecision(rewarded, now + AD_RULES.MIN_MS_BETWEEN + 1000, false)).toEqual({ show: false, reason: 'rewarded' });
  });

  it('parses junk safely', () => {
    expect(parseAdState('nope')).toEqual(freshAdState());
    expect(parseAdState(null)).toEqual(freshAdState());
    expect(parseAdState('{"sessions":4,"gamesSince":"x"}').sessions).toBe(4);
  });
});
