import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cnmbuckstudios.bloq',
  appName: 'BLOQ',
  webDir: 'dist',
  backgroundColor: '#141C2E',
  ios: {
    contentInset: 'never',
    scrollEnabled: false,
    backgroundColor: '#141C2E',
  },
  experimental: {
    ios: {
      spm: {
        // Build 16: Firebase Analytics without the Advertising ID (IDFA) code path, so it never reads the IDFA.
        // Package traits need Swift tools 6.1 (Xcode 16.3+).
        swiftToolsVersion: '6.1',
        packageTraits: { '@capacitor-firebase/analytics': ['AnalyticsWithoutAdIdSupport'] },
      },
    },
  },
};

export default config;
