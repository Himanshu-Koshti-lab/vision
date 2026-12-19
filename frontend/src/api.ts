export type Port = { IP?: string; PrivatePort: number; PublicPort?: number; Type: string }
export type Container = {
  Id: string; Names: string[]; Image: string; ImageID: string; State: string; Status: string; Created: number
  Ports: Port[]; Labels: Record<string, string>
  Mounts: { Type: string; Name?: string; Source: string; Destination: string }[]
  NetworkSettings: { Networks: Record<string, { IPAddress: string }> }
}
export type Image = { Id: string; RepoTags: string[] | null; RepoDigests: string[] | null; Size: number; Created: number; Containers: number }
export type Volume = { Name: string; Driver: string; Mountpoint: string; CreatedAt?: string; Labels: Record<string, string> | null }
export type Network = { Id: string; Name: string; Driver: string; Scope: string; Internal: boolean; IPAM: { Config: { Subnet?: string; Gateway?: string }[] | null }; Created: string }
export type SystemInfo = {
  name: string; os: string; kernel: string; arch: string; cpus: number; memTotal: number; version: string; apiVersion: string
  containers: number; running: number; paused: number; stopped: number; images: number; storageDriver: string; rootDir: string
}
export type Stats = { cpuPercent: number; memUsed: number; memLimit: number; netRx: number; netTx: number; blockRead: number; blockWrite: number; pids: number }

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'X-Vision': '1', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }))
    throw new Error(err.message ?? `HTTP ${res.status}`)
  }
  return res.status === 204 ? (undefined as T) : res.json()
}

export const api = {
  system: () => request<SystemInfo>('GET', '/system'),
  containers: () => request<Container[]>('GET', '/containers'),
  inspect: (id: string) => request<Record<string, any>>('GET', `/containers/${id}`),
  stats: (id: string) => request<Stats>('GET', `/containers/${id}/stats`),
  top: (id: string) => request<{ Titles: string[]; Processes: string[][] }>('GET', `/containers/${id}/top`),
  action: (id: string, action: string) => request<void>('POST', `/containers/${id}/${action}`),
  removeContainer: (id: string) => request<void>('DELETE', `/containers/${id}?force=1`),
  run: (spec: { image: string; name?: string; ports?: { host?: string; container: string; proto?: string }[]; env?: string[]; cmd?: string }) =>
    request<{ id: string }>('POST', '/containers', spec),
  images: () => request<Image[]>('GET', '/images'),
  removeImage: (id: string, force = false) => request<unknown>('DELETE', `/images/${encodeURIComponent(id)}${force ? '?force=1' : ''}`),
  pruneImages: () => request<{ ImagesDeleted: unknown[] | null; SpaceReclaimed: number }>('POST', '/images/prune'),
  volumes: () => request<Volume[]>('GET', '/volumes'),
  removeVolume: (name: string) => request<void>('DELETE', `/volumes/${encodeURIComponent(name)}`),
  pruneVolumes: () => request<{ VolumesDeleted: string[] | null; SpaceReclaimed: number }>('POST', '/volumes/prune'),
  networks: () => request<Network[]>('GET', '/networks'),
  removeNetwork: (id: string) => request<void>('DELETE', `/networks/${id}`),

  /** Streams pull progress; resolves when done, rejects on error. */
  async pull(image: string, onLine: (line: { status?: string; id?: string; progress?: string; error?: string }) => void) {
    const res = await fetch('/api/images/pull', {
      method: 'POST', headers: { 'X-Vision': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ image }),
    })
    if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).message ?? `HTTP ${res.status}`)
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let rest = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      const lines = (rest + value).split('\n')
      rest = lines.pop() ?? ''
      for (const l of lines) {
        if (!l) continue
        const o = JSON.parse(l)
        if (o.error) throw new Error(o.error)
        onLine(o)
      }
    }
  },
}
