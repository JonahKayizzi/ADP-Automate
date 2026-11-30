import { useSearchParams } from 'react-router-dom'

/** Read/write a filter from ?filter=… so Overview tiles can deep-link. */
export function useQueryFilter(defaultValue: string, allowed: readonly string[]) {
  const [params, setParams] = useSearchParams()
  const fromUrl = params.get('filter')
  const filter = fromUrl && allowed.includes(fromUrl) ? fromUrl : defaultValue

  function setFilter(value: string) {
    const next = new URLSearchParams(params)
    if (value === defaultValue) next.delete('filter')
    else next.set('filter', value)
    setParams(next, { replace: true })
  }

  return [filter, setFilter] as const
}

/** Initialise a boolean-ish query flag such as ?pf=incomplete. */
export function useQueryFlag(name: string, expected = 'incomplete') {
  const [params, setParams] = useSearchParams()
  const active = params.get(name) === expected

  function setActive(on: boolean) {
    const next = new URLSearchParams(params)
    if (on) next.set(name, expected)
    else next.delete(name)
    setParams(next, { replace: true })
  }

  return [active, setActive] as const
}
