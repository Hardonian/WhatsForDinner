// Capacitor configuration for Android Play Store packaging (.aab).
// Keep Android SDK / Capacitor binaries out of the lightweight web prototype until packaging.
// See mobile-mvp/README.md for the 3-command Android App Bundle (.aab) build flow.
const config = {
  appId: "com.hardonian.whatsfordinner",
  appName: "What's For Dinner: Hearthline",
  webDir: "dist",
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    backgroundColor: "#FAF7F2",
  },
  server: {
    androidScheme: "https",
  },
};

export default config;
