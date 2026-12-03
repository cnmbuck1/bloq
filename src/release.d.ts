/** True in App Store builds (BLOQ_RELEASE=1): developer tools are compiled out. */
declare const __RELEASE__: boolean;
/** True when the iOS build bundles GoogleService-Info.plist (BLOQ_FIREBASE=1): events go to Firebase Analytics. */
declare const __FIREBASE__: boolean;
