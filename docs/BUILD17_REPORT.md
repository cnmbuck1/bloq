# Build 17: level-ups that feel like a win

Chris found winning a level anticlimactic but did not want board resets that kill momentum. The board is never
reset. Instead a level-up is now a short moment with a real reward, and every fifth level is a bigger milestone.

## What happens on a level-up (Classic)

1. **The moment.** A gold ribbon sweeps across the board: `LEVEL 6` with the level title underneath, or the new
   gem and its name (`NEW GEM · EMERALD`) when the material changes. The frame glows gold, a soft flash, a fuller
   sound sting (low swell, rising run, held chord) and a strong haptic (heavy double hit into a success).
2. **The reward: a free blast.** About 0.3 s later a Pulse-style shockwave clears the most crowded 3x3 spot on the
   board (ties go to the spot nearest the middle), with its own boom and haptic.
3. **Every 5th level (5, 10, 15, ...): a milestone.** On top of the blast, the fullest row and the fullest column
   sweep away, and +25% Overdrive charge flies into the meter as gold sparks. The ribbon runs longer and the
   sting adds a bell flourish. The top bar reads `MILESTONE · BONUS CLEAR + OVERDRIVE`.

Rules that keep it fair:
- Reward clears score **no points** (the score only comes from the player's own moves).
- **Pulse Blocks are never removed** by the reward; they stay the player's to set off.
- Milestone charge follows the usual Overdrive rule: none while Overdrive is active.
- Daily Challenge and the tutorial have no levels, so they are unchanged.
- Input stays live. Placing or rotating during the celebration settles it at once (Build 13 behaviour).
- The reward is computed in the engine (`src/engine/levelReward.ts`) and saved with the move, so closing the app
  mid-celebration cannot lose or double it.

## Balance

60 bot games each (greedy bot, eager Overdrive): median score 17,646 to 22,184, average 19,723 to 21,215, median
level 5 to 6, median game length 110 to 139 placements. A noticeable help, not a free ride: games still end. If it
feels too generous after play, the knobs are in `DEFAULT_LEVEL_REWARD` (burst on/off, milestone interval, charge).

## Performance

Desktop Chromium at iPhone 14 size and 3x scale: the blast and the milestone keep the same frame pacing as an
ordinary triple clear and as the old Level 5 material transition (p50 16.7 ms, p95 33 ms). Particles stay under the
existing caps and nothing uses live blur or filters. Not yet measured on a real iPhone.

## Dev scenarios (new group "Build 17")

- Level-up blast: finish the bottom row to reach Level 3.
- Milestone: Level 5 (single at row 7, column 7), and Milestone: Level 10.

## Tests

`tests/build17.test.ts`: burst location and contents, Pulses kept, no points, no reward without a level-up,
milestone lines and charge, milestone detection across multi-level moves, empty board, Daily, bot games still end.
Full suite: 191 passed.

Screenshots: `/mnt/project-files/bloq/build17/`.
