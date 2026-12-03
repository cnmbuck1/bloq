import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/engine/config';
import { emptyBoard, type Board, type PieceInstance } from '../src/engine/board';
import { applyMove, newGame, type GameState } from '../src/engine/game';
import { levelReward, milestoneCrossed } from '../src/engine/levelReward';
import { levelThreshold } from '../src/engine/progression';
import { applyPlan, greedyPlan } from '../src/engine/sim';

const P = DEFAULT_CONFIG.progression;
const single: PieceInstance = { defId: 'single', color: 0, pulseIndex: -1 };

/** Row 0 full except (0,0), plus a crowded block around (5,5) and a Pulse at (5,4). */
function crowded(): Board {
  const b = emptyBoard(8);
  for (let c = 1; c < 8; c++) b.cells[c] = { color: 0 };
  for (let r = 4; r <= 6; r++) for (let c = 4; c <= 7; c++) b.cells[r * 8 + c] = { color: 1 };
  b.cells[5 * 8 + 4] = { color: 1, pulse: true };
  b.cells[7 * 8 + 0] = { color: 2 };
  return b;
}

/** A Classic game one line short of reaching `level`. */
function nearLevel(level: number, board = crowded()): GameState {
  const s = newGame(7, DEFAULT_CONFIG, { board, score: levelThreshold(P, level) - 1 });
  return { ...s, tray: [single, single, single] };
}

describe('Build 17 level-up reward', () => {
  it('a level-up never resets the board, but bursts the most crowded 3x3 (no points, Pulses kept)', () => {
    const s = nearLevel(2);
    const out = applyMove(s, 0, 0, 0);
    if (!out.ok) throw new Error('move failed');
    const r = out.result;
    expect(r.levelAfter).toBe(2);
    expect(r.milestone).toBe(false);
    // Centre (5,6): its 3x3 holds 9 ordinary blocks ((5,5) would hold the Pulse, so only 8 clearable).
    expect(r.rewardCenter).toBe(5 * 8 + 6);
    expect(r.rewardBurst).toHaveLength(9);
    expect(out.state.board.cells[5 * 8 + 4]?.pulse).toBe(true);
    for (const k of r.rewardBurst!) expect(out.state.board.cells[k]).toBeNull();
    // Blocks outside the burst stay: the board is not reset.
    expect(out.state.board.cells[7 * 8 + 0]).not.toBeNull();
    expect(out.state.board.cells[4 * 8 + 4]).not.toBeNull();
    // Points come only from the move itself.
    expect(r.scoreAfter - r.scoreBefore).toBe(r.points.total);
    // The pre-reward board still shows the blocks the burst removes (for the animation).
    for (const k of r.rewardBurst!) expect(r.boardBeforeReward!.cells[k]).not.toBeNull();
  });

  it('moves without a level-up leave the board alone', () => {
    const s = { ...newGame(7, DEFAULT_CONFIG, { board: crowded() }), tray: [single, single, single] };
    const out = applyMove(s, 0, 0, 0);
    if (!out.ok) throw new Error('move failed');
    expect(out.result.rewardBurst).toBeUndefined();
    expect(out.state.board.cells[5 * 8 + 5]).not.toBeNull();
  });

  it('every fifth level is a milestone: fullest row and column clear too, and Overdrive gains charge', () => {
    const s = nearLevel(5);
    const out = applyMove(s, 0, 0, 0);
    if (!out.ok) throw new Error('move failed');
    const r = out.result;
    expect(r.levelAfter).toBe(5);
    expect(r.milestone).toBe(true);
    expect(r.rewardRows!.length + r.rewardCols!.length).toBeGreaterThan(0);
    expect(r.levelOd).toBe(DEFAULT_CONFIG.progression.levelReward!.milestoneOd);
    expect(out.state.od!.charge).toBe(r.odChargeBefore + r.odGained + r.levelOd!);
    expect(r.odChargeAfter).toBe(out.state.od!.charge);
    for (const k of r.rewardLineCells!) expect(out.state.board.cells[k]).toBeNull();
  });

  it('milestones count any multiple of five crossed in one move', () => {
    expect(milestoneCrossed(4, 5, 5)).toBe(true);
    expect(milestoneCrossed(3, 7, 5)).toBe(true);
    expect(milestoneCrossed(5, 6, 5)).toBe(false);
    expect(milestoneCrossed(1, 4, 5)).toBe(false);
    expect(milestoneCrossed(1, 9, 0)).toBe(false);
  });

  it('an empty board gets no burst, and the reward is deterministic', () => {
    expect(levelReward(emptyBoard(8), { burst: true, milestone: true }).all).toEqual([]);
    expect(levelReward(crowded(), { burst: true, milestone: true })).toEqual(levelReward(crowded(), { burst: true, milestone: true }));
  });

  it('Daily games never level, so never get the reward', () => {
    const s = { ...newGame(7, DEFAULT_CONFIG, { board: crowded(), score: 999999, mode: 'daily' }), tray: [single, single, single] };
    const out = applyMove(s, 0, 0, 0);
    if (!out.ok) throw new Error('move failed');
    expect(out.result.rewardBurst).toBeUndefined();
  });

  it('bot games still end (the reward is relief, not immortality)', () => {
    let st = newGame(11, DEFAULT_CONFIG);
    let moves = 0, bursts = 0;
    while (!st.over && moves < 4000) {
      const plan = greedyPlan(st);
      if (!plan) break;
      const step = applyPlan(st, plan);
      if (!step) break;
      st = step.state; moves++;
      if (step.result.rewardBurst?.length) bursts++;
    }
    expect(moves).toBeLessThan(4000);
    expect(bursts).toBeGreaterThan(0);
  });
});
