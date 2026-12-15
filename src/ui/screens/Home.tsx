import { Link } from 'react-router-dom'
import { creature, formArt } from '../../core/art'
import { formOf } from '../../core/growth'
import { useApp } from '../AppContext'
import { ExpBar } from '../ExpBar'
import InstallGuide from '../InstallGuide'
import { MonsterImage } from '../MonsterImage'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'

export default function Home() {
  const { store, art } = useApp()
  const { profile } = useMonster()
  useBgm('home')
  const entry = profile ? formArt(creature(art, profile.species)!, formOf('starter', profile.exp)) : null
  return (
    <main className="screen">
      <InstallGuide />
      <Link className="settings-link" to="/settings">せってい</Link>
      <h1>かんじー</h1>
      {!store.available && <p className="notice">この ブラウザでは きろくが のこせません</p>}
      {profile && entry && (
        <section className="home-monster">
          <div className="monster-band">
            <MonsterImage art={entry} facing="right" className="monster-hero" />
          </div>
          <p className="monster-name">{entry.name}</p>
          <ExpBar exp={profile.exp} />
        </section>
      )}
      <nav className="menu">
        <Link className="btn primary stage-main" to="/stages">ステージ</Link>
        <Link className="btn" to="/practice">じゆうれんしゅう</Link>
        <Link className="btn" to="/test">がくねんテスト</Link>
        <Link className="btn" to="/monster">モンスター</Link>
        <Link className="btn" to="/records">きろく</Link>
      </nav>
      <p className="credits-link"><Link to="/credits">しゅってん</Link></p>
    </main>
  )
}
