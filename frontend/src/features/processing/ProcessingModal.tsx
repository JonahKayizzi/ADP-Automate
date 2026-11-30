import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext'
import { ApiError } from '@/services/api'
import * as processingApi from '@/services/processingApi'
import type { FormSummary, ProcessingFile } from '@/types/processing'
import { FormEditor, of83cActorMayAct, of83cCanSignSlot } from './FormEditors'
import { Field, TextInput, asString } from './formControls'
import { RevisionHistory } from './RevisionHistory'

type Props = {
  file: ProcessingFile
  initialStep: number
  canEdit: boolean
  onClose: () => void
}

function shortStepLabel(formCode: string, formTitle: string) {
  if (formCode.endsWith('/OF/82')) return 'Raw data QC'
  if (formCode.endsWith('/OF/83a')) return 'AIP metadata'
  if (formCode.endsWith('/OF/83b')) return 'Metadata'
  if (formCode.endsWith('/OF/83c')) return 'Raw data processing'
  if (formCode.endsWith('/OF/83d')) return 'Product QC'
  return formTitle.split('(')[0].trim()
}

function supportsCheckAttempts(formCode: string) {
  return formCode.endsWith('/OF/82') || formCode.endsWith('/OF/83c') || formCode.endsWith('/OF/83d')
}

function isProgressiveForm(formCode: string) {
  return formCode.endsWith('/OF/83c')
}

function exportFilename(formCode: string, ownerType: string, ownerId: string) {
  const short = formCode.split('/').slice(-1)[0] || 'form'
  return `${short}-${ownerType}-${ownerId.slice(0, 8)}.pdf`
}

