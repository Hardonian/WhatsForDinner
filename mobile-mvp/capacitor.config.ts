// Capacitor configuration for Android Play Store packaging (.aab).
// Keep Android SDK / Capacitor binaries out of the lightweight web prototype until packaging.
// See docs/PLAY_STORE_READY.md and mobile-mvp/README.md for the Android App Bundle (.aab) build flow.
//
// Target Android SDK compatibility (enforced in android/variables.gradle after `npx cap add android`):
//   minSdkVersion     = 24  (Android 7.0+, required by Capacitor 6/7 & modern WebView)
//   compileSdkVersion = 35  (Android 15)
//   targetSdkVersion  = 35  (Google Play API level 35 requirement)
const config = {
  appId: "com.hardonian.whatsfordinner",
  appName: "Hearthline",
  webDir: "dist",
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    backgroundColor: "#FAF7F2",
    adjustMarginsForEdgeToEdge: "auto",
  },
  server: {
    androidScheme: "https",
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: "LIGHT",
      backgroundColor: "#FAF7F2",
    },
    SplashScreen: {
      backgroundColor: "#FAF7F2",
      launchShowDuration: 400,
      launchAutoHide: true,
      showSpinner: false,
      androidScaleType: "CENTER_INSIDE",
    },
  },
};

export default config;
