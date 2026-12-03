# Build 15: Daily streaks, first-session Overdrive, pause on background

Chris approved the pre-submission list on 2026-12-03 and asked for items 1, 6 and 7 only. Built on Build 14 (PR #9). Things that already existed were left as they were: sound effects, music and haptics toggles with volumes (Settings), the pause menu, and saving a Classic or Daily run when the app is hidden or closed.

## 1. Daily streaks with rewards and a Streak Freeze

- **Streak Freeze.** Every 5 days in a row earns one (hold up to 2). When a day is missed, a held Freeze is used automatically the next time the app opens, so the streak continues ("Streak saved! A Streak Freeze covered 2 December."). Two missed days need two Freezes; if there are not enough, nothing is spent and the streak ends as before. A frozen day keeps the streak going but does not add to it. Earned only by playing; nothing is sold.
- **Streak rewards.** A 7-day streak unlocks **Royal Sapphire** and a 30-day streak unlocks **Golden Topaz**, two new block materials (gem renders were already in the bundle). They are chosen in Materials (Fixed); progressive mode and level unlocks are unchanged. They unlock from the longest streak, so players who already had a 7 or 30-day streak get them at launch. Material Collector still means the six level materials, and the results screen's "next material" never points at a streak reward.
- **Where it shows.** Home Daily card (streak plus Freezes held), Daily screen (Freezes figure in place of "completed", frozen days as icy tiles in the week strip, one line with the next goal: "1 more day in a row unlocks Royal Sapphire" / "3 more days in a row earns a Streak Freeze"), Daily History (Freezes held and used, frozen days on the calendar, rules in the note), Daily results (a highlighted line when a reward or Freeze is earned, otherwise the next goal).
- Analytics: `streak_freeze_earned`, `streak_freeze_used`.

## 6. First-session check: first Overdrive within ~3 minutes

Measured with the bot (greedy play, and weaker play that places randomly part of the time). Unassisted, the first Overdrive comes after a median of ~25 placements; weaker play often lost the board before reaching it at all (half the time at 50% random play).

Until a player has activated Overdrive once, their Classic games start with the meter **half charged** and a single line charges **15** instead of 10 (`FIRST_RUN_ASSIST` in src/engine/game.ts). Everything else, scoring and the Daily, is unchanged, and the assist switches off at the first activation.

| Bot | Unassisted: median placements (never reached) | Assisted |
| --- | --- | --- |
| Greedy | 25 (2%) | 13 (0.5%) |
| 70% greedy | 27 (20%) | 15 (4.5%) |
| 50% greedy | 28 (48%) | 16 (21%) |

At ~5 seconds a placement that is a little over a minute for a new player. In the browser run, a fresh player had Overdrive ready after 8 to 10 placements. A `first_overdrive` analytics event (time, placements, assisted) records the real figure on device.

## 7. Settings and pause

- Sound effects, music and haptics toggles (with volume sliders) were already in Settings and work from home and from the pause menu.
- **New:** leaving the app mid-game (home button, call, lock) now opens the pause menu, so coming back never drops the player straight into a live board. The run is saved at that moment, so it also survives the app being closed: relaunching shows Continue Classic (or the Daily in progress).

## Tests

174 unit tests pass (10 new in tests/build15.test.ts: Freeze spending and earning, idempotence, frozen calendar days, streak materials, first-run assist and the bot first-Overdrive check). Screenshots for iPhone 14 and iPhone SE sizes: /mnt/project-files/bloq/build15/.
