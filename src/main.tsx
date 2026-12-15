import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// まるい 日本語フォント（アプリに 同梱。オフラインでも つかえる）。つかう 太さ・文字だけの サブセット
import './ui/fonts.css'
import './index.css'
import './ui/styles.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
