const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export type FieldError = { field: string; message: string }

export class ApiError extends Error {
  status: number
  detail: string
  fieldErrors: FieldError[]

  constructor(status: number, detail: string, fieldErrors: FieldError[] = []) {
    super(detail)
    this.status = status
    this.detail = detail
    this.fieldErrors = fieldErrors
  }
}

function parseFieldErrors(data: unknown): FieldError[] {
  if (!data || typeof data !== 'object') return []
  const errors = (data as { errors?: unknown }).errors
  if (!Array.isArray(errors)) return []
  return errors
    .map((row) => {
      if (!row || typeof row !== 'object') return null
      const field = String((row as { field?: unknown }).field ?? '')
      const message = String((row as { message?: unknown }).message ?? '')
      if (!field || !message) return null
      return { field, message }
    })
    .filter((row): row is FieldError => Boolean(row))
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  })

  if (res.status === 204) {
    return undefined as T
  }

  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }

  if (!res.ok) {
    const fieldErrors = parseFieldErrors(data)
    const detail =
      fieldErrors[0]?.message ||
      (data && typeof data === 'object'
        ? String((data as { detail?: unknown; title?: unknown; message?: unknown }).detail
            || (data as { title?: unknown }).title
            || (data as { message?: unknown }).message
            || '')
        : '') ||
      'Something went wrong. Try again.'
    throw new ApiError(res.status, detail, fieldErrors)
  }

  return data as T
}
