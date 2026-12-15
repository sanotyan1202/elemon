import { Link } from 'react-router-dom'
import { monsterArt } from '../../core/art'
import { levelOf } from '../../core/monster'
import { useApp } from '../AppContext'
import InstallGuide from '../InstallGuide'
import { MonsterImage } from '../MonsterImage'
import { useMonster } from '../useMonster'
import { useBgm } from '../useSound'

export default function Home() {
  const { store, art } = useApp()
  const { profile } = useMonster()
  useBgm('home')
  const entry = profile ? monsterArt(art, profile.species, profile.maxLearned) : null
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
          <p className="monster-level">Lv.{levelOf(profile.maxLearned)}</p>
          <p>おぼえた かんじ {profile.maxLearned}じ</p>
        </section>
      )}
      <nav className="menu">
        <Link className="btn" to="/practice">れんしゅう</Link>
        <Link className="btn" to="/test">しょうテスト</Link>
        <Link className="btn" to="/monster">モンスター</Link>
        <Link className="btn" to="/records">きろく</Link>
      </nav>
      <p className="credits-link"><Link to="/credits">しゅってん</Link></p>
    </main>
  )
}
