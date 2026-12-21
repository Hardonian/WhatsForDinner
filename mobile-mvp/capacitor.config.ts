// Capacitor configuration template for Android Play Store packaging.
// Run `npm i @capacitor/core @capacitor/cli @capacitor/android` inside mobile-mvp/
// when preparing the signed Android App Bundle (.aab).
const config = {
  appId: "com.hardonian.whatsfordinner",
  appName: "What's For Dinner",
  webDir: "dist",
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
    backgroundColor: "#FAF8F5",
  },
  server: {
    androidScheme: "https",
  },
};

export default config;
