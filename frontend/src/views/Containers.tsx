import { useMemo, useState } from 'react'
import { api, type Container } from '../api.ts'
import { ago, attempt, containerName, shortId, useLoad, type Notify } from '../util.ts'
import ContainerDetail from './ContainerDetail.tsx'

const COMPOSE = 'com.docker.compose.project'

function PortLinks({ c }: { c: Container }) {
  const seen = new Set<string>()
  const ports = c.Ports.filter((p) => p.PublicPort).filter((p) => {
    const k = `${p.PublicPort}:${p.PrivatePort}/${p.Type}`
    return seen.has(k) ? false : (seen.add(k), true)
  })
  if (!ports.length) return <span className="muted">—</span>
  return (
    <span className="ports">
      {ports.slice(0, 3).map((p) => (
        <a key={`${p.PublicPort}${p.Type}`} href={`http://localhost:${p.PublicPort}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
          {p.PublicPort}:{p.PrivatePort}
        </a>
      ))}
      {ports.length > 3 && <span className="muted">+{ports.length - 3}</span>}
    </span>
  )
}

function Actions({ c, notify }: { c: Container; notify: Notify }) {
  const [busy, setBusy] = useState(false)
  const run = (action: string, label: string) => async (e: React.MouseEvent) => {
    e.stopPropagation()
    setBusy(true)
    await attempt(notify, () => api.action(c.Id, action), `${label} ${containerName(c.Names)}`)
    setBusy(false)
  }
  const remove = async (e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm(`Delete container ${containerName(c.Names)}?`)) return
    setBusy(true)
    await attempt(notify, () => api.removeContainer(c.Id), `Deleted ${containerName(c.Names)}`)
    setBusy(false)
  }
  const running = c.State === 'running'
  return (
    <span className="actions">
      {running
        ? <button className="icon" title="Stop" disabled={busy} onClick={run('stop', 'Stopped')}>■</button>
        : <button className="icon" title="Start" disabled={busy} onClick={run('start', 'Started')}>▶</button>}
      {c.State === 'paused'
        ? <button className="icon" title="Unpause" disabled={busy} onClick={run('unpause', 'Unpaused')}>⏵</button>
        : <button className="icon" title="Restart" disabled={busy || !running} onClick={run('restart', 'Restarted')}>↻</button>}
      <button className="icon danger" title="Delete" disabled={busy} onClick={remove}>🗑</button>
    </span>
  )
}

function Row({ c, notify, open, nested }: { c: Container; notify: Notify; open: (id: string) => void; nested?: boolean }) {
  return (
    <tr className="clickable" onClick={() => open(c.Id)}>
      <td className={nested ? 'nested' : ''}>
        <span className={`dot ${c.State}`} title={c.State} />
        <span className="name">{c.Labels['com.docker.compose.service'] && nested ? c.Labels['com.docker.compose.service'] : containerName(c.Names)}</span>
        <div className="muted small mono">{shortId(c.Id)}</div>
      </td>
      <td className="mono small">{c.Image.length > 40 ? shortId(c.Image) : c.Image}</td>
      <td><span className={`badge ${c.State}`}>{c.State}</span><div className="muted small">{c.Status}</div></td>
      <td><PortLinks c={c} /></td>
      <td className="muted small">{ago(c.Created)}</td>
      <td><Actions c={c} notify={notify} /></td>
    </tr>
  )
}

export default function Containers({ notify }: { notify: Notify }) {
  const { data, error } = useLoad(api.containers)
  const [query, setQuery] = useState('')
  const [onlyRunning, setOnlyRunning] = useState(false)
  // Compose projects start collapsed; a search shows them expanded so matches are visible.
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const [openId, setOpenId] = useState<string | null>(() => location.hash.split('/')[2] || null)

  const open = (id: string | null) => {
    setOpenId(id)
    history.replaceState(null, '', id ? `#/containers/${id}` : '#/containers')
  }

  const groups = useMemo(() => {
    const q = query.toLowerCase()
    const list = (data ?? [])
      .filter((c) => !onlyRunning || c.State === 'running')
      .filter((c) => !q || containerName(c.Names).toLowerCase().includes(q) || c.Image.toLowerCase().includes(q) || (c.Labels[COMPOSE] ?? '').includes(q))
      .sort((a, b) => containerName(a.Names).localeCompare(containerName(b.Names)))
    const projects = new Map<string, Container[]>()
    const single: Container[] = []
    for (const c of list) {
      const p = c.Labels[COMPOSE]
      if (p) projects.set(p, [...(projects.get(p) ?? []), c])
      else single.push(c)
    }
    return { projects: [...projects.entries()].sort(([a], [b]) => a.localeCompare(b)), single }
  }, [data, query, onlyRunning])

  const projectAction = async (cs: Container[], action: 'start' | 'stop') => {
    const targets = cs.filter((c) => (action === 'stop') === (c.State === 'running'))
    await attempt(notify, () => Promise.all(targets.map((c) => api.action(c.Id, action))), `${action === 'stop' ? 'Stopped' : 'Started'} ${targets.length} containers`)
  }

  if (openId) return <ContainerDetail id={openId} notify={notify} back={() => open(null)} />

  const running = data?.filter((c) => c.State === 'running').length ?? 0
  return (
    <>
      <header className="page-head">
        <div>
          <h1>Containers</h1>
          <p className="muted">{data ? `${running} running of ${data.length}` : 'Loading…'}</p>
        </div>
        <div className="toolbar">
          <input placeholder="Search name, image or project" value={query} onChange={(e) => setQuery(e.target.value)} />
          <label className="check"><input type="checkbox" checked={onlyRunning} onChange={(e) => setOnlyRunning(e.target.checked)} /> Only running</label>
        </div>
      </header>
      {error && <div className="alert">{error}</div>}
      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Image</th><th>Status</th><th>Ports</th><th>Created</th><th>Actions</th></tr></thead>
          <tbody>
            {groups.projects.map(([project, cs]) => {
              const up = cs.filter((c) => c.State === 'running').length
              const isCollapsed = !query && !expanded[project]
              return [
                <tr key={project} className="group" onClick={() => setExpanded((s) => ({ ...s, [project]: !s[project] }))}>
                  <td colSpan={2}>
                    <span className="caret">{isCollapsed ? '▸' : '▾'}</span>
                    <span className={`dot ${up === cs.length ? 'running' : up ? 'partial' : 'exited'}`} />
                    <span className="name">{project}</span> <span className="muted small">compose · {cs.length} services</span>
                  </td>
                  <td colSpan={3} className="muted small">{up}/{cs.length} running</td>
                  <td>
                    <span className="actions" onClick={(e) => e.stopPropagation()}>
                      {up ? <button className="icon" title="Stop all" onClick={() => projectAction(cs, 'stop')}>■</button>
                        : <button className="icon" title="Start all" onClick={() => projectAction(cs, 'start')}>▶</button>}
                    </span>
                  </td>
                </tr>,
                ...(isCollapsed ? [] : cs.map((c) => <Row key={c.Id} c={c} notify={notify} open={open} nested />)),
              ]
            })}
            {groups.single.map((c) => <Row key={c.Id} c={c} notify={notify} open={open} />)}
            {data && !groups.projects.length && !groups.single.length && (
              <tr><td colSpan={6} className="empty">No containers match.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
