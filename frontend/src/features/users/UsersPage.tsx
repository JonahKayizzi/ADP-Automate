import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext'
import { api, ApiError } from '@/services/api'
import type { AccountRole } from '@/types/auth'

type UserRow = {
  id: string
  username: string
  displayName: string
  designation?: string | null
  email?: string | null
  role: AccountRole
  active: boolean
  mustChange: boolean
  lockedUntil?: string | null
  lastLoginAt?: string | null
  you: boolean
}

const roleHelp: Record<AccountRole, string> = {
  ADMINISTRATOR: 'Manages user accounts, and adds, edits and signs every record.',
  EDITOR: 'Adds and edits records and signs processing file forms.',
  VIEWER: 'Reads records and forms. Cannot change or sign anything.',
}

const roleLabel: Record<AccountRole, string> = {
  ADMINISTRATOR: 'Administrator',
  EDITOR: 'Editor',
  VIEWER: 'Viewer',
}

type UserForm = {
  fullName: string
  designation: string
  email: string
  username: string
  role: AccountRole
  temporaryPassword: string
  confirmPassword: string
  askForNewPassword: boolean
}

const emptyForm: UserForm = {
  fullName: '',
  designation: '',
  email: '',
  username: '',
  role: 'EDITOR',
  temporaryPassword: '',
  confirmPassword: '',
  askForNewPassword: true,
}

function statusChip(row: UserRow) {
  if (!row.active) return { label: 'Deactivated', className: 'bg-slate-100 text-slate-700' }
  if (row.lockedUntil && new Date(row.lockedUntil) > new Date()) {
    return { label: 'Locked out', className: 'bg-red-50 text-danger' }
  }
  if (row.mustChange) return { label: 'Temporary password', className: 'bg-amber-50 text-warn' }
  return { label: 'Active', className: 'bg-emerald-50 text-ok' }
}

function LabeledInput({
  id,
  label,
  value,
  onChange,
  type = 'text',
  required,
  hint,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  required?: boolean
  hint?: string
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <input
        id={id}
        type={type}
        className="mt-1 w-full rounded-md border px-3 py-2 text-sm font-normal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
      />
      {hint ? <p className="mt-1 text-xs font-normal text-muted">{hint}</p> : null}
    </div>
  )
}

