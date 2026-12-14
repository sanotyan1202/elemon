import { Link } from 'react-router-dom'

export default function Home() {
  return (
    <main>
      <h1>かんじー</h1>
      <nav>
        <Link to="/practice">れんしゅう</Link>
        <Link to="/test">しょうテスト</Link>
        <Link to="/records">きろく</Link>
      </nav>
    </main>
  )
}
