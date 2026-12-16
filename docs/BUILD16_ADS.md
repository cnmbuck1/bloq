# Build 16: ads and Remove Ads

Chris chose items 1 to 3 of the monetization plan on 2026-12-03: opt-in rewarded ads, light interstitials between games, and a Remove Ads purchase. Built on the Firebase Analytics work (PR #11). Not yet verified on a device.

## What players see

**1. Rewarded ads (always the player's choice)**
- **Continue.** When a Classic run has no moves left, a sheet offers "Watch to continue". Watching to the end clears the two fullest rows and the two fullest columns (more if still stuck), deals a fresh tray, and the run goes on with the same score. Once per game. Cleared blocks score nothing and Pulses in them don't fire. Not offered in the Daily Challenge (everyone plays the same board) or the tutorial. "No thanks" goes to the results as before.
- **Save a streak.** If exactly one day (yesterday) was missed, no Streak Freeze covered it, and the streak was 2 days or more, a sheet on the home screen offers to save it (once per day by itself, and as a button on the Daily screen for the rest of that day). The missed day becomes a frozen day, as if a Freeze had covered it. At most once every 7 days, so Freezes keep their value.
- The offer only appears when an ad is actually loaded. Closing the ad early gives no reward and says so.

**2. Interstitials (between games only)**
- Shown when the player leaves a results screen (Play Again, Home, Daily), never during a game.
- Never in a player's first 3 sessions (a session is a launch, or a return after 30 minutes away).
- At most one every 2 finished games and every 4 minutes, and none within 3 minutes of a rewarded ad the player chose to watch.
- None at all after the Remove Ads purchase. The rules are in src/game/adPolicy.ts (`AD_RULES`), easy to tune once analytics shows how players react.

**3. Remove Ads**
- Settings > Ads: "Remove Ads · $3.99" (the price comes from the App Store in the player's currency), "Restore Purchases", and "Ad Privacy" for players in regions where Google's consent rules require a way to change their choice.
- It removes the interstitials. The optional videos for a Continue or a streak save stay available, and the Settings text says so. (One flag to change if you would rather give buyers free Continues instead.)
- StoreKit 2 on the device, no server. Refunds and purchases made on another device are picked up automatically.

**Consent.** Updated for 1.0.1 after App Review (Guideline 2.1) could not find the tracking prompt in 1.0 (115), which waited for a finished game. Now, about a second after launch, every new player sees Google's consent form (only in the EEA, UK, Switzerland and US states that require it), then Apple's "Allow BLOQ to track your activity?" prompt, once. The Google ads SDK starts and loads ads only after that answer. The prompt comes from ios/App/App/TrackingPlugin.swift, which waits until the app is active so iOS doesn't skip it (iPhone and iPad). Saying no still gets ads, just less personalised ones; the game plays the same.

## Your setup steps (Chris)

Until these are done the app uses Google's test ads and the purchase shows no price, so nothing is broken in the meantime.

**A. AdMob** (admob.google.com, sign in with a Google account)
1. Create an AdMob account, and fill in Payments (tax and bank details) so you can be paid.
2. Apps > Add app > iOS. If BLOQ isn't on the App Store yet, choose "No" for "Is the app listed?", name it BLOQ. AdMob will link it to the store listing after release.
3. Copy the **App ID** (looks like `ca-app-pub-1234567890123456~1234567890`).
4. Ad units > Add ad unit > **Rewarded**: name it "Rewarded", reward amount 1, item "Continue". Copy its **ad unit ID** (looks like `ca-app-pub-1234567890123456/1234567890`).
5. Add ad unit > **Interstitial**: name it "Between games". Copy its ad unit ID.
6. Privacy & messaging > GDPR: create a message for iOS (the default "Consent" choices are fine), and publish it. Do the same under "US state regulations". Optionally add an "IDFA explainer" message under "IDFA" too.
7. Send me the three IDs (app ID, rewarded unit, interstitial unit). They are not secret.

**B. App Store Connect** (appstoreconnect.apple.com)
1. Agreements, Tax, and Banking: the **Paid Apps** agreement must be active, with bank and tax info. In-app purchases don't work without it.
2. Apps > BLOQ > Monetization > In-App Purchases > "+": type **Non-Consumable**, Reference Name "Remove Ads", Product ID **`bloq.removeads`** (exactly this).
3. Price: $3.99 (USD tier), all countries. Add an English display name "Remove Ads" and description "Removes the ads between games. Optional reward videos stay available."
4. Add the review screenshot it asks for (a phone screenshot of the Settings > Ads section is fine; I can provide one) and leave review notes empty.
5. When you submit the app version, tick this in-app purchase in the "In-App Purchases and Subscriptions" section of the version page so it's reviewed together with the app.
6. In TestFlight the purchase uses a sandbox account and costs nothing.

**C. Privacy label** (App Store Connect > App Privacy). With AdMob, Firebase Analytics and the purchase together, answer:

| Data type | Linked to the user | Used for tracking | Purposes |
|---|---|---|---|
| Identifiers > Device ID | No | Yes | Third-Party Advertising, Analytics |
| Location > Coarse Location | No | Yes | Third-Party Advertising, Analytics |
| Usage Data > Product Interaction | No | Yes | Third-Party Advertising, Analytics |
| Usage Data > Advertising Data | No | Yes | Third-Party Advertising, Analytics |
| Diagnostics > Crash Data | No | No | Analytics, App Functionality |
| Diagnostics > Performance Data | No | Yes | Third-Party Advertising, Analytics |
| Diagnostics > Other Diagnostic Data | No | No | Analytics |
| Purchases > Purchase History | No | No | Analytics |

"Used for tracking: Yes" is the honest answer for AdMob once a player allows tracking; it is what most ad-supported games declare, and it is why the app shows Apple's tracking prompt. Purchase History is there only because purchase events go to Firebase. Google's guides: https://developers.google.com/admob/ios/privacy/data-disclosure and https://support.google.com/analytics/answer/10285841. You are responsible for the final answers.

**D. Privacy policy** (linked from the store listing): add that BLOQ shows ads from Google AdMob, which may use the device's advertising identifier when the player allows tracking, and that players can change ad choices in Settings > Ads > Ad Privacy (EEA/UK) and in iOS Settings > Privacy & Security > Tracking.

**E. Before submission:** I swap the test IDs for your real ones (app ID in ios/App/App/Info.plist, ad units in src/platform/ads.ts). Don't submit with the test app ID.

## Technical notes

- Ads: `@capacitor-community/admob` 8.5.1 (Capacitor 8; v9 needs Capacitor 9), Google Mobile Ads SDK 13.11 and UMP via Swift Package Manager. Wrapper: src/platform/ads.ts. Info.plist has `GADApplicationIdentifier` (Google's sample ID for now), `NSUserTrackingUsageDescription`, and Google's 50 `SKAdNetworkItems`.
- Purchase: ios/App/App/StorePlugin.swift (StoreKit 2, registered in BloqBridgeViewController next to Game Center), JS side src/platform/store.ts, product id `REMOVE_ADS_PRODUCT`.
- Engine: `continueGame` / `canContinue` in src/engine/game.ts (`GameState.continued`); `rescuableStreak` / `rescueStreak` in src/game/dailyRecords.ts (`DailyRecords.rescued`). Pacing: src/game/adPolicy.ts, stored under `bloq.ads`.
- Browser preview / dev builds show a stand-in "TEST AD" screen (5 s for rewarded, close early for no reward) and simulate the purchase, so every flow can be tried without a phone.
- Analytics (forwarded to Firebase): `ad_rewarded_offered|shown|completed|failed` (`placement` continue/streak, `reason`), `ad_interstitial_shown|skipped` (`reason` grace/time/rewarded/not_loaded), `iap_purchase_started|completed|failed`, `iap_restore_completed`, `consent_att_result`.
- Tests: tests/build16.test.ts (Continue on bot-played games, streak rescue rules, ad pacing).
- Not verified on a device: real ad loading, the consent forms, ATT, and StoreKit. Check on TestFlight with test ads and a sandbox account.
