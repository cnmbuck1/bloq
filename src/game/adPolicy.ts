// Build 16: when BLOQ may show an ad. Pure rules, persisted as one small record (KEYS.ads).
//
// Rewarded ads are always the player's choice (Continue once per Classic game, save a just-broken streak).
// Interstitials only ever show between games, when the player leaves a results screen, and never:
//  - in a player's first GRACE_SESSIONS sessions,
//  - after the Remove Ads purchase,
//  - more often than once every MIN_GAMES_BETWEEN finished games and MIN_MS_BETWEEN,
//  - within REWARD_COOLDOWN_MS of a rewarded ad the player chose to watch.

export interface AdState {
  /** App launches (a return after SESSION_GAP_MS in the background also counts as a new session). */
  sessions: number;
  /** Finished games since the last interstitial (or since install). */
  gamesSince: number;
  lastInterstitialAt: number;
  lastRewardedAt: number;
}

export const AD_RULES = {
  GRACE_SESSIONS: 3,
  MIN_GAMES_BETWEEN: 2,
  MIN_MS_BETWEEN: 4 * 60_000,
  REWARD_COOLDOWN_MS: 3 * 60_000,
  SESSION_GAP_MS: 30 * 60_000,
} as const;

export const freshAdState = (): AdState => ({ sessions: 0, gamesSince: 0, lastInterstitialAt: 0, lastRewardedAt: 0 });

export function parseAdState(raw: string | null): AdState {
  try {
    const v = JSON.parse(raw ?? 'null');
    if (v && typeof v === 'object') {
      const n = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
      return { sessions: n(v.sessions), gamesSince: n(v.gamesSince), lastInterstitialAt: n(v.lastInterstitialAt), lastRewardedAt: n(v.lastRewardedAt) };
    }
  } catch { /* fresh */ }
  return freshAdState();
}

export const startSession = (s: AdState): AdState => ({ ...s, sessions: s.sessions + 1 });
export const gameFinished = (s: AdState): AdState => ({ ...s, gamesSince: s.gamesSince + 1 });
export const rewardedWatched = (s: AdState, now: number): AdState => ({ ...s, lastRewardedAt: now });
export const interstitialShown = (s: AdState, now: number): AdState => ({ ...s, gamesSince: 0, lastInterstitialAt: now });

export type SkipReason = 'ads_removed' | 'grace' | 'games' | 'time' | 'rewarded';

/** Whether an interstitial may show now, at the end of a results screen. Returns the reason when not. */
export function interstitialDecision(s: AdState, now: number, adsRemoved: boolean): { show: true } | { show: false; reason: SkipReason } {
  if (adsRemoved) return { show: false, reason: 'ads_removed' };
  if (s.sessions <= AD_RULES.GRACE_SESSIONS) return { show: false, reason: 'grace' };
  if (s.gamesSince < AD_RULES.MIN_GAMES_BETWEEN) return { show: false, reason: 'games' };
  if (now - s.lastInterstitialAt < AD_RULES.MIN_MS_BETWEEN) return { show: false, reason: 'time' };
  if (now - s.lastRewardedAt < AD_RULES.REWARD_COOLDOWN_MS) return { show: false, reason: 'rewarded' };
  return { show: true };
}
