import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'dev.logan.assistant',
  appName: 'logan',
  webDir: 'dist',
  backgroundColor: '#0a0b0d',
  loggingBehavior: 'none',
  android: {
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
    backgroundColor: '#0a0b0d',
  },
};

export default config;
