import { useAuth } from '@/features/auth/AuthContext'

/** Shown on list pages when the signed-in account can only read. */
export function ViewerBanner() {
  const { user } = useAuth()
  if (user?.role !== 'VIEWER') return null
  return (
    <div
      role="status"
      className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-ink"
    >
      You are signed in as a Viewer. You can open records and forms, but you cannot add, edit, delete, or
      sign anything.
    </div>
  )
}
