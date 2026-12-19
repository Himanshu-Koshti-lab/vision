import { useCallback, useEffect, useRef, useState } from 'react'

export function bytes(n: number) {
  if (!n) return '0 B'
  const u = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), u.length - 1)
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`
}

export function ago(seconds: number) {
  const s = Date.now() / 1000 - seconds
  if (s < 60) return 'just now'
  for (const [d, n] of [[31536000, 'y'], [2592000, 'mo'], [86400, 'd'], [3600, 'h'], [60, 'm']] as const) {
    if (s >= d) return `${Math.floor(s / d)}${n} ago`
  }
  return ''
}

export const shortId = (id: string) => id.replace(/^sha256:/, '').slice(0, 12)
export const containerName = (names: string[]) => (names[0] ?? '').replace(/^\//, '')

/** One shared EventSource to /api/events; listeners get debounced "something changed" calls. */
const listeners = new Set<() => void>()
let source: EventSource | null = null
let timer: ReturnType<typeof setTimeout> | undefined
function ensureSource() {
  if (source) return
  source = new EventSource('/api/events')
  source.addEventListener('change', () => {
    clearTimeout(timer)
    timer = setTimeout(() => listeners.forEach((l) => l()), 250)
  })
  source.onerror = () => { source?.close(); source = null; setTimeout(() => listeners.size && ensureSource(), 3000) }
}
export function onDockerChange(fn: () => void) {
  listeners.add(fn)
  ensureSource()
  return () => { listeners.delete(fn) }
}

/** Loads data, reloads on Docker events. */
export function useLoad<T>(loader: () => Promise<T>, live = true) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ref = useRef(loader)
  ref.current = loader
  const reload = useCallback(() => {
    ref.current().then((d) => { setData(d); setError(null) }, (e: Error) => setError(e.message))
  }, [])
  useEffect(() => {
    reload()
    return live ? onDockerChange(reload) : undefined
  }, [reload, live])
  return { data, error, reload }
}

/** Runs an async action, reporting failures through the toast. */
export type Notify = (msg: string, kind?: 'ok' | 'err') => void
export async function attempt(notify: Notify, fn: () => Promise<unknown>, ok?: string) {
  try {
    await fn()
    if (ok) notify(ok)
  } catch (e) {
    notify((e as Error).message, 'err')
  }
}
