/** @type {import('@capacitor/cli').CapacitorConfig} */
const config = {
  appId: 'com.crysta.app',
  appName: 'Crysta',
  webDir: 'dist',
  bundledWebRuntime: false,
  plugins: {
    SystemBars: { insetsHandling: 'disable' },
    LocalNotifications: { smallIcon: 'ic_stat_crysta', iconColor: '#8A8A8A' },
  },
  server: {
    androidScheme: 'https',
  },
};

export default config;
