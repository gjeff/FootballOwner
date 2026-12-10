import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.sofaspudsports.footballowner',
  appName: 'Football Owner',
  webDir: 'dist',
  plugins: {
    // Light status/nav bar icons over the dark-green field background
    SystemBars: { style: 'DARK', hidden: true },
  },
}

export default config