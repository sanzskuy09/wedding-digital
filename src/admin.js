import { createApp } from 'vue'
import './style.scss'
import AdminView from './views/AdminView.vue'
import { createAdminStore } from './lib/admin-store.js'

const store = createAdminStore({ fetch: (...args) => fetch(...args) })
createApp(AdminView, { store }).mount('#app')
