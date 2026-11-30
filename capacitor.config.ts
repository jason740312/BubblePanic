import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'tw.bubblepanic.playground',
  appName: '彩球小樂園',
  webDir: 'dist',
  backgroundColor: '#f4edff',
  android: {
    backgroundColor: '#f4edff',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
