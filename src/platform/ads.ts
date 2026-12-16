// Build 16 ads layer (Google AdMob through @capacitor-community/admob). NOT YET VERIFIED ON A DEVICE.
//
// - Consent first: Google's UMP form (EEA/UK/Switzerland and US states where required), then Apple's App Tracking
//   Transparency prompt, both on launch (1.0.1: App Review must see the ATT prompt on a fresh install, before any ad
//   SDK starts). The ATT prompt comes from ios/App/App/TrackingPlugin.swift, which waits until the app is active so
//   iOS doesn't skip it. Declining tracking still gets (non-personalised) ads; nothing in the game depends on it.
// - Ads are loaded ahead of time and never block play: if one isn't ready, the game carries on without it.
// - Until real AdMob ids are filled in below, Google's test ads are used (and always in developer builds).
// - Outside the iPhone app (browser preview) there is no ad SDK: developer builds show a stand-in "Test ad" card so
//   the flows can be tried; other web builds simply offer no ads.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { track } from './analytics';

/**
 * BLOQ's real AdMob ad unit ids (Build 18). Leave empty to use Google's test ads (developer builds always use them). The AdMob *app* id goes in ios/App/App/Info.plist
 * (GADApplicationIdentifier) and must be changed there at the same time.
 */
export const AD_UNITS = {
  rewarded: 'ca-app-pub-8965676427575286/9603695600',
  interstitial: 'ca-app-pub-8965676427575286/6155193153',
};

/** Google's published iOS demo units: always safe, never pay out. */
const TEST_UNITS = {
  rewarded: 'ca-app-pub-3940256099942544/1712485313',
  interstitial: 'ca-app-pub-3940256099942544/4411468910',
};

type Kind = keyof typeof AD_UNITS;
export type RewardPlacement = 'continue' | 'streak';

const native = Capacitor.isNativePlatform();
const devBuild = import.meta.env.DEV || import.meta.env.MODE === 'preview';
const testing = (k: Kind) => !AD_UNITS[k] || devBuild;
const unitFor = (k: Kind) => (testing(k) ? TEST_UNITS[k] : AD_UNITS[k]);

type AdMobModule = typeof import('@capacitor-community/admob');

/** ios/App/App/TrackingPlugin.swift: Apple's App Tracking Transparency prompt. */
interface NativeTracking {
  status(): Promise<{ status: string }>;
  request(): Promise<{ status: string }>;
}
const tracking = native ? registerPlugin<NativeTracking>('Tracking') : null;
let mod: AdMobModule | null = null;
let ready: Promise<boolean> | null = null;
const loaded: Record<Kind, boolean> = { rewarded: false, interstitial: false };
const loading: Record<Kind, Promise<boolean> | null> = { rewarded: null, interstitial: null };
let showing = false;
let privacyOptionsRequired = false;

/** Hooks so the game can quiet its music and pause while an ad covers the screen. */
let onAdOpen: () => void = () => {};
let onAdClose: () => void = () => {};
export function setAdHooks(open: () => void, close: () => void) { onAdOpen = open; onAdClose = close; }

/** Whether this build can show ads at all (iPhone app, or the developer stand-in). */
export const adsSupported = () => native || devBuild;
export const adShowing = () => showing;
/** UMP says this player must be able to change their ad privacy choices (Settings shows a button then). */
export const privacyOptionsAvailable = () => privacyOptionsRequired;

/**
 * Consent + SDK start, once. Safe to call repeatedly; resolves false if ads can't be requested (declined GDPR
 * consent, offline consent check with no stored answer, or no SDK).
 */
export function prepareAds(): Promise<boolean> {
  if (!native) return Promise.resolve(devBuild);
  ready ??= (async () => {
    try {
      mod = await import('@capacitor-community/admob');
      const { AdMob, AdmobConsentStatus } = mod;
      let info = await AdMob.requestConsentInfo().catch(() => null);
      if (info?.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) {
        info = await AdMob.showConsentForm().catch(() => info);
      }
      privacyOptionsRequired = info?.privacyOptionsRequirementStatus === 'REQUIRED';
      // Apple's prompt comes after Google's form, and only if the player hasn't answered it before.
      // The Google Mobile Ads SDK is not started (and no ad is requested) until this has been answered.
      const att = await tracking?.status().catch(() => null);
      if (att?.status === 'notDetermined') {
        const after = await tracking!.request().catch(() => null);
        track('consent_att_result', { result: after?.status ?? 'unknown', ump: String(info?.status ?? 'unknown') });
      }
      if (info && !info.canRequestAds) return false;
      await AdMob.initialize({ initializeForTesting: testing('rewarded') || testing('interstitial') });
      void preload('rewarded'); void preload('interstitial');
      return true;
    } catch {
      return false;
    }
  })();
  return ready;
}

