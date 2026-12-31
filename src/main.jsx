import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import './redesign.css'
import './features.css'
import { startFeedback, startupSound } from './feedback.js'
import { resumeTab, startPullRefresh } from './pullRefresh.js'
import { playStartup } from './startup.js'
import ErrorBoundary from './ErrorBoundary.jsx'
import { initPlatformStorage, isNativeApp } from './platformStorage.js'
import { App as CapacitorApp } from '@capacitor/app'

const introStarted = !resumeTab && playStartup() ? performance.now() : null
startFeedback()
startPullRefresh()

const startApp = async () => {
  try {
    await initPlatformStorage()
  } catch (error) {
    console.error('Crysta storage initialization failed.', error)
  }

  // Played here because the sound setting is only known once storage has loaded.
  if (introStarted !== null) startupSound((performance.now() - introStarted) / 1000)

  if (isNativeApp()) {
    await CapacitorApp.addListener('backButton', () => {
      window.dispatchEvent(new CustomEvent('crysta-back'))
    })
  }

  ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
  )
}

startApp()

if ('serviceWorker' in navigator && !isNativeApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // The app remains usable normally if service-worker registration fails.
    })
  })
}