export function ProcessingModal({ file, initialStep, canEdit, onClose }: Props) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [step, setStep] = useState(initialStep)
  const formSummary = file.forms.find((f) => f.stepNumber === step) as FormSummary
  const [payload, setPayload] = useState<Record<string, unknown>>({})
  const [toast, setToast] = useState('')
  const [error, setError] = useState('')
  const [confirmRevise, setConfirmRevise] = useState(false)
  const [confirmClearSignatures, setConfirmClearSignatures] = useState(false)
  const [confirmCheckAttempt, setConfirmCheckAttempt] = useState(false)
  const [signerName, setSignerName] = useState(user?.displayName ?? '')
  const [designation, setDesignation] = useState(user?.designation ?? '')
  const [exporting, setExporting] = useState(false)

  const detail = useQuery({
    queryKey: ['processing-form', file.id, formSummary.id],
    queryFn: () => processingApi.getForm(file.id, formSummary.id),
  })

  useEffect(() => {
    if (detail.data) {
      setPayload(detail.data.payload)
      setError('')
      setConfirmRevise(false)
      setConfirmClearSignatures(false)
      setConfirmCheckAttempt(false)
    }
  }, [detail.data])

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(''), 3500)
    return () => window.clearTimeout(t)
  }, [toast])

  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: ['processing-file', file.ownerType, file.ownerId] })
    await qc.invalidateQueries({ queryKey: ['processing-form', file.id, formSummary.id] })
    await qc.invalidateQueries({ queryKey: ['dashboard'] })
  }

  const save = useMutation({
    mutationFn: () => processingApi.saveForm(file.id, formSummary.id, payload),
    onSuccess: async (data) => {
      setPayload(data.payload)
      await invalidate()
      setError('')
      setToast('Form saved.')
    },
    onError: (err) => setError(err instanceof ApiError ? err.detail : 'Could not save the form.'),
  })

  const sign = useMutation({
    mutationFn: (slotKey: string) =>
      processingApi.signForm(file.id, formSummary.id, slotKey, { signerName, designation }),
    onSuccess: async () => {
      await invalidate()
      setError('')
      setToast('Signature recorded. A different user can confirm when ready.')
    },
    onError: (err) => setError(err instanceof ApiError ? err.detail : 'Could not sign.'),
  })

  const revise = useMutation({
    mutationFn: () => processingApi.reviseForm(file.id, formSummary.id),
    onSuccess: async () => {
      setConfirmRevise(false)
      await invalidate()
      await qc.invalidateQueries({ queryKey: ['processing-revisions', file.id, formSummary.id] })
      setError('')
    },
    onError: (err) => setError(err instanceof ApiError ? err.detail : 'Could not revise.'),
  })

  const clearSignatures = useMutation({
    mutationFn: () => processingApi.clearFormSignatures(file.id, formSummary.id),
    onSuccess: async () => {
      setConfirmClearSignatures(false)
      await invalidate()
      setError('')
      setToast('Signatures cleared. You can edit and save the form again.')
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.detail : 'Could not clear signatures.'),
  })

  const checkAttempt = useMutation({
    mutationFn: () => processingApi.newCheckAttempt(file.id, formSummary.id),
    onSuccess: async (data) => {
      setConfirmCheckAttempt(false)
      setPayload(data.payload)
      await invalidate()
      await qc.invalidateQueries({ queryKey: ['processing-revisions', file.id, formSummary.id] })
      setError('')
      setToast('Previous check archived. You can start another check.')
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.detail : 'Could not start a new check attempt.'),
  })

  const revisions = useQuery({
    queryKey: ['processing-revisions', file.id, formSummary.id],
    queryFn: () => processingApi.listFormRevisions(file.id, formSummary.id),
  })

  const locked = detail.data?.locked ?? false
  const signatures = detail.data?.signatures ?? []
  const progressive = isProgressiveForm(formSummary.formCode)
  const partiallySigned = !locked && signatures.some((s) => s.signed)
  const of83cMayAct =
    !progressive || of83cActorMayAct(signatures, user?.username)
  // Progressive OF/83c stays editable after earlier sign-offs so the next checker can act —
  // but only if this account is allowed at the current 4/6-eye level.
  const fieldsLocked = locked || !canEdit || (partiallySigned && !progressive)
  const canSave =
    canEdit && !locked && (!partiallySigned || progressive) && of83cMayAct
  const showCheckAttempt = canEdit && supportsCheckAttempts(formSummary.formCode) && !locked
  const of83aExport =
    formSummary.formCode.endsWith('/OF/83a') &&
    (formSummary.status === 'Signed off' ||
      asString(payload.entryMode) === 'fill' ||
      (!payload.providedByUpload && asString(payload.entryMode) !== 'upload'))
  const canExportPdf =
    of83aExport ||
    (formSummary.status === 'Signed off' &&
      (formSummary.formCode.endsWith('/OF/82') ||
        formSummary.formCode.endsWith('/OF/83c') ||
        formSummary.formCode.endsWith('/OF/83d')))

  async function onExport() {
    setExporting(true)
    setError('')
    try {
      // Backend returns either the attached meta data file or a generated PDF (fill mode only).
      await processingApi.exportFormPdf(
        file.id,
        formSummary.id,
        exportFilename(formSummary.formCode, file.ownerType, file.ownerId)
      )
      setToast(
        formSummary.formCode.endsWith('/OF/83a') &&
          (Boolean(payload.providedByUpload) || asString(payload.entryMode) === 'upload')
          ? 'Attached meta data form downloaded.'
          : 'PDF downloaded.'
      )
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : 'Could not export the PDF.')
    } finally {
      setExporting(false)
    }
  }

  const dirty =
    Boolean(detail.data) &&
    JSON.stringify(payload) !== JSON.stringify(detail.data?.payload ?? {})

  function requestClose() {
    if (dirty) {
      const leave = window.confirm('You have unsaved changes. Close without saving?')
      if (!leave) return
    }
    onClose()
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (dirty) {
          const leave = window.confirm('You have unsaved changes. Close without saving?')
          if (!leave) return
        }
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dirty, onClose])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose()
      }}
      role="presentation"
    >
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border bg-white shadow-xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="processing-modal-title"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-5">
          <div className="min-w-0 pr-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
              Processing file · Step {step} of {file.forms.length}
            </p>
            <h2
              id="processing-modal-title"
              className="mt-1.5 font-display text-xl font-semibold leading-snug text-ink"
            >
              {formSummary.formTitle}
              <span className="ml-2 font-sans text-sm font-normal text-muted">· {file.recordKind}</span>
            </h2>
            <p className="mt-1.5 font-mono text-xs text-muted">{formSummary.formCode}</p>
          </div>
          <button
            type="button"
            className="min-h-11 shrink-0 px-2 pt-0.5 text-sm text-muted hover:text-ink"
            onClick={requestClose}
          >
            Close
          </button>
        </div>

        <nav className="border-b border-slate-200 px-5" aria-label="Processing form steps">
          <ol className="-mb-px flex gap-1 overflow-x-auto pb-0">
            {file.forms.map((f) => {
              const active = f.stepNumber === step
              const signed = f.status === 'Signed off'
              const inProgress = f.status === 'In progress'
              return (
                <li key={f.id} className="min-w-[10.5rem] flex-1">
                  <button
                    type="button"
                    aria-current={active ? 'step' : undefined}
                    className={`flex h-full w-full items-start gap-2.5 border-b-2 px-2 py-3.5 text-left transition-colors ${
                      active
                        ? 'border-brand bg-sky-50/60'
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                    onClick={() => setStep(f.stepNumber)}
                  >
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        signed
                          ? 'bg-emerald-600 text-white'
                          : active
                            ? 'bg-brand text-white'
                            : inProgress
                              ? 'bg-amber-500 text-white'
                              : 'bg-slate-200 text-slate-700'
                      }`}
                    >
                      {signed ? '✓' : f.stepNumber}
                    </span>
                    <span className="min-w-0 pt-0.5">
                      <span
                        className={`block whitespace-normal text-sm font-semibold leading-5 ${
                          active ? 'text-brand' : 'text-ink'
                        }`}
                      >
                        {shortStepLabel(f.formCode, f.formTitle)}
                      </span>
                      <span
                        className={`mt-1 block text-[11px] font-medium leading-4 ${
                          signed ? 'text-ok' : inProgress ? 'text-warn' : 'text-muted'
                        }`}
                      >
                        {f.status}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </nav>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {toast ? (
            <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              {toast}
            </div>
          ) : null}
          {locked ? (
            <div className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-ok">
              Signed off — this form is locked.
            </div>
          ) : null}
          {partiallySigned && !progressive ? (
            <div className="mb-3 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-ink">
              A signature is recorded. Form answers are locked so the next person can confirm. To change
              answers, clear signatures first.
            </div>
          ) : null}
          {partiallySigned && progressive ? (
            <div className="mb-3 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-ink">
              Progressive checks: only the next level&apos;s actions are editable. Updater, 1st check,
              and 2nd check must each be a different logged-in account (4-eye / 6-eye).
            </div>
          ) : null}
          {progressive && partiallySigned && !of83cMayAct ? (
            <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              You already signed an earlier step on this form. Sign out and have another account
              complete the next check — your check fields and Sign actions stay locked.
            </div>
          ) : null}
          {detail.isLoading ? <p className="text-sm text-muted">Loading form…</p> : null}
          {detail.data ? (
            <FormEditor
              formCode={detail.data.formCode}
              payload={payload}
              locked={fieldsLocked}
              onChange={setPayload}
              context={{
                ownerType: file.ownerType,
                ownerId: file.ownerId,
                recordKind: file.recordKind,
                canEdit: canEdit && (!partiallySigned || progressive) && of83cMayAct,
                signatures,
                fileId: file.id,
                formId: formSummary.id,
                actorUsername: user?.username,
              }}
            />
          ) : null}

          <div className="mt-6 space-y-3 border-t pt-4">
            <h3 className="font-display text-base font-semibold">Sign-offs</h3>
            {canEdit && !locked ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name">
                  <TextInput value={signerName} onChange={setSignerName} />
                </Field>
                <Field label="Designation">
                  <TextInput value={designation} onChange={setDesignation} />
                </Field>
              </div>
            ) : null}
            {signatures.map((slot) => (
              <div
                key={slot.slotKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-slate-50 px-3 py-2"
              >
                <div>
                  <p className="text-sm font-semibold">{slot.slotLabel}</p>
                  {slot.signed ? (
                    <p className="text-xs text-muted">
                      {slot.signerName}
                      {slot.designation ? ` · ${slot.designation}` : ''}
                      {slot.signedAt
                        ? ` · ${new Intl.DateTimeFormat('en-GB', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }).format(new Date(slot.signedAt))}`
                        : ''}
                    </p>
                  ) : (
                    <p className="text-xs text-muted">Not signed</p>
                  )}
                </div>
                {canEdit &&
                !locked &&
                !slot.signed &&
                (!progressive || of83cCanSignSlot(slot.slotKey, signatures, user?.username)) ? (
                  <button
                    type="button"
                    className="rounded-md bg-brand px-3 py-1.5 text-xs font-semibold text-white"
                    disabled={sign.isPending}
                    onClick={() => sign.mutate(slot.slotKey)}
                  >
                    Sign
                  </button>
                ) : null}
                {canEdit &&
                !locked &&
                !slot.signed &&
                progressive &&
                !of83cCanSignSlot(slot.slotKey, signatures, user?.username) ? (
                  <p className="text-xs text-amber-800">Requires a different account</p>
                ) : null}
              </div>
            ))}
          </div>

          <RevisionHistory revisions={revisions.data ?? []} formCode={formSummary.formCode} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3">
          <p className="max-w-xl text-[11px] text-muted">{detail.data?.controlledNotice}</p>
          <div className="flex flex-wrap gap-2">
            {canExportPdf ? (
              <button
                type="button"
                className="rounded-md border px-3 py-2 text-sm font-semibold disabled:opacity-60"
                disabled={exporting}
                onClick={() => void onExport()}
              >
                {exporting ? 'Exporting…' : 'Export PDF'}
              </button>
            ) : null}
            {showCheckAttempt ? (
              <button
                type="button"
                className="rounded-md border border-amber-300 px-3 py-2 text-sm text-amber-900"
                disabled={checkAttempt.isPending}
                onClick={() => {
                  if (confirmCheckAttempt) checkAttempt.mutate()
                  else setConfirmCheckAttempt(true)
                }}
              >
                {confirmCheckAttempt
                  ? 'Confirm archive & new check'
                  : checkAttempt.isPending
                    ? 'Archiving…'
                    : 'Did not pass — new check'}
              </button>
            ) : null}
            {canEdit && locked ? (
              <button
                type="button"
                className="rounded-md border border-red-200 px-3 py-2 text-sm text-danger"
                onClick={() => {
                  if (confirmRevise) revise.mutate()
                  else setConfirmRevise(true)
                }}
              >
                {confirmRevise ? 'Confirm revise' : 'Revise form'}
              </button>
            ) : null}
            {canEdit && partiallySigned && !progressive ? (
              <button
                type="button"
                className="rounded-md border border-red-200 px-3 py-2 text-sm text-danger"
                disabled={clearSignatures.isPending}
                onClick={() => {
                  if (confirmClearSignatures) clearSignatures.mutate()
                  else setConfirmClearSignatures(true)
                }}
              >
                {confirmClearSignatures
                  ? 'Confirm clear signatures'
                  : clearSignatures.isPending
                    ? 'Clearing…'
                    : 'Clear signatures to edit'}
              </button>
            ) : null}
            {canSave ? (
              <button
                type="button"
                className="rounded-md bg-brand px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
                disabled={save.isPending}
                onClick={() => save.mutate()}
              >
                {save.isPending ? 'Saving…' : 'Save form'}
              </button>
            ) : null}
            {step < file.forms.length ? (
              <button
                type="button"
                className="rounded-md border px-3 py-2 text-sm"
                onClick={() => setStep(step + 1)}
              >
                Next
              </button>
            ) : null}
          </div>
        </div>
        {error ? <p className="border-t px-5 py-2 text-sm text-danger">{error}</p> : null}
      </div>
    </div>
  )
}
