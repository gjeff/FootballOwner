import { createRouter, createWebHashHistory, type RouteRecordRaw } from 'vue-router'

// Routes come back as each step lands: New Game (step 3), the Start of League Year overview
// and the management screens after it.
const routes: RouteRecordRaw[] = [
  { path: '/', name: 'entry', component: () => import('../views/entry/EntryScreen.vue') },
]

if (import.meta.env.DEV) {
  routes.push({ path: '/dev/ui-kit', name: 'dev-ui-kit', component: () => import('../views/dev/UiKit.vue') })
}

// Hash history: works from file:// inside a Capacitor WebView with no server rewrites.
const router = createRouter({ history: createWebHashHistory(), routes })

export default router
