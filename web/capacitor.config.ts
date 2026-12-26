import type { CapacitorConfig } from '@capacitor/cli';

const allowCleartext = process.env.CAP_ALLOW_CLEARTEXT === 'true';

const config: CapacitorConfig = {
  appId: 'sd.sudanphones.app',
  appName: 'Mobiely',
  webDir: 'dist',
  server: {
    androidScheme: allowCleartext ? 'http' : 'https',
    cleartext: allowCleartext,
  },
  android: {
    allowMixedContent: allowCleartext,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
    SocialLogin: {
      providers: {
        google: true,
        facebook: false,
        apple: false,
        twitter: false,
      },
    },
  },
};

export default config;
