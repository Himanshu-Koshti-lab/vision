import { useMemo } from 'react'
import { api } from '../api.ts'
import { attempt, containerName, shortId, useLoad, type Notify } from '../util.ts'

const BUILTIN = new Set(['bridge', 'host', 'none'])

export default function Networks({ notify }: { notify: Notify }) {
  const networks = useLoad(api.networks)
  const containers = useLoad(api.containers)

  const members = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const c of containers.data ?? []) {
      for (const n of Object.keys(c.NetworkSettings?.Networks ?? {})) m.set(n, [...(m.get(n) ?? []), containerName(c.Names)])
    }
    return m
  }, [containers.data])

  const remove = async (id: string, name: string) => {
    if (!confirm(`Delete network ${name}?`)) return
    await attempt(notify, () => api.removeNetwork(id), `Deleted ${name}`)
  }

  const rows = [...(networks.data ?? [])].sort((a, b) => a.Name.localeCompare(b.Name))
  return (
    <>
      <header className="page-head"><div><h1>Networks</h1><p className="muted">{networks.data ? `${networks.data.length} networks` : 'Loading…'}</p></div></header>
      {networks.error && <div className="alert">{networks.error}</div>}
      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Driver</th><th>Subnet</th><th>Containers</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map((n) => {
              const cs = members.get(n.Name) ?? []
              return (
                <tr key={n.Id}>
                  <td><span className="name">{n.Name}</span>{BUILTIN.has(n.Name) && <span className="badge">built-in</span>}<div className="muted small mono">{shortId(n.Id)}</div></td>
                  <td className="muted small">{n.Driver} · {n.Scope}{n.Internal ? ' · internal' : ''}</td>
                  <td className="mono small">{n.IPAM.Config?.map((c) => c.Subnet).filter(Boolean).join(', ') || '—'}</td>
                  <td className="small">{cs.length ? cs.join(', ') : <span className="muted">—</span>}</td>
                  <td><span className="actions"><button className="icon danger" title="Delete" disabled={BUILTIN.has(n.Name) || cs.length > 0} onClick={() => remove(n.Id, n.Name)}>🗑</button></span></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
