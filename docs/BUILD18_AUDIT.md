# Build 18: pre-submission audit

Audit of the Build 17 stack (TestFlight 1.0 (112), PRs #9 to #13) before App Store submission.

## What was checked

- Unit tests (191), type check and the release build: all pass.
- Automated play in Chromium at iPhone SE (375x667) and Pro Max (430x932) size, release and developer builds:
  fresh install, tutorial skip, 7 full Classic games (bot, up to 32k points / Level 7, ~260 placements each),
  Overdrive used repeatedly. No page errors, no console errors, frame pacing p50 16.7 ms / p95 33 ms, JS heap
  steady at about 10 MB across games.
- Save and resume: backgrounding mid-game opens Pause; reload + Continue restores board, tray, score, level,
  energy, Overdrive and combo exactly.
- Ads and purchase flows (developer stand-ins): Continue offer, rewarded video, one Continue per game, results
  after the second game over, Remove Ads, Restore Purchases.
- Firebase without GoogleService-Info.plist: the plugin logs and skips configuration (no crash); the web layer
  only forwards events when the build flag is set.
- App Review items: ATT usage string present, consent only after the first finished game, Restore Purchases in
  Settings, test ads only via Google's sample ids, no developer tools in the release bundle.

## Fixed in this build

1. **Closing the app on the Continue offer lost the run.** The save was deleted the moment the game ended, so
   quitting on "Keep this run going?" lost the chance to continue (and the game was never counted). A run that can
   still be continued now stays saved until the player answers; on relaunch Home shows Continue and the offer comes
   back.
2. **The Daily Challenge intro covered the score on the first results screen** on iPhone SE. It now shows once on
   Home, above the Daily card.
3. **Privacy policy in the app** (App Review guideline 5.1.1 requires one inside the app as well as in App Store
   Connect): Settings > Privacy Policy. Same text in `PRIVACY.md` for the App Store Connect URL.
4. **Settings version label** read "BLOQ Build 12"; now "BLOQ 1.0".
5. **How to Play** now explains the level-up blast and the every-5th-level milestone.
6. The TestFlight workflow warns when a build still has Google's test ad ids.

## Still to do before submitting (Chris)

See the thread summary. In short: real AdMob ids (then one more build), the Remove Ads in-app purchase attached
to the version, the four Game Center leaderboards, the App Privacy answers, Privacy Policy and Support URLs, and a
review note about when the tracking prompt appears.

## Not verifiable here

Real-device performance past 100k points, real ad loading, consent forms, ATT and StoreKit. Check those on the
TestFlight build with a sandbox account.