function preload(k: Kind): Promise<boolean> {
  if (!native) return Promise.resolve(devBuild);
  if (loaded[k]) return Promise.resolve(true);
  loading[k] ??= (async () => {
    try {
      if (!mod || !(await prepareAds())) return false;
      const opts = { adId: unitFor(k), isTesting: testing(k) };
      if (k === 'rewarded') await mod.AdMob.prepareRewardVideoAd(opts);
      else await mod.AdMob.prepareInterstitial(opts);
      loaded[k] = true;
      return true;
    } catch {
      return false;
    } finally {
      loading[k] = null;
    }
  })();
  return loading[k]!;
}

/** True when a rewarded ad can be offered right now (loaded, or loads within `waitMs`). */
export async function rewardedReady(waitMs = 0): Promise<boolean> {
  if (!native) return devBuild;
  if (loaded.rewarded) return true;
  const p = preload('rewarded');
  if (!waitMs) return false;
  return Promise.race([p, new Promise<boolean>((r) => setTimeout(() => r(false), waitMs))]);
}

/** Waits until a full-screen ad has been dismissed (or a safety timeout). */
function waitDismiss(event: string): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    const handle = mod!.AdMob.addListener(event as never, () => { void handle.then((h) => h.remove()); finish(); });
    setTimeout(() => { void handle.then((h) => h.remove()); finish(); }, 120_000);
  });
}

/**
 * Shows a rewarded ad the player asked for. Resolves true only when the reward was earned (the ad was watched
 * to the end) and the ad is gone again. Never throws.
 */
export async function showRewarded(placement: RewardPlacement): Promise<boolean> {
  if (showing) return false;
  track('ad_rewarded_shown', { placement });
  if (!native) return devBuild ? fakeAd('rewarded', placement) : false;
  if (!(await rewardedReady(6000))) { track('ad_rewarded_failed', { placement, reason: 'not_loaded' }); return false; }
  showing = true; onAdOpen();
  const { RewardAdPluginEvents } = mod!;
  const dismissed = waitDismiss(RewardAdPluginEvents.Dismissed);
  let earned = false;
  try {
    await mod!.AdMob.showRewardVideoAd();
    earned = true;
    await dismissed;
  } catch (e) {
    const code = (e as { code?: string })?.code ?? 'error';
    if (code !== 'REWARDED_AD_CANCELLED') track('ad_rewarded_failed', { placement, reason: String(code).slice(0, 60) });
  } finally {
    loaded.rewarded = false;
    showing = false; onAdClose();
    void preload('rewarded');
  }
  if (earned) track('ad_rewarded_completed', { placement });
  return earned;
}

/** Shows an interstitial if one is loaded. Resolves when it's gone (or straight away when none is ready). */
export async function showInterstitial(context: string): Promise<boolean> {
  if (showing) return false;
  if (!native) return devBuild ? fakeAd('interstitial', context) : false;
  if (!loaded.interstitial) { void preload('interstitial'); track('ad_interstitial_skipped', { reason: 'not_loaded', context }); return false; }
  showing = true; onAdOpen();
  const dismissed = waitDismiss(mod!.InterstitialAdPluginEvents.Dismissed);
  let shown = false;
  try {
    await mod!.AdMob.showInterstitial();
    shown = true;
    track('ad_interstitial_shown', { context });
    await dismissed;
  } catch {
    track('ad_interstitial_skipped', { reason: 'show_failed', context });
  } finally {
    loaded.interstitial = false;
    showing = false; onAdClose();
    void preload('interstitial');
  }
  return shown;
}

/** Re-opens Google's privacy choices form (Settings, only when UMP requires it). */
export async function showPrivacyOptions(): Promise<void> {
  if (!native || !mod) return;
  await mod.AdMob.showPrivacyOptionsForm().catch(() => {});
}

/**
 * Developer stand-in for an ad in the browser preview: a full-screen card with a countdown. A rewarded one can be
 * closed early (no reward), like the real thing.
 */
function fakeAd(kind: Kind, label: string): Promise<boolean> {
  return new Promise((resolve) => {
    showing = true; onAdOpen();
    const secs = kind === 'rewarded' ? 5 : 3;
    const el = document.createElement('div');
    el.className = 'fake-ad';
    el.innerHTML = `<div class="fake-ad-card"><small>TEST AD · ${kind === 'rewarded' ? 'REWARDED' : 'INTERSTITIAL'}</small>`
      + `<b>Your ad here</b><span class="fake-ad-count"></span><button type="button" class="fake-ad-close">✕</button></div>`;
    document.body.appendChild(el);
    const count = el.querySelector<HTMLElement>('.fake-ad-count')!;
    let left = secs;
    const tick = () => { count.textContent = left > 0 ? (kind === 'rewarded' ? `Reward in ${left}s` : `${left}s`) : kind === 'rewarded' ? 'Reward earned' : ''; };
    tick();
    const timer = setInterval(() => { left--; tick(); }, 1000);
    el.querySelector('.fake-ad-close')!.addEventListener('click', () => {
      clearInterval(timer); el.remove(); showing = false; onAdClose();
      const earned = left <= 0;
      if (kind === 'interstitial') track('ad_interstitial_shown', { context: label });
      else if (earned) track('ad_rewarded_completed', { placement: label });
      resolve(kind === 'interstitial' || earned);
    });
  });
}
