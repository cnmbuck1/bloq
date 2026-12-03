import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, levelMaterials } from '../src/engine/config';
import { FIRST_RUN_ASSIST, activateOverdrive, newGame, overdriveCharged, rulesFor } from '../src/engine/game';
import { applyPlan, greedyPlan } from '../src/engine/sim';
import { materialForLevel } from '../src/engine/progression';
import {
  FREEZE_EVERY, FREEZE_MAX, applyStreakFreezes, awardStreakFreeze, emptyDailyRecords, monthCalendar, streaks, weekStrip, type DailyRecords,
} from '../src/game/dailyRecords';
import { grantProgress, nextMaterial } from '../src/game/achievements';
import { emptyStats } from '../src/game/stats';

const run = { score: 100, placements: 30, lines: 5, maxCombo: 1, maxChain: 0, overdrives: 0, fullRun: true };
function rec(done: string[], extra: Partial<DailyRecords> = {}): DailyRecords {
  const r = emptyDailyRecords();
  for (const d of done) r.days[d] = { best: 100, first: 100, attempts: 1, completed: true, bestRun: run };
  return { ...r, ...extra };
}

describe('Build 15 streak freezes', () => {
  it('a missed day is covered when a Freeze is held, and the streak continues', () => {
    const r = rec(['2026-12-01', '2026-12-02', '2026-12-03'], { freezes: 1 });
    const { records, used } = applyStreakFreezes(r, '2026-12-05');
    expect(used).toEqual(['2026-12-04']);
    expect(records.freezes).toBe(0);
    expect(streaks(records, '2026-12-05').current).toBe(3);
    records.days['2026-12-05'] = r.days['2026-12-01'];
    expect(streaks(records, '2026-12-05').current).toBe(4);
    expect(streaks(records, '2026-12-05').longest).toBe(4);
    // Idempotent.
    expect(applyStreakFreezes(records, '2026-12-05').used).toEqual([]);
  });

  it('two missed days need two Freezes; too many missed days keep the Freezes and end the streak', () => {
    const two = applyStreakFreezes(rec(['2026-12-01'], { freezes: 2 }), '2026-12-04');
    expect(two.used).toEqual(['2026-12-02', '2026-12-03']);
    expect(two.records.freezes).toBe(0);
    const gone = applyStreakFreezes(rec(['2026-12-01'], { freezes: 2 }), '2026-12-05');
    expect(gone.used).toEqual([]);
    expect(gone.records.freezes).toBe(2);
    expect(streaks(gone.records, '2026-12-05').current).toBe(0);
  });

  it('nothing is spent with no streak behind the gap, no Freeze held, or nothing missed', () => {
    expect(applyStreakFreezes(emptyDailyRecords(), '2026-12-05').used).toEqual([]);
    expect(applyStreakFreezes({ ...emptyDailyRecords(), freezes: 2 }, '2026-12-05').used).toEqual([]);
    expect(applyStreakFreezes(rec(['2026-12-03']), '2026-12-05').used).toEqual([]);
    expect(applyStreakFreezes(rec(['2026-12-04'], { freezes: 1 }), '2026-12-05').used).toEqual([]);
  });

  it('a Freeze is earned every FREEZE_EVERY days, up to FREEZE_MAX', () => {
    let r = emptyDailyRecords();
    expect(awardStreakFreeze(r, FREEZE_EVERY - 1).awarded).toBe(false);
    for (let i = 1; i <= FREEZE_MAX + 1; i++) r = awardStreakFreeze(r, FREEZE_EVERY * i).records;
    expect(r.freezes).toBe(FREEZE_MAX);
    expect(awardStreakFreeze(r, FREEZE_EVERY * 9).awarded).toBe(false);
  });

  it('frozen days show on the calendar and week strip', () => {
    const r = rec(['2026-12-01', '2026-12-03'], { frozen: ['2026-12-02'] });
    expect(monthCalendar(r, '2026-12-04', 2026, 12).days[1].state).toBe('frozen');
    expect(weekStrip(r, '2026-12-04').find((d) => d.id === '2026-12-02')?.state).toBe('frozen');
  });
});

describe('Build 15 streak reward materials', () => {
  it('7 and 30 day streaks unlock Royal Sapphire and Golden Topaz; levels never do', () => {
    const cfg = DEFAULT_CONFIG;
    const s = { ...emptyStats(), highestLevel: 11 };
    const byLevel = grantProgress(s, cfg).stats.unlockedMaterials;
    expect(byLevel).not.toContain('sapphire');
    expect(materialForLevel(cfg.materials, 99).id).toBe('platinum');
    const week = grantProgress({ ...s, longestStreak: 7 }, cfg);
    expect(week.stats.unlockedMaterials).toContain('sapphire');
    expect(week.stats.unlockedMaterials).not.toContain('topaz');
    expect(grantProgress({ ...s, longestStreak: 30 }, cfg).stats.unlockedMaterials).toContain('topaz');
    expect(levelMaterials(cfg.materials)).toHaveLength(6);
    // The results screen's "next material" never points at a streak reward.
    expect(nextMaterial({ ...s, unlockedMaterials: levelMaterials(cfg.materials).map((m) => m.id) }, cfg)).toBeNull();
  });

  it('Material Collector still means the six level materials', () => {
    const s = { ...emptyStats(), longestStreak: 30, highestLevel: 7 };
    const g = grantProgress(s, DEFAULT_CONFIG);
    expect(g.stats.achievements['material-collector']).toBeUndefined();
  });
});

describe('Build 15 first-session Overdrive assist', () => {
  it('first-run Classic games start half charged with stronger single lines, until the first activation', () => {
    const cfg = DEFAULT_CONFIG;
    const g = newGame(7, cfg, { firstRun: true });
    expect(g.od?.charge).toBe(FIRST_RUN_ASSIST.startCharge);
    expect(rulesFor(cfg, g).overdrive.chargeLines[1]).toBe(FIRST_RUN_ASSIST.singleLineCharge);
    const after = { ...g, stats: { ...g.stats, odActivations: 1 } };
    expect(rulesFor(cfg, after).overdrive.chargeLines[1]).toBe(cfg.overdrive.chargeLines[1]);
    // Normal games and the Daily are untouched.
    expect(newGame(7, cfg).od?.charge).toBe(0);
    expect(rulesFor(cfg, newGame(7, cfg)).overdrive).toBe(cfg.overdrive);
    expect(newGame(7, cfg, { firstRun: true, mode: 'tutorial' }).firstRun).toBeUndefined();
  });

  it('a greedy player reaches Overdrive in well under 3 minutes of placements', () => {
    const firsts: number[] = [];
    for (let i = 1; i <= 60; i++) {
      let s = newGame(i * 7919, DEFAULT_CONFIG, { firstRun: true });
      let m = 0;
      while (!s.over && m < 80 && !overdriveCharged(s)) {
        const plan = greedyPlan(s, DEFAULT_CONFIG);
        const step = plan && applyPlan(s, plan, DEFAULT_CONFIG);
        if (!step) break;
        s = step.state; m++;
      }
      if (overdriveCharged(s)) { firsts.push(m); expect(activateOverdrive(s, DEFAULT_CONFIG).ok).toBe(true); }
    }
    firsts.sort((a, b) => a - b);
    expect(firsts.length).toBeGreaterThanOrEqual(57);
    // ~5 s a placement for a new player: 20 placements is under 2 minutes.
    expect(firsts[Math.floor(firsts.length / 2)]).toBeLessThanOrEqual(16);
  });
});
