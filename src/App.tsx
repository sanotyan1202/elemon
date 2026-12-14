import { HashRouter, Route, Routes } from 'react-router-dom'
import Home from './ui/screens/Home'

// Placeholder: replaced by the real AppContext type in Task 8.
export type AppContextValue = Record<string, unknown>

export default function App(_props: { context?: AppContextValue }) {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </HashRouter>
  )
}

