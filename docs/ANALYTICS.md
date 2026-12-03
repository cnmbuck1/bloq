# BLOQ analytics (Build 16): Firebase

## How it works

- Every gameplay moment is logged by `track()` in `src/platform/analytics.ts`, as before. That log stays on the device (dev menu export) and is the source of truth.
- `src/platform/firebase.ts` forwards a curated subset to Google Analytics for Firebase through the native `@capacitor-firebase/analytics` plugin. Per-move events (each placement, rotation, line, pulse) stay local.
- Firebase is on only when **all** of these hold: the iOS build bundled `GoogleService-Info.plist` (the TestFlight workflow does this from the `FIREBASE_IOS_PLIST` secret and builds the web bundle with `BLOQ_FIREBASE=1`), the app runs natively, and the player left **Settings > Share anonymous stats** on (default on). Turning it off calls the SDK's `setAnalyticsCollectionEnabled(false)`.
- Firebase is built with the `AnalyticsWithoutAdIdSupport` package trait, so it never reads the Advertising ID (IDFA). No user ID is set; Firebase uses its own random app instance ID.
- Without the secret, the app builds and behaves exactly as before.

## Setup (one time, about 10 minutes)

1. Go to https://console.firebase.google.com and click **Create a project**. Name it `BLOQ`. When asked, keep **Google Analytics** turned on and pick or create an Analytics account.
2. In the new project, click the **iOS+** icon ("Add app").
   - Apple bundle ID: `com.cnmbuckstudios.bloq` (must match exactly)
   - App nickname: `BLOQ`; App Store ID can be left empty.
   - Click **Register app**, then **Download GoogleService-Info.plist**. Skip the remaining SDK steps (already done in code).
3. Open the downloaded file in a text editor (TextEdit is fine), select all and copy.
4. In GitHub: repository **cnmbuck1/bloq > Settings > Secrets and variables > Actions > New repository secret**. Name `FIREBASE_IOS_PLIST`, paste the whole file as the value, save.
   - The repository is public, so the file is kept out of git (`.gitignore`) and only lives in this secret.
5. The next TestFlight build includes Firebase. Events appear in the Firebase console under **Analytics > Realtime** within minutes and in the standard reports within about 24 hours.

## Events sent to Firebase

| Firebase event | When | Params |
|---|---|---|
| `tutorial_begin` | Tutorial starts | |
| `tutorial_step` | Each tutorial step shown | `step`, `of` |
| `tutorial_complete` / `tutorial_skip` | Tutorial finished or skipped | `step` (skip) |
| `first_placement`, `first_line`, `first_pulse` | First of each in a run | `ms`, `placements`, `mode` |
| `first_overdrive` | Player's first ever Overdrive | `ms`, `placements`, `assisted`, `games_played` |
| `game_start` | Classic or Daily run starts | `mode`, `game_in_session` |
| `game_end` | Run ends | `mode`, `score`, `level`, `material`, `placements`, `lines`, `duration_ms`, `overdrives`, `perfect`, `rotations`, `game_in_session` |
| `game_abandon` | Run left for a new one | `mode`, `score`, `placements` |
| `game_replay` | New run within 10 s of the last one ending | `mode` |
| `level_up` | Level reached | `level`, `ms`, `placements`, `score` |
| `overdrive_start` / `overdrive_end` | Overdrive triggered / finished | `mode`, `placements`, `score`, `ms`, `rescue` |
| `perfect_clear` | Board cleared | `lines`, `chain` |
| `daily_start` | Daily started (`replay`=1 on retries) | `day`, `attempt` |
| `daily_complete` | Daily finished | `day`, `score`, `attempt`, `first`, `streak` |
| `streak_milestone` | Daily streak reaches 3, 7, 14, 30, 60, 100, 365 | `streak` |
| `streak_freeze_earn` / `streak_freeze_use` | Freeze earned / auto-spent | `streak`, `held` / `days`, `left` |
| `material_unlock` / `material_select` | Material unlocked / chosen | `material`, `level` / `mode` |
| `unlock_achievement` | Achievement earned | `achievement_id` |
| `share` | Share tapped | `content_type` (classic/daily), `level`, `rank` |
| `leaderboard_view` | Rankings opened | `board`, `game_center` |
| `ad_rewarded_*`, `ad_interstitial_*`, `iap_purchase_*`, `iap_restore_completed`, `consent_att_result` | Ads and Remove Ads (added by that work) | `placement`, `reason`, `result`, ... |

User properties: `games_played` (0, 1+, 5+, 20+, 50+, 200+), `best_level`, `daily_streak` (0, 1+, 3+, 7+, 14+, 30+), `tutorial_done`.

Firebase also logs `first_open`, `session_start`, `user_engagement`, `app_update` and (for StoreKit purchases) `in_app_purchase` on its own, which gives retention (Day 1 / 7 / 30) and engagement time for free.

**To see params in reports**, register them once in the Firebase console under **Analytics > Custom definitions**: suggested dimensions `mode`, `material`, `placement`, `day`; metrics `score`, `level`, `duration_ms`, `streak`. (Up to 50 of each. Params are always visible in DebugView and BigQuery regardless.)

## Questions this answers

- **First-session funnel**: `first_open` > `tutorial_begin` > `tutorial_step` 1..N > `tutorial_complete` > `game_start` > `first_line` > `first_pulse` > `first_overdrive` > `game_end`. Build a Funnel exploration in Analytics.
- **Retention drivers**: compare Day 7 retention for players who hit `first_overdrive` or `streak_milestone` vs not.
- **Session shape**: `game_in_session`, `game_replay`, `duration_ms` set ad frequency (e.g. interstitial every N games).
- **Monetization placements**: `ad_rewarded_offered` vs `ad_rewarded_completed` by `placement`; `iap_purchase_completed` by `games_played` bucket.

## App Store privacy label (App Store Connect > App Privacy)

For Firebase Analytics as configured here (no IDFA, no user ID), the usual answers are:

| Data type | Collected | Linked to user | Used for tracking | Purpose |
|---|---|---|---|---|
| Identifiers > Device ID (Firebase app instance ID) | Yes | No | No | Analytics |
| Usage Data > Product Interaction | Yes | No | No | Analytics |
| Diagnostics > Other Diagnostic Data | Optional (Firebase notes SDK/OS info) | No | No | Analytics |
| Location > Coarse Location | Only if you count Google's IP-derived region; many apps declare it to be safe | No | No | Analytics |

Google says the developer is responsible for the final answers; see https://support.google.com/analytics/answer/10285841. **When ads ship**, AdMob adds its own answers (Advertising Data, Device ID used for third-party advertising, and "used for tracking" if personalised ads with ATT consent); follow Google's AdMob disclosure guide at that point: https://developers.google.com/admob/ios/privacy/data-disclosure.

Also: mention analytics in the privacy policy linked from the store listing ("we use Google Analytics for Firebase to collect anonymous gameplay statistics; you can turn this off in Settings").

## Testing

- Unit tests: `tests/build16-firebase.test.ts` checks every forwarded event and param against Firebase's naming rules and reserved names.
- On device: events reach **Realtime** a few minutes after play. DebugView needs a Mac (Xcode launch argument `-FIRDebugEnabled`), so it isn't available from TestFlight.