export function UsersPage() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const formId = useId()
  const [mode, setMode] = useState<'add' | 'edit' | 'reset' | null>(null)
  const [selected, setSelected] = useState<UserRow | null>(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [confirmDeactivate, setConfirmDeactivate] = useState<string | null>(null)
  const [form, setForm] = useState<UserForm>(emptyForm)

  useEffect(() => {
    if (!mode) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMode(null)
        setSelected(null)
        setError('')
        setForm(emptyForm)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mode])

  const users = useQuery({
    queryKey: ['users'],
    queryFn: () => api<UserRow[]>('/users'),
    enabled: user?.role === 'ADMINISTRATOR',
  })

  const createUser = useMutation({
    mutationFn: () =>
      api('/users', {
        method: 'POST',
        body: JSON.stringify(form),
      }),
    onSuccess: async () => {
      closeModal()
      setToast('User added.')
      await qc.invalidateQueries({ queryKey: ['users'] })
    },
    onError: (err) => setError(err instanceof ApiError ? err.detail : 'Could not add user.'),
  })

  const updateUser = useMutation({
    mutationFn: () =>
      api(`/users/${selected!.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: form.fullName,
          designation: form.designation,
          email: form.email,
          role: form.role,
          active: selected!.active,
        }),
      }),
    onSuccess: async () => {
      closeModal()
      setToast('User updated.')
      await qc.invalidateQueries({ queryKey: ['users'] })
    },
    onError: (err) => setError(err instanceof ApiError ? err.detail : 'Could not update user.'),
  })

  const resetPassword = useMutation({
    mutationFn: () =>
      api(`/users/${selected!.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({
          temporaryPassword: form.temporaryPassword,
          confirmPassword: form.confirmPassword,
        }),
      }),
    onSuccess: async () => {
      closeModal()
      setToast('Temporary password set. User must change it at next sign-in.')
      await qc.invalidateQueries({ queryKey: ['users'] })
    },
    onError: (err) => setError(err instanceof ApiError ? err.detail : 'Could not reset password.'),
  })

  const setActive = useMutation({
    mutationFn: ({ id, active, row }: { id: string; active: boolean; row: UserRow }) =>
      api(`/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: row.displayName,
          designation: row.designation ?? '',
          email: row.email ?? '',
          role: row.role,
          active,
        }),
      }),
    onSuccess: async (_data, vars) => {
      setConfirmDeactivate(null)
      setToast(vars.active ? 'User reactivated.' : 'User deactivated.')
      await qc.invalidateQueries({ queryKey: ['users'] })
    },
    onError: (err) => setError(err instanceof ApiError ? err.detail : 'Could not update status.'),
  })

  if (user?.role !== 'ADMINISTRATOR') {
    return <Navigate to="/overview" replace />
  }

  const rows = users.data ?? []
  const counts = {
    ADMINISTRATOR: rows.filter((r) => r.active && r.role === 'ADMINISTRATOR').length,
    EDITOR: rows.filter((r) => r.active && r.role === 'EDITOR').length,
    VIEWER: rows.filter((r) => r.active && r.role === 'VIEWER').length,
  }

  function closeModal() {
    setMode(null)
    setSelected(null)
    setError('')
    setForm(emptyForm)
  }

  function openAdd() {
    setSelected(null)
    setForm(emptyForm)
    setError('')
    setMode('add')
  }

  function openEdit(row: UserRow) {
    setSelected(row)
    setForm({
      ...emptyForm,
      fullName: row.displayName,
      designation: row.designation ?? '',
      email: row.email ?? '',
      username: row.username,
      role: row.role,
    })
    setError('')
    setMode('edit')
  }

  function openReset(row: UserRow) {
    setSelected(row)
    setForm({ ...emptyForm, username: row.username })
    setError('')
    setMode('reset')
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (mode === 'add') {
      if (!form.fullName.trim()) {
        setError('Full name is required.')
        document.getElementById(`${formId}-fullName`)?.focus()
        return
      }
      if (!form.username.trim()) {
        setError('Username is required.')
        document.getElementById(`${formId}-username`)?.focus()
        return
      }
      if (!form.temporaryPassword) {
        setError('Temporary password is required.')
        document.getElementById(`${formId}-temporaryPassword`)?.focus()
        return
      }
      createUser.mutate()
      return
    }
    if (mode === 'edit') {
      if (!form.fullName.trim()) {
        setError('Full name is required.')
        document.getElementById(`${formId}-fullName`)?.focus()
        return
      }
      updateUser.mutate()
      return
    }
    if (mode === 'reset') {
      if (!form.temporaryPassword) {
        setError('Temporary password is required.')
        document.getElementById(`${formId}-temporaryPassword`)?.focus()
        return
      }
      resetPassword.mutate()
    }
  }

  const busy = createUser.isPending || updateUser.isPending || resetPassword.isPending

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">Users</h1>
          <p className="mt-2 max-w-3xl text-muted">
            Everyone who signs in to AIS Doc Manager needs an account here. Accounts are deactivated rather
            than deleted, so signatures on processing files stay traceable.
          </p>
        </div>
        <button
          type="button"
          className="min-h-11 rounded-md bg-brand px-4 py-2.5 text-sm font-semibold text-white"
          onClick={openAdd}
        >
          Add user
        </button>
      </div>

      {toast ? (
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-ok">
          {toast}
          <button type="button" className="ml-3 text-xs underline" onClick={() => setToast('')}>
            Dismiss
          </button>
        </div>
      ) : null}
      {error && !mode ? <p className="text-sm text-danger">{error}</p> : null}

      <div className="grid gap-3 md:grid-cols-3">
        {(Object.keys(roleHelp) as AccountRole[]).map((role) => (
          <div key={role} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="font-display text-lg font-semibold">{roleLabel[role]}</div>
            <p className="mt-2 text-sm text-muted">{roleHelp[role]}</p>
            <p className="mt-3 text-sm font-semibold">{counts[role]} active</p>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Designation</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Last sign-in</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const status = statusChip(row)
              return (
                <tr key={row.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3">
                    <div className="font-semibold">
                      {row.displayName}
                      {row.you ? (
                        <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-muted">
                          You
                        </span>
                      ) : null}
                    </div>
                    <div className="font-mono text-xs text-muted">{row.username}</div>
                  </td>
                  <td className="px-4 py-3">{row.email || '—'}</td>
                  <td className="px-4 py-3">{row.designation || '—'}</td>
                  <td className="px-4 py-3">{roleLabel[row.role]}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded px-2 py-1 text-xs font-semibold ${status.className}`}>
                      {status.label}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    {row.lastLoginAt
                      ? new Date(row.lastLoginAt).toLocaleString('en-GB', { timeZone: 'Africa/Kampala' })
                      : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="text-xs font-semibold text-brand" onClick={() => openEdit(row)}>
                        Edit
                      </button>
                      <button type="button" className="text-xs font-semibold text-brand" onClick={() => openReset(row)}>
                        Reset password
                      </button>
                      {!row.you && row.active ? (
                        confirmDeactivate === row.id ? (
                          <button
                            type="button"
                            className="text-xs font-semibold text-danger"
                            disabled={setActive.isPending}
                            onClick={() => setActive.mutate({ id: row.id, active: false, row })}
                          >
                            Confirm deactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="text-xs font-semibold text-danger"
                            onClick={() => setConfirmDeactivate(row.id)}
                          >
                            Deactivate
                          </button>
                        )
                      ) : null}
                      {!row.you && !row.active ? (
                        <button
                          type="button"
                          className="text-xs font-semibold text-ok"
                          disabled={setActive.isPending}
                          onClick={() => setActive.mutate({ id: row.id, active: true, row })}
                        >
                          Reactivate
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {mode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeModal()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeModal()
          }}
        >
          <form
            onSubmit={onSubmit}
            className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-lg"
            role="dialog"
            aria-modal="true"
          >
            <div className="flex items-start justify-between">
              <h2 className="font-display text-xl font-semibold">
                {mode === 'add' ? 'Add user' : mode === 'edit' ? 'Edit user' : 'Reset password'}
              </h2>
              <button type="button" className="min-h-11 px-2 text-sm text-muted" onClick={closeModal}>
                Close
              </button>
            </div>

            {mode === 'reset' ? (
              <div className="mt-4 space-y-3">
                <p className="text-sm text-muted">
                  Set a temporary password for <strong>{selected?.displayName}</strong> (
                  {selected?.username}). They must choose a new password at next sign-in.
                </p>
                <LabeledInput
                  id={`${formId}-temporaryPassword`}
                  label="Temporary password"
                  type="password"
                  value={form.temporaryPassword}
                  onChange={(v) => setForm({ ...form, temporaryPassword: v })}
                  required
                />
                <LabeledInput
                  id={`${formId}-confirmPassword`}
                  label="Confirm temporary password"
                  type="password"
                  value={form.confirmPassword}
                  onChange={(v) => setForm({ ...form, confirmPassword: v })}
                  required
                />
              </div>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <LabeledInput
                  id={`${formId}-fullName`}
                  label="Full name"
                  value={form.fullName}
                  onChange={(v) => setForm({ ...form, fullName: v })}
                  required
                />
                <LabeledInput
                  id={`${formId}-designation`}
                  label="Designation (optional)"
                  value={form.designation}
                  onChange={(v) => setForm({ ...form, designation: v })}
                />
                <LabeledInput
                  id={`${formId}-email`}
                  label="Email (optional)"
                  type="email"
                  value={form.email}
                  onChange={(v) => setForm({ ...form, email: v })}
                  hint="Needed so task notifications can be emailed."
                />
                {mode === 'add' ? (
                  <LabeledInput
                    id={`${formId}-username`}
                    label="Username"
                    value={form.username}
                    onChange={(v) => setForm({ ...form, username: v })}
                    required
                  />
                ) : (
                  <div>
                    <p className="text-sm font-semibold">Username</p>
                    <p className="mt-2 font-mono text-sm text-muted">{form.username}</p>
                  </div>
                )}
                <div>
                  <label htmlFor={`${formId}-role`} className="text-sm font-semibold">
                    Role
                  </label>
                  <select
                    id={`${formId}-role`}
                    className="mt-1 w-full rounded-md border px-3 py-2 text-sm font-normal"
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as AccountRole })}
                    disabled={Boolean(selected?.you)}
                  >
                    <option value="EDITOR">Editor</option>
                    <option value="ADMINISTRATOR">Administrator</option>
                    <option value="VIEWER">Viewer</option>
                  </select>
                  <span className="mt-1 block text-xs font-normal text-muted">{roleHelp[form.role]}</span>
                </div>
                {mode === 'add' ? (
                  <>
                    <LabeledInput
                      id={`${formId}-temporaryPassword`}
                      label="Temporary password"
                      type="password"
                      value={form.temporaryPassword}
                      onChange={(v) => setForm({ ...form, temporaryPassword: v })}
                      required
                    />
                    <LabeledInput
                      id={`${formId}-confirmPassword`}
                      label="Confirm temporary password"
                      type="password"
                      value={form.confirmPassword}
                      onChange={(v) => setForm({ ...form, confirmPassword: v })}
                      required
                    />
                  </>
                ) : null}
              </div>
            )}

            {mode === 'add' ? (
              <label htmlFor={`${formId}-ask`} className="mt-4 flex items-center gap-2 text-sm">
                <input
                  id={`${formId}-ask`}
                  type="checkbox"
                  checked={form.askForNewPassword}
                  onChange={(e) => setForm({ ...form, askForNewPassword: e.target.checked })}
                />
                Ask for a new password at first sign-in
              </label>
            ) : null}

            {error ? <p className="mt-3 text-sm text-danger">{error}</p> : null}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="min-h-11 rounded-md border px-3 py-2 text-sm" onClick={closeModal}>
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-md bg-brand px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy
                  ? 'Saving…'
                  : mode === 'add'
                    ? 'Add user'
                    : mode === 'edit'
                      ? 'Save changes'
                      : 'Reset password'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  )
}
