// Build 16: the "Remove Ads" in-app purchase. On iPhone it talks to ios/App/App/StorePlugin.swift (StoreKit 2,
// NOT YET VERIFIED ON A DEVICE). Ownership is cached locally so the game knows straight away at launch, then refreshed
// from the App Store's own records (which also catches refunds and purchases made on another device).
// Developer builds in the browser simulate the purchase so the flow can be tried.

import { Capacitor, registerPlugin } from '@capacitor/core';
import { track } from './analytics';
import { load, store } from './storage';

/** App Store Connect Product ID of the Non-Consumable "Remove Ads" purchase. */
export const REMOVE_ADS_PRODUCT = 'bloq.removeads';
const KEY = 'bloq.iap';

interface NativeStore {
  getProduct(o: { productId: string }): Promise<{ found: boolean; price?: string; title?: string }>;
  purchase(o: { productId: string }): Promise<{ state: 'purchased' | 'pending' | 'cancelled' | 'failed' | 'unverified' | 'unavailable' | 'unknown'; error?: string }>;
  entitlements(): Promise<{ owned: string[] }>;
  restore(): Promise<{ owned: string[]; error?: string }>;
  addListener(e: 'entitlementsChanged', f: (d: { productId: string; revoked: boolean }) => void): Promise<{ remove(): Promise<void> }>;
}

const native = Capacitor.isNativePlatform();
const plugin = native ? registerPlugin<NativeStore>('Store') : null;
const devBuild = import.meta.env.DEV || import.meta.env.MODE === 'preview';

let owned = (() => { try { return JSON.parse(load(KEY) ?? '{}').removeAds === true; } catch { return false; } })();
let listeners: (() => void)[] = [];

function setOwned(v: boolean) {
  if (v === owned) return;
  owned = v;
  store(KEY, JSON.stringify({ removeAds: v }));
  listeners.forEach((f) => f());
}

export const adsRemoved = () => owned;
export const storeSupported = () => !!plugin || devBuild;
export function onPurchasesChanged(f: () => void) { listeners.push(f); }

/** Launch: refresh ownership from the App Store and listen for changes. Never throws. */
export async function initStore(): Promise<void> {
  if (!plugin) return;
  void plugin.addListener('entitlementsChanged', () => { void refresh(); }).catch(() => {});
  await refresh();
}

async function refresh() {
  if (!plugin) return;
  try { setOwned((await plugin.entitlements()).owned.includes(REMOVE_ADS_PRODUCT)); } catch { /* keep the cached answer */ }
}

/** The localised price ("$3.99"), or null when the product can't be loaded (offline, or not set up yet). */
export async function removeAdsPrice(): Promise<string | null> {
  if (!plugin) return devBuild ? '$3.99' : null;
  try { const p = await plugin.getProduct({ productId: REMOVE_ADS_PRODUCT }); return p.found ? p.price ?? null : null; } catch { return null; }
}

export type PurchaseResult = 'purchased' | 'pending' | 'cancelled' | 'failed';

export async function buyRemoveAds(): Promise<PurchaseResult> {
  track('iap_purchase_started', { product: REMOVE_ADS_PRODUCT });
  let state: string, error = '';
  if (!plugin) {
    state = devBuild ? 'purchased' : 'failed';
  } else {
    try { const r = await plugin.purchase({ productId: REMOVE_ADS_PRODUCT }); state = r.state; error = r.error ?? ''; } catch (e) { state = 'failed'; error = String(e); }
  }
  if (state === 'purchased') {
    setOwned(true);
    track('iap_purchase_completed', { product: REMOVE_ADS_PRODUCT });
    return 'purchased';
  }
  const result: PurchaseResult = state === 'pending' || state === 'cancelled' ? state : 'failed';
  track('iap_purchase_failed', { product: REMOVE_ADS_PRODUCT, reason: (state + (error ? `: ${error}` : '')).slice(0, 90) });
  return result;
}

/** "Restore Purchases". Resolves whether Remove Ads is owned afterwards. */
export async function restorePurchases(): Promise<boolean> {
  if (!plugin) { track('iap_restore_completed', { owned: owned }); return owned; }
  try {
    const r = await plugin.restore();
    setOwned(r.owned.includes(REMOVE_ADS_PRODUCT));
  } catch { /* keep */ }
  track('iap_restore_completed', { owned });
  return owned;
}
