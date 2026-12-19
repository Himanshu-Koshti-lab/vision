import { useMemo, useState } from 'react'
import { api } from '../api.ts'
import { attempt, bytes, containerName, useLoad, type Notify } from '../util.ts'

export default function Volumes({ notify }: { notify: Notify }) {
  const volumes = useLoad(api.volumes)
  const containers = useLoad(api.containers)
  const [query, setQuery] = useState('')

  const usedBy = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const c of containers.data ?? []) {
      for (const mt of c.Mounts) if (mt.Type === 'volume' && mt.Name) m.set(mt.Name, [...(m.get(mt.Name) ?? []), containerName(c.Names)])
    }
    return m
  }, [containers.data])

  const rows = (volumes.data ?? [])
    .filter((v) => !query || v.Name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (b.CreatedAt ?? '').localeCompare(a.CreatedAt ?? ''))

  const remove = async (name: string) => {
    if (!confirm(`Delete volume ${name}? Its data is lost.`)) return
    await attempt(notify, () => api.removeVolume(name), `Deleted ${name}`)
  }
  const prune = async () => {
    if (!confirm('Delete all unused anonymous volumes?')) return
    await attempt(notify, async () => {
      const r = await api.pruneVolumes()
      notify(`Removed ${r.VolumesDeleted?.length ?? 0} volumes, reclaimed ${bytes(r.SpaceReclaimed)}`)
    })
  }

  return (
    <>
      <header className="page-head">
        <div><h1>Volumes</h1><p className="muted">{volumes.data ? `${volumes.data.length} volumes` : 'Loading…'}</p></div>
        <div className="toolbar">
          <input placeholder="Search volumes" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button onClick={prune}>Prune unused</button>
        </div>
      </header>
      {volumes.error && <div className="alert">{volumes.error}</div>}
      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Used by</th><th>Driver</th><th>Created</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map((v) => {
              const users = usedBy.get(v.Name) ?? []
              return (
                <tr key={v.Name}>
                  <td><span className={`dot ${users.length ? 'running' : 'idle'}`} /><span className="name mono small">{v.Name.length > 40 ? v.Name.slice(0, 12) + '…' : v.Name}</span>
                    {v.Labels?.['com.docker.compose.project'] && <span className="muted small"> · {v.Labels['com.docker.compose.project']}</span>}</td>
                  <td className="small">{users.join(', ') || <span className="muted">—</span>}</td>
                  <td className="muted small">{v.Driver}</td>
                  <td className="muted small">{v.CreatedAt ? new Date(v.CreatedAt).toLocaleDateString() : ''}</td>
                  <td><span className="actions"><button className="icon danger" title="Delete" disabled={users.length > 0} onClick={() => remove(v.Name)}>🗑</button></span></td>
                </tr>
              )
            })}
            {volumes.data && !rows.length && <tr><td colSpan={5} className="empty">No volumes.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  )
}
