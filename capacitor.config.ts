import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.logan.assistant',
  appName: 'logan',
  webDir: 'dist',
  backgroundColor: '#0f1113',
  loggingBehavior: 'debug',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#0f1113',
  },
};

export default config;
