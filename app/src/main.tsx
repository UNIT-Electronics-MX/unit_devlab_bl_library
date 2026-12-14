import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App.tsx'
import { BluetoothProvider } from '@features/bluetooth/BluetoothProvider.tsx' 

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(console.warn)
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BluetoothProvider>
      <App />
    </BluetoothProvider>
  </StrictMode>,
)
