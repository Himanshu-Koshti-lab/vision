import { useEffect, useRef, useState } from 'react'
import { api, type Stats } from '../api.ts'
import { attempt, bytes, shortId, useLoad, type Notify } from '../util.ts'

const TABS = ['Logs', 'Inspect', 'Stats', 'Processes'] as const
const MAX_LINES = 5000

function Logs({ id }: { id: string }) {
  const [lines, setLines] = useState<{ s: string; text: string }[]>([])
  const [follow, setFollow] = useState(true)
  const [filter, setFilter] = useState('')
  const [timestamps, setTimestamps] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setLines([])
    const es = new EventSource(`/api/containers/${id}/logs?tail=500${timestamps ? '&timestamps=1' : ''}`)
    let pending: { s: string; text: string }[] = []
    let partial: Record<string, string> = {}
    const flush = setInterval(() => {
      if (!pending.length) return
      const batch = pending
      pending = []
      setLines((l) => { const next = l.concat(batch); return next.length > MAX_LINES ? next.slice(-MAX_LINES) : next })
    }, 150)
    es.addEventListener('log', (e) => {
      const { s, text } = JSON.parse((e as MessageEvent).data)
      const parts = ((partial[s] ?? '') + text).split('\n')
      partial[s] = parts.pop() ?? ''
      for (const p of parts) pending.push({ s, text: p })
    })
    es.addEventListener('end', () => es.close())
    return () => { es.close(); clearInterval(flush) }
  }, [id, timestamps])

  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight
  }, [lines, follow])

  const f = filter.toLowerCase()
  const shown = f ? lines.filter((l) => l.text.toLowerCase().includes(f)) : lines
  return (
    <>
      <div className="toolbar">
        <input placeholder="Filter logs" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <label className="check"><input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Follow</label>
        <label className="check"><input type="checkbox" checked={timestamps} onChange={(e) => setTimestamps(e.target.checked)} /> Timestamps</label>
        <button onClick={() => setLines([])}>Clear</button>
      </div>
      <div className="logs" ref={box} onScroll={(e) => {
        const el = e.currentTarget
        setFollow(el.scrollHeight - el.scrollTop - el.clientHeight < 30)
      }}>
        {shown.map((l, i) => <div key={i} className={l.s}>{l.text || ' '}</div>)}
        {!shown.length && <div className="muted">No log output.</div>}
      </div>
    </>
  )
}

function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
  return (
    <div className="meter">
      <div className="meter-head"><span>{label}</span><strong>{text}</strong></div>
      <div className="bar"><span style={{ width: `${Math.min(100, max ? (value / max) * 100 : 0)}%` }} /></div>
    </div>
  )
}

function StatsView({ id, cpus }: { id: string; cpus: number }) {
  const [s, setS] = useState<Stats | null>(null)
  const [hist, setHist] = useState<number[]>([])
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    const tick = async () => {
      try {
        const next = await api.stats(id)
        if (!alive) return
        setS(next); setErr(null); setHist((h) => [...h.slice(-59), next.cpuPercent])
      } catch (e) { if (alive) setErr((e as Error).message) }
      if (alive) setTimeout(tick, 1500)
    }
    tick()
    return () => { alive = false }
  }, [id])
  if (err) return <div className="alert">{err}</div>
  if (!s) return <p className="muted">Sampling…</p>
  const peak = Math.max(5, ...hist) * 1.2
  return (
    <div className="stats">
      <Meter label="CPU" value={s.cpuPercent} max={cpus * 100} text={`${s.cpuPercent.toFixed(1)}% of ${cpus * 100}%`} />
      <Meter label="Memory" value={s.memUsed} max={s.memLimit} text={`${bytes(s.memUsed)} / ${bytes(s.memLimit)}`} />
      <svg className="spark" viewBox="0 0 60 20" preserveAspectRatio="none">
        <polyline fill="none" strokeWidth="0.6" points={hist.map((v, i) => `${i + (60 - hist.length)},${20 - (v / peak) * 19}`).join(' ')} />
      </svg>
      <div className="kv">
        <span>Network I/O</span><strong>↓ {bytes(s.netRx)} · ↑ {bytes(s.netTx)}</strong>
        <span>Block I/O</span><strong>read {bytes(s.blockRead)} · write {bytes(s.blockWrite)}</strong>
        <span>PIDs</span><strong>{s.pids}</strong>
      </div>
    </div>
  )
}

function Processes({ id }: { id: string }) {
  const { data, error } = useLoad(() => api.top(id), false)
  if (error) return <div className="alert">{error}</div>
  if (!data) return <p className="muted">Loading…</p>
  return (
    <div className="card"><table>
      <thead><tr>{data.Titles.map((t) => <th key={t}>{t}</th>)}</tr></thead>
      <tbody>{data.Processes.map((p, i) => <tr key={i}>{p.map((v, j) => <td key={j} className="mono small">{v}</td>)}</tr>)}</tbody>
    </table></div>
  )
}

export default function ContainerDetail({ id, notify, back }: { id: string; notify: Notify; back: () => void }) {
  const { data: c, error } = useLoad(() => api.inspect(id))
  const sys = useLoad(api.system, false)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Logs')

  if (error) return <><button className="link" onClick={back}>← Containers</button><div className="alert">{error}</div></>
  if (!c) return <p className="muted">Loading…</p>

  const state: string = c.State.Status
  const running = state === 'running'
  const name = String(c.Name).replace(/^\//, '')
  const ports = Object.entries((c.NetworkSettings?.Ports ?? {}) as Record<string, { HostPort: string }[] | null>)
    .flatMap(([k, v]) => (v ?? []).map((b) => `${b.HostPort}→${k}`))
  const act = (a: string, label: string) => attempt(notify, () => api.action(id, a), `${label} ${name}`)

  return (
    <>
      <button className="link" onClick={back}>← Containers</button>
      <header className="page-head">
        <div>
          <h1><span className={`dot ${state}`} /> {name}</h1>
          <p className="muted mono small">{c.Config.Image} · {shortId(c.Id)} · {[...new Set(ports)].join(', ') || 'no published ports'}</p>
        </div>
        <div className="toolbar">
          {running
            ? <button onClick={() => act('stop', 'Stopped')}>■ Stop</button>
            : <button className="primary" onClick={() => act('start', 'Started')}>▶ Start</button>}
          <button disabled={!running} onClick={() => act('restart', 'Restarted')}>↻ Restart</button>
          {state === 'paused'
            ? <button onClick={() => act('unpause', 'Unpaused')}>Unpause</button>
            : <button disabled={!running} onClick={() => act('pause', 'Paused')}>Pause</button>}
          <button className="danger" onClick={async () => {
            if (!confirm(`Delete container ${name}?`)) return
            await attempt(notify, () => api.removeContainer(id), `Deleted ${name}`)
            back()
          }}>Delete</button>
        </div>
      </header>
      <div className="tabs">
        {TABS.map((t) => <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === 'Logs' && <Logs id={id} />}
      {tab === 'Inspect' && <pre className="inspect">{JSON.stringify(c, null, 2)}</pre>}
      {tab === 'Stats' && (running ? <StatsView id={id} cpus={sys.data?.cpus ?? 1} /> : <p className="muted">Start the container to see live stats.</p>)}
      {tab === 'Processes' && (running ? <Processes id={id} /> : <p className="muted">Not running.</p>)}
    </>
  )
}
