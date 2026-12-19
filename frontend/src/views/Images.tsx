import { useMemo, useState } from 'react'
import { api, type Image } from '../api.ts'
import { ago, attempt, bytes, shortId, useLoad, type Notify } from '../util.ts'

type PortRow = { host: string; container: string }

function RunDialog({ image, close, notify }: { image: string; close: () => void; notify: Notify }) {
  const [name, setName] = useState('')
  const [ports, setPorts] = useState<PortRow[]>([{ host: '', container: '' }])
  const [env, setEnv] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    await attempt(notify, async () => {
      await api.run({
        image, name: name.trim() || undefined,
        ports: ports.filter((p) => p.container.trim()),
        env: env.split('\n').map((l) => l.trim()).filter(Boolean),
      })
      close()
    }, `Started ${name || image}`)
    setBusy(false)
  }
  return (
    <div className="overlay" onClick={close}>
      <form className="dialog" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2>Run {image}</h2>
        <label>Container name <input value={name} onChange={(e) => setName(e.target.value)} placeholder="optional, random if empty" /></label>
        <div className="label">Ports <span className="muted small">(published on 127.0.0.1)</span></div>
        {ports.map((p, i) => (
          <div className="port-row" key={i}>
            <input placeholder="host" value={p.host} inputMode="numeric" onChange={(e) => setPorts(ports.map((q, j) => (j === i ? { ...q, host: e.target.value } : q)))} />
            <span>→</span>
            <input placeholder="container" value={p.container} inputMode="numeric" onChange={(e) => setPorts(ports.map((q, j) => (j === i ? { ...q, container: e.target.value } : q)))} />
            {ports.length > 1 && <button type="button" className="icon" onClick={() => setPorts(ports.filter((_, j) => j !== i))}>✕</button>}
          </div>
        ))}
        <button type="button" className="link" onClick={() => setPorts([...ports, { host: '', container: '' }])}>+ Add port</button>
        <label>Environment <textarea rows={3} value={env} onChange={(e) => setEnv(e.target.value)} placeholder={'KEY=value\nOTHER=value'} /></label>
        <div className="dialog-actions">
          <button type="button" onClick={close}>Cancel</button>
          <button className="primary" disabled={busy}>{busy ? 'Starting…' : 'Run'}</button>
        </div>
      </form>
    </div>
  )
}

function PullBar({ notify }: { notify: Notify }) {
  const [ref, setRef] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const pull = async (e: React.FormEvent) => {
    e.preventDefault()
    const image = ref.trim()
    if (!image) return
    setStatus('Starting…')
    await attempt(notify, () => api.pull(image, (l) => setStatus([l.id, l.status, l.progress].filter(Boolean).join(' '))), `Pulled ${image}`)
    setStatus(null)
    setRef('')
  }
  return (
    <form className="toolbar" onSubmit={pull}>
      <input placeholder="Pull image, e.g. nginx:alpine" value={ref} onChange={(e) => setRef(e.target.value)} disabled={!!status} />
      <button className="primary" disabled={!!status || !ref.trim()}>Pull</button>
      {status && <span className="muted small mono pull-status">{status}</span>}
    </form>
  )
}

export default function Images({ notify }: { notify: Notify }) {
  const images = useLoad(api.images)
  const containers = useLoad(api.containers)
  const [query, setQuery] = useState('')
  const [run, setRun] = useState<string | null>(null)

  const inUse = useMemo(() => new Set((containers.data ?? []).map((c) => c.ImageID)), [containers.data])
  const rows = useMemo(() => {
    const q = query.toLowerCase()
    return (images.data ?? [])
      .flatMap((img) => (img.RepoTags?.length ? img.RepoTags : ['<none>:<none>']).map((tag) => ({ img, tag })))
      .filter(({ tag, img }) => !q || tag.toLowerCase().includes(q) || img.Id.includes(q))
      .sort((a, b) => b.img.Created - a.img.Created)
  }, [images.data, query])
  const total = (images.data ?? []).reduce((n, i) => n + i.Size, 0)

  const remove = async (img: Image, tag: string) => {
    const target = tag.startsWith('<none>') ? img.Id : tag
    if (!confirm(`Delete image ${target}?`)) return
    await attempt(notify, () => api.removeImage(target), `Deleted ${target}`)
  }
  const prune = async () => {
    if (!confirm('Delete all dangling (<none>) images?')) return
    await attempt(notify, async () => {
      const r = await api.pruneImages()
      notify(`Removed ${r.ImagesDeleted?.length ?? 0} layers, reclaimed ${bytes(r.SpaceReclaimed)}`)
    })
  }

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Images</h1>
          <p className="muted">{images.data ? `${images.data.length} images · ${bytes(total)}` : 'Loading…'}</p>
        </div>
        <PullBar notify={notify} />
      </header>
      {images.error && <div className="alert">{images.error}</div>}
      <div className="toolbar spaced">
        <input placeholder="Search images" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button onClick={prune}>Prune dangling</button>
      </div>
      <div className="card">
        <table>
          <thead><tr><th>Name</th><th>Tag</th><th>Image ID</th><th>Created</th><th>Size</th><th>Actions</th></tr></thead>
          <tbody>
            {rows.map(({ img, tag }) => {
              const i = tag.lastIndexOf(':')
              const used = inUse.has(img.Id)
              return (
                <tr key={img.Id + tag}>
                  <td><span className={`dot ${used ? 'running' : 'idle'}`} title={used ? 'In use' : 'Unused'} /><span className="name">{tag.slice(0, i)}</span>{used && <span className="badge running">in use</span>}</td>
                  <td className="mono small">{tag.slice(i + 1)}</td>
                  <td className="mono small muted">{shortId(img.Id)}</td>
                  <td className="muted small">{ago(img.Created)}</td>
                  <td className="small">{bytes(img.Size)}</td>
                  <td>
                    <span className="actions">
                      <button className="icon" title="Run" disabled={tag.startsWith('<none>')} onClick={() => setRun(tag)}>▶</button>
                      <button className="icon danger" title="Delete" onClick={() => remove(img, tag)}>🗑</button>
                    </span>
                  </td>
                </tr>
              )
            })}
            {images.data && !rows.length && <tr><td colSpan={6} className="empty">No images.</td></tr>}
          </tbody>
        </table>
      </div>
      {run && <RunDialog image={run} close={() => setRun(null)} notify={notify} />}
    </>
  )
}
