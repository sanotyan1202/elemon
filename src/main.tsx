import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// まるい 日本語フォント（アプリに 同梱。オフラインでも つかえる）。つかう 太さだけ
import '@fontsource/m-plus-rounded-1c/latin-500.css'
import '@fontsource/m-plus-rounded-1c/latin-800.css'
import '@fontsource/m-plus-rounded-1c/japanese-500.css'
import '@fontsource/m-plus-rounded-1c/japanese-800.css'
import './index.css'
import './ui/styles.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
