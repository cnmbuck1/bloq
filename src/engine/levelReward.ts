// Build 17 level-up reward. Reaching a level never resets the board (the full board is the tension); instead the
// level-up fires a free Pulse blast at the most crowded 3x3 spot, and every `milestoneEvery` levels it also clears
// the fullest row and column and adds Overdrive charge. Reward clears score nothing, and Pulse Blocks are left in
// place (they stay the player's to trigger). Pure and deterministic: the same board always gives the same reward.

import type { Board } from './board';

export interface LevelRewardConfig {
  /** Fire the 3x3 burst on every level-up. */
  burst: boolean;
  /** Every Nth level is a milestone (0 = none). */
  milestoneEvery: number;
  /** Overdrive charge a milestone adds (never while Overdrive is active). */
  milestoneOd: number;
}

export const DEFAULT_LEVEL_REWARD: LevelRewardConfig = { burst: true, milestoneEvery: 5, milestoneOd: 25 };

export interface LevelReward {
  /** Centre of the burst (-1 when nothing was in reach). */
  center: number;
  /** Cells the burst clears. */
  burst: number[];
  /** Milestone lines and the extra cells they clear (not already in the burst). */
  rows: number[];
  cols: number[];
  lineCells: number[];
  /** Every cleared cell, sorted. */
  all: number[];
}

const clearable = (b: Board, k: number) => !!b.cells[k] && !b.cells[k]!.pulse;

/** A milestone level was reached by a move from `before` to `after`. */
export function milestoneCrossed(before: number, after: number, every: number): boolean {
  if (every <= 0) return false;
  return Math.floor(after / every) > Math.floor(before / every);
}

export function levelReward(board: Board, opts: { burst: boolean; milestone: boolean }): LevelReward {
  const n = board.size;
  const gone = new Set<number>();
  let center = -1;
  const burst: number[] = [];
  if (opts.burst) {
    // Densest 3x3 window (centres kept inside the board); ties go to the window nearest the middle.
    let best = 0, bestDist = Infinity;
    const mid = (n - 1) / 2;
    for (let r = 1; r < n - 1; r++) {
      for (let c = 1; c < n - 1; c++) {
        let cnt = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (clearable(board, (r + dr) * n + c + dc)) cnt++;
        const dist = Math.abs(r - mid) + Math.abs(c - mid);
        if (cnt > best || (cnt === best && cnt > 0 && dist < bestDist)) { best = cnt; bestDist = dist; center = r * n + c; }
      }
    }
    if (center >= 0) {
      const r0 = Math.floor(center / n), c0 = center % n;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const k = (r0 + dr) * n + c0 + dc;
        if (clearable(board, k)) { burst.push(k); gone.add(k); }
      }
    }
  }
  const rows: number[] = [], cols: number[] = [], lineCells: number[] = [];
  if (opts.milestone) {
    const left = (k: number) => clearable(board, k) && !gone.has(k);
    const pick = (cells: (i: number) => number[]) => {
      let bi = -1, bc = 0;
      for (let i = 0; i < n; i++) { const c = cells(i).filter(left).length; if (c > bc) { bc = c; bi = i; } }
      return bi;
    };
    const rowCells = (r: number) => Array.from({ length: n }, (_, c) => r * n + c);
    const colCells = (c: number) => Array.from({ length: n }, (_, r) => r * n + c);
    const r = pick(rowCells);
    if (r >= 0) { rows.push(r); for (const k of rowCells(r)) if (left(k)) { lineCells.push(k); gone.add(k); } }
    const c = pick(colCells);
    if (c >= 0) { cols.push(c); for (const k of colCells(c)) if (left(k)) { lineCells.push(k); gone.add(k); } }
  }
  return { center, burst, rows, cols, lineCells, all: [...gone].sort((a, b) => a - b) };
}
