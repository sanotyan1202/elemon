import { Link } from 'react-router-dom'
import { useApp } from '../AppContext'

export default function Home() {
  const { store } = useApp()
  return (
    <main className="screen">
      <h1>かんじー</h1>
      {!store.available && <p className="notice">この ブラウザでは きろくが のこせません</p>}
      <nav className="menu">
        <Link className="btn" to="/practice">れんしゅう</Link>
        <Link className="btn" to="/test">しょうテスト</Link>
        <Link className="btn" to="/records">きろく</Link>
      </nav>
    </main>
  )
}