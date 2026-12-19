import { useCallback, useEffect, useState } from 'react'
import { api } from './api.ts'
import { bytes, useLoad, type Notify } from './util.ts'
import Containers from './views/Containers.tsx'
import Images from './views/Images.tsx'
import Networks from './views/Networks.tsx'
import Volumes from './views/Volumes.tsx'

const VIEWS = ['containers', 'images', 'volumes', 'networks'] as const
type View = (typeof VIEWS)[number]
const ICONS: Record<View, string> = { containers: '▣', images: '◫', volumes: '⛁', networks: '⌘' }

const fromHash = (): View => {
  const v = location.hash.slice(2).split('/')[0] as View
  return VIEWS.includes(v) ? v : 'containers'
}

export default function App() {
  const [view, setView] = useState<View>(fromHash)
  const [toast, setToast] = useState<{ msg: string; kind: 'ok' | 'err' } | null>(null)
  const sys = useLoad(api.system)

  useEffect(() => {
    const on = () => setView(fromHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const notify: Notify = useCallback((msg, kind = 'ok') => {
    setToast({ msg, kind })
    setTimeout(() => setToast((t) => (t?.msg === msg ? null : t)), kind === 'err' ? 6000 : 2500)
  }, [])

  const s = sys.data
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="logo">V</span> Vision</div>
        <nav>
          {VIEWS.map((v) => (
            <a key={v} href={`#/${v}`} className={view === v ? 'active' : ''}>
              <span className="ico">{ICONS[v]}</span>{v[0].toUpperCase() + v.slice(1)}
            </a>
          ))}
        </nav>
        <div className="engine">
          {sys.error ? (
            <><span className="dot err" /> Engine unreachable<div className="muted small">{sys.error}</div></>
          ) : s ? (
            <>
              <div><span className="dot ok" /> Engine running</div>
              <div className="muted small">Docker {s.version} · API {s.apiVersion}</div>
              <div className="muted small">{s.cpus} CPUs · {bytes(s.memTotal)} RAM</div>
              <div className="muted small">{s.running} running · {s.stopped} stopped · {s.images} images</div>
            </>
          ) : <span className="muted">Connecting…</span>}
        </div>
      </aside>
      <main>
        {view === 'containers' && <Containers notify={notify} />}
        {view === 'images' && <Images notify={notify} />}
        {view === 'volumes' && <Volumes notify={notify} />}
        {view === 'networks' && <Networks notify={notify} />}
      </main>
      {toast && <div className={`toast ${toast.kind}`} onClick={() => setToast(null)}>{toast.msg}</div>}
    </div>
  )
}
