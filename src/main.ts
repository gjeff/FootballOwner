import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { Capacitor, SystemBars } from '@capacitor/core'

import App from './App.vue'
import router from './router'

import './assets/styles/index.css'

const app = createApp(App)

app.use(createPinia())
app.use(router)

app.mount('#app')

// Full screen on the phone. The SystemBars `hidden` config only applies when the app launches,
// and Android can bring the bars back (e.g. after the app is backgrounded), so hide them here
// at startup and again whenever the app returns to the foreground.
if (Capacitor.isNativePlatform()) {
  const hideBars = () => void SystemBars.hide().catch(() => {})
  hideBars()
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) hideBars()
  })
}
