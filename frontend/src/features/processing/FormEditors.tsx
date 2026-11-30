import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { InlineSlotAttach } from '@/features/attachments/InlineSlotAttach'
import * as attachmentsApi from '@/services/attachmentsApi'
import type { AttachmentSlot } from '@/types/attachment'
import type { ProcessingOwnerType, SignatureSlot } from '@/types/processing'
import { calculateConfidence } from './confidence'
import {
  Field,
  PillGroup,
  TextArea,
  TextInput,
  asArray,
  asBool,
  asString,
  integrityOptions,
  pctNaOptions,
  pctOptions,
  yesNoOptions,
} from './formControls'

export type FormEditorContext = {
  ownerType: ProcessingOwnerType
  ownerId: string
  recordKind: string
  canEdit: boolean
  signatures?: SignatureSlot[]
  fileId?: string
  formId?: string
  /** Logged-in username — used for OF/83c 4/6-eye field gating. */
  actorUsername?: string
}

const AIP_SLOT_LABELS: Record<string, string> = {
  promulgation: 'Signed promulgation form',
  data_collection: 'Data collection form',
  coordinate_verification: 'Coordinate verification file',
  metadata_form: 'Meta data form',
  safety_assessment: 'Safety assessment (if exists)',
  regulator_approval: 'Regulator approval (if required)',
}

const REMOVED_AIP_ITEMS = new Set([
  'Meta data for AIP',
  'Approval from the regulator if required',
])

type Props = {
  formCode: string
  payload: Record<string, unknown>
  locked: boolean
  onChange: (next: Record<string, unknown>) => void
  context?: FormEditorContext
}

function isAipRecord(recordKind: string) {
  const upper = recordKind.toUpperCase()
  return upper.includes('AMDT') || (upper.includes('AIP') && !upper.includes('SUP'))
}

type CompletenessRow = { item: string; column?: string; value: string }
type AixmRow = { item: string; value: string }
type SystemGroup = { name: string; steps: { label: string; done: string }[] }
type MetaField =
  | { kind: 'section'; title: string }
  | {
      kind: 'field'
      key: string
      item: string
      description?: string
      input?: 'text' | 'textarea' | 'date' | 'adq' | 'operation'
    }
type Part1Row = {
  label: string
  description: string
  completed: string
  remarks: string
  date: string
  by: string
}

export function FormEditor({ formCode, payload, locked, onChange, context }: Props) {
  if (formCode.endsWith('/OF/82')) {
    return <Of82 payload={payload} locked={locked} onChange={onChange} context={context} />
  }
  if (formCode.endsWith('/OF/83a')) {
    return <Of83a payload={payload} locked={locked} onChange={onChange} context={context} />
  }
  if (formCode.endsWith('/OF/83b')) {
    return <Of83b payload={payload} locked={locked} onChange={onChange} />
  }
  if (formCode.endsWith('/OF/83c')) {
    return <Of83c payload={payload} locked={locked} onChange={onChange} context={context} />
  }
  return <Of83d payload={payload} locked={locked} onChange={onChange} />
}

function set(payload: Record<string, unknown>, key: string, value: unknown, onChange: Props['onChange']) {
  onChange({ ...payload, [key]: value })
}

function ConfidenceBanner({ payload }: { payload: Record<string, unknown> }) {
  const result = calculateConfidence(payload)
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-sm font-semibold text-ink">
        Calculated from checks {result.percent}%
      </p>
      <p className="mt-1 text-xs text-muted">
        {result.scored100} of {result.scoredTotal} checks scored at 100%
        {result.naOrBlank > 0 ? ` · ${result.naOrBlank} N/A or blank excluded` : ''}
        {' '}· share of scored checks at 100%
      </p>
    </div>
  )
}

const AIP_AUTO_ITEMS: Record<string, string> = {
  'All source data received': 'data_collection',
  'Coordinates verified': 'coordinate_verification',
  'Effective dates confirmed': 'metadata_form',
  'Layout / format reviewed': 'metadata_form',
  'Signed promulgation form': 'promulgation',
  'Safety assessment if required': 'safety_assessment',
}

function parseConfidencePercent(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.min(100, Math.max(0, Math.round(raw)))
  const s = asString(raw).replace('%', '').trim()
  const n = Number(s)
  if (!Number.isFinite(n)) return 0
  return Math.min(100, Math.max(0, Math.round(n)))
}

function Of82({
  payload,
  locked,
  onChange,
  context,
}: Omit<Props, 'formCode'>) {
  const completeness = asArray<CompletenessRow>(payload.completeness).filter(
    (row) =>
      !/^cross[-\s]?references?\s+checked$/i.test(row.item) && !REMOVED_AIP_ITEMS.has(row.item)
  )
  const aixm = asArray<AixmRow>(payload.aixmChecklist)
  const aixmIncluded = asBool(payload.aixmIncluded)
  const column = completeness[0]?.column
  const aip = context ? isAipRecord(context.recordKind) : false

  const attachments = useQuery({
    queryKey: ['attachments', context?.ownerType, context?.ownerId],
    queryFn: () => attachmentsApi.listAttachments(context!.ownerType, context!.ownerId),
    enabled: Boolean(aip && context?.ownerType && context?.ownerId),
  })

  const attachedSlots = new Set(
    (attachments.data ?? []).map((a) => a.slot).filter((s): s is string => Boolean(s))
  )
  const hasPromulgation = !aip || attachedSlots.has('promulgation')
  const fieldsLocked = locked || (aip && !hasPromulgation)
  const canAttach = Boolean(context?.canEdit) && !locked

  function slotAttach(slot: AttachmentSlot) {
    if (!aip || !context) return null
    return (
      <InlineSlotAttach
        ownerType={context.ownerType}
        ownerId={context.ownerId}
        slot={slot}
        label={AIP_SLOT_LABELS[slot] ?? slot}
        canEdit={canAttach}
        hint={
          slot === 'safety_assessment'
            ? 'Attach if a safety assessment exists'
            : slot === 'regulator_approval'
              ? 'Attach if regulator approval is required'
              : slot === 'metadata_form'
                ? 'Marks effective dates and layout/format at 100%'
                : 'Not attached'
        }
      />
    )
  }

  useEffect(() => {
    if (!aip || locked) return
    const next = completeness.map((row) => {
      const slot = AIP_AUTO_ITEMS[row.item]
      if (slot && attachedSlots.has(slot)) {
        return row.value === '100%' ? row : { ...row, value: '100%' }
      }
      return row
    })
    const changed = next.some((row, i) => row.value !== completeness[i]?.value)
    if (changed) {
      onChange({ ...payload, completeness: next, confidenceManual: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sync from attachment signals only
  }, [aip, locked, attachedSlots.size, attachments.dataUpdatedAt])

  const confidence = parseConfidencePercent(payload.confidenceLevel)

  function completenessDisabled(item: string) {
    if (fieldsLocked) return true
    if (!aip) return false
    const slot = AIP_AUTO_ITEMS[item]
    if (slot && attachedSlots.has(slot)) return true
    return false
  }

  return (
    <div className="space-y-5">
      {aip && !hasPromulgation ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Attach a <strong>signed promulgation form</strong> under Completeness before you can update
          this raw data quality check.
        </div>
      ) : null}

      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold">Analysis of raw data</h3>
        <Field label="Findings">
          <TextArea
            value={asString(payload.findings)}
            disabled={fieldsLocked}
            onChange={(v) => set(payload, 'findings', v, onChange)}
          />
        </Field>
      </section>

      <section className="grid gap-3 compact:grid-cols-1 nav:grid-cols-2">
        <h3 className="font-display text-base font-semibold nav:col-span-2">Approval</h3>
        <Field label="Approver">
          <TextInput
            value={asString(payload.approver)}
            disabled={fieldsLocked}
            onChange={(v) => set(payload, 'approver', v, onChange)}
          />
        </Field>
        <Field label="Date of approval">
          <TextInput
            type="date"
            value={asString(payload.approvalDate)}
            disabled={fieldsLocked}
            onChange={(v) => set(payload, 'approvalDate', v, onChange)}
          />
        </Field>
      </section>

      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold">Quality check</h3>
        {(
          [
            ['accuracy', 'accuracyComment', 'Accuracy'],
            ['resolution', 'resolutionComment', 'Resolution'],
            ['traceability', 'traceabilityComment', 'Traceability'],
            ['timeliness', 'timelinessComment', 'Timeliness'],
            ['format', 'formatComment', 'Format'],
          ] as const
        ).map(([key, commentKey, label]) => (
          <div
            key={key}
            className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white px-3 py-2"
          >
            <p className="w-28 shrink-0 text-sm font-semibold">{label}</p>
            <PillGroup
              value={asString(payload[key])}
              options={pctOptions}
              disabled={fieldsLocked}
              onChange={(v) => set(payload, key, v, onChange)}
            />
            <div className="min-w-[12rem] flex-1">
              <TextInput
                value={asString(payload[commentKey])}
                disabled={fieldsLocked}
                onChange={(v) => set(payload, commentKey, v, onChange)}
                placeholder="Comment"
              />
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white px-3 py-2">
          <p className="w-28 shrink-0 text-sm font-semibold">Integrity</p>
          <PillGroup
            value={asString(payload.integrity)}
            options={integrityOptions}
            disabled={fieldsLocked}
            onChange={(v) => set(payload, 'integrity', v, onChange)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date received">
            <TextInput
              type="date"
              value={asString(payload.dateReceived)}
              disabled={fieldsLocked}
              onChange={(v) => set(payload, 'dateReceived', v, onChange)}
            />
          </Field>
          <Field label="Publication date">
            <TextInput
              type="date"
              value={asString(payload.publicationDate)}
              disabled={fieldsLocked}
              onChange={(v) => set(payload, 'publicationDate', v, onChange)}
            />
          </Field>
          <Field label="File type">
            <TextInput
              value={asString(payload.fileType)}
              disabled={fieldsLocked}
              onChange={(v) => set(payload, 'fileType', v, onChange)}
            />
          </Field>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold">
          Completeness{column ? ` (${column})` : ''}
        </h3>
        {aip ? (
          <p className="text-xs text-muted">
            Attach the related form beside each check. One Meta data form marks both effective dates
            and layout/format. Attached files appear under Production files on the publication.
          </p>
        ) : null}
        {completeness.map((row, idx) => {
          const slot = AIP_AUTO_ITEMS[row.item] as AttachmentSlot | undefined
          // Meta data form attach shown once on Effective dates (also covers layout/format).
          const showInlineAttach =
            aip && slot && row.item !== 'Layout / format reviewed'
          return (
            <div key={row.item} className="rounded-md border border-slate-200 bg-white px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{row.item}</p>
                  {aip && row.item === 'Layout / format reviewed' ? (
                    <p className="text-[11px] text-muted">Uses the Meta data form attachment above</p>
                  ) : null}
                  {aip && completenessDisabled(row.item) && !fieldsLocked ? (
                    <p className="text-[11px] text-muted">Set automatically from attachment</p>
                  ) : null}
                </div>
                <PillGroup
                  value={row.value}
                  options={pctNaOptions}
                  disabled={completenessDisabled(row.item)}
                  onChange={(v) => {
                    const next = completeness.map((r, i) => (i === idx ? { ...r, value: v } : r))
                    set(payload, 'completeness', next, onChange)
                  }}
                />
              </div>
              {showInlineAttach && slot ? slotAttach(slot) : null}
            </div>
          )
        })}
      </section>

      {aip ? (
        <section className="space-y-2">
          <h3 className="font-display text-base font-semibold">Regulator approval</h3>
          <p className="text-xs text-muted">Attach only if regulator approval is required.</p>
          {slotAttach('regulator_approval')}
        </section>
      ) : null}

      <section className="space-y-3">
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input
            type="checkbox"
            checked={aixmIncluded}
            disabled={fieldsLocked}
            onChange={(e) => set(payload, 'aixmIncluded', e.target.checked, onChange)}
          />
          An AIXM file is part of this raw data
        </label>
        {aixmIncluded ? (
          <div className="space-y-2">
            {aixm.map((row, idx) => (
              <div
                key={row.item}
                className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-white px-3 py-2"
              >
                <p className="text-sm">{row.item}</p>
                <PillGroup
                  value={row.value}
                  options={pctNaOptions}
                  disabled={fieldsLocked}
                  onChange={(v) => {
                    const next = aixm.map((r, i) => (i === idx ? { ...r, value: v } : r))
                    set(payload, 'aixmChecklist', next, onChange)
                  }}
                />
              </div>
            ))}
          </div>
        ) : null}
      </section>

      <section className="space-y-3 rounded-md border border-slate-200 bg-white px-4 py-3">
        <h3 className="font-display text-base font-semibold">Confidence level</h3>
        <div className="flex flex-wrap items-center gap-4">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={confidence}
            disabled={fieldsLocked}
            className="min-w-[12rem] flex-1 accent-brand"
            onChange={(e) =>
              onChange({
                ...payload,
                confidenceManual: true,
                confidenceLevel: `${e.target.value}%`,
              })
            }
          />
          <span className="font-mono text-sm font-semibold tabular-nums">{confidence}%</span>
        </div>
        <ConfidenceBanner payload={payload} />
      </section>
    </div>
  )
}

const of83bFields: MetaField[] = [
  { kind: 'field', key: 'personResponsible', item: 'Person responsible', input: 'text' },
  { kind: 'field', key: 'role', item: 'Role', input: 'text' },
  { kind: 'field', key: 'datePerformed', item: 'Date performed', input: 'date' },
  {
    kind: 'field',
    key: 'standardsApplied',
    item: 'Standards applied',
    description: 'e.g. ICAO Annex 15; Civil Aviation (ATS and AIS) Regulations',
    input: 'textarea',
  },
  {
    kind: 'field',
    key: 'effectiveDateTime',
    item: 'Effective date/time',
    description: 'As written, e.g. 2611260000',
    input: 'text',
  },
  {
    kind: 'field',
    key: 'endDateTime',
    item: 'End date/time',
    description: 'As written, e.g. 2612050000 or PERM',
    input: 'text',
  },
  { kind: 'field', key: 'schedule', item: 'Schedule', input: 'text' },
  { kind: 'section', title: 'For coordinate, distance, bearing and elevation data' },
  { kind: 'field', key: 'referenceSystem', item: 'Reference system', input: 'text' },
  { kind: 'field', key: 'methodUsed', item: 'Method used', input: 'text' },
  { kind: 'field', key: 'qualityAccuracy', item: 'Quality attributes — accuracy', input: 'text' },
  { kind: 'field', key: 'qualityResolution', item: 'Quality attributes — resolution', input: 'text' },
  { kind: 'section', title: 'Converted / transformed data' },
  { kind: 'field', key: 'conversionUsed', item: 'Conversion used', input: 'text' },
  { kind: 'section', title: 'Tools used' },
  { kind: 'field', key: 'tool', item: 'Tool', input: 'text' },
  { kind: 'field', key: 'toolVersion', item: 'Version', input: 'text' },
]

const of83aFields: MetaField[] = [
  {
    kind: 'field',
    key: 'adqCompliance',
    item: 'ADQ compliance',
    description:
      'Indication if specific value of an attribute instance was originated, processed and handled in accordance to ADQ-IR regulation. Allowable values: YES — Yes - Data has been processed in accordance with the regulation; NO — No - Data has not been processed in accordance with the regulation)',
    input: 'adq',
  },
  {
    kind: 'field',
    key: 'reviewDate',
    item: 'Review Date',
    description: 'Date of last review of the data. Allowable values: [ALW_VALS_DATA] [DETAIL_TEXT]',
    input: 'date',
  },
  {
    kind: 'field',
    key: 'personResponsible',
    item: 'Person Responsible',
    description: 'Who amended/collected the data',
    input: 'text',
  },
  {
    kind: 'field',
    key: 'role',
    item: 'Role',
    description: 'Role of person who amended/collected the data',
    input: 'text',
  },
  {
    kind: 'field',
    key: 'operation',
    item: 'Operation performed',
    description: 'The action performed (new data, amended data or withdrawn data)',
    input: 'operation',
  },
  {
    kind: 'field',
    key: 'datePerformed',
    item: 'Date performed',
    description: 'The date on which the data was captured, entered, amended or withdrawn',
    input: 'date',
  },
  {
    kind: 'field',
    key: 'standardsApplied',
    item: 'Standards applied',
    description:
      'Standards applied in originating/collecting the data (e.g applicable ICAO standards)',
    input: 'textarea',
  },
  {
    kind: 'field',
    key: 'effectiveDate',
    item: 'Effective date',
    description: 'Effective date',
    input: 'date',
  },
  {
    kind: 'field',
    key: 'effectiveTime',
    item: 'Effective time',
    description: 'Effective time',
    input: 'text',
  },
  { kind: 'section', title: 'For coordinate, distance, bearing and elevation data' },
  {
    kind: 'field',
    key: 'referenceSystem',
    item: 'Reference System',
    description: 'The reference system used in the derivation of the co-ordinate',
    input: 'textarea',
  },
  {
    kind: 'field',
    key: 'methodUsed',
    item: 'Method Used',
    description: 'The method used to obtain the coordinate, e.g surveyed, calculated or declared',
    input: 'textarea',
  },
  {
    kind: 'field',
    key: 'qualityAccuracy',
    item: 'Quality Attributes-Accuracy',
    description: 'The recorded accuracy of the originated data',
    input: 'textarea',
  },
  {
    kind: 'field',
    key: 'qualityResolution',
    item: 'Quality Attributes-Resolution',
    description: 'The resolution of the data provided',
    input: 'textarea',
  },
  { kind: 'section', title: 'Converted/Transformed data' },
  {
    kind: 'field',
    key: 'conversionUsed',
    item: 'Conversion used',
    description: 'The method used to convert the units of measurement or perform the transformation',
    input: 'textarea',
  },
  { kind: 'section', title: 'Tools Used' },
  {
    kind: 'field',
    key: 'tool',
    item: 'Tool',
    description: 'The tool used in the process of originating the data provided',
    input: 'textarea',
  },
  {
    kind: 'field',
    key: 'toolVersion',
    item: 'Version',
    description: 'The version of the tool used',
    input: 'textarea',
  },
]

function Of83b({ payload, locked, onChange }: Omit<Props, 'formCode'>) {
  return <MetaDataTable fields={of83bFields} payload={payload} locked={locked} onChange={onChange} />
}

function Of83a({ payload, locked, onChange, context }: Omit<Props, 'formCode'>) {
  const qc = useQueryClient()
  const attachments = useQuery({
    queryKey: ['attachments', context?.ownerType, context?.ownerId],
    queryFn: () => attachmentsApi.listAttachments(context!.ownerType, context!.ownerId),
    enabled: Boolean(context?.ownerType && context?.ownerId),
  })
  const metadataFile = (attachments.data ?? []).find((a) => a.slot === 'metadata_form') ?? null
  const metadataAttached = Boolean(metadataFile)
  const entryMode =
    metadataAttached || asString(payload.entryMode) === 'upload' || Boolean(payload.providedByUpload)
      ? 'upload'
      : 'fill'

  useEffect(() => {
    if (!context) return
    void qc.invalidateQueries({ queryKey: ['processing-file', context.ownerType, context.ownerId] })
    if (context.fileId && context.formId) {
      void qc.invalidateQueries({ queryKey: ['processing-form', context.fileId, context.formId] })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metadataAttached, attachments.dataUpdatedAt])

  function setMode(mode: 'fill' | 'upload') {
    if (locked || metadataAttached) return
    onChange({
      ...payload,
      entryMode: mode,
      providedByUpload: mode === 'upload',
    })
  }

  // Already on Production files (typically from Raw Data QC) — auto signed off; no digital fill.
  if (metadataAttached && context) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
          <p className="font-semibold text-ok">Meta data form already exists — step signed off</p>
          <p className="mt-1">
            A meta data form is attached under Production files (e.g. from Raw Data QC). This step is
            complete; form inputs stay empty and disabled. Use <strong>Export PDF</strong> to download
            the attached file.
          </p>
        </div>
        <InlineSlotAttach
          ownerType={context.ownerType}
          ownerId={context.ownerId}
          slot="metadata_form"
          label="Meta data form (Production files)"
          canEdit={false}
          hint="Already attached"
        />
        <div className="pointer-events-none opacity-50" aria-disabled="true">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Form fields locked — not required
          </p>
          <MetaDataTable fields={of83aFields} payload={{}} locked onChange={() => undefined} />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-ink">
        Choose how to provide the AIP Meta Data Form: fill it here (Export PDF generates the official
        form), or upload an already completed form to Production files (Export downloads that file).
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
            entryMode === 'fill' ? 'bg-brand text-white' : 'border bg-white text-ink'
          }`}
          disabled={locked}
          onClick={() => setMode('fill')}
        >
          Fill form
        </button>
        <button
          type="button"
          className={`rounded-md px-3 py-1.5 text-sm font-semibold ${
            entryMode === 'upload' ? 'bg-brand text-white' : 'border bg-white text-ink'
          }`}
          disabled={locked}
          onClick={() => setMode('upload')}
        >
          Upload filled form
        </button>
      </div>

      {entryMode === 'upload' && context ? (
        <div className="space-y-2">
          <p className="text-sm text-muted">
            Upload a completed AIP Meta Data Form. It is stored under Production files; this step then
            signs off automatically.
          </p>
          <InlineSlotAttach
            ownerType={context.ownerType}
            ownerId={context.ownerId}
            slot="metadata_form"
            label="Meta data form"
            canEdit={Boolean(context.canEdit) && !locked}
            hint="PDF or scanned form"
          />
        </div>
      ) : (
        <MetaDataTable fields={of83aFields} payload={payload} locked={locked} onChange={onChange} />
      )}
    </div>
  )
}

function MetaDataTable({
  fields,
  payload,
  locked,
  onChange,
}: {
  fields: MetaField[]
  payload: Record<string, unknown>
  locked: boolean
  onChange: Props['onChange']
}) {
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200">
      <table className="w-full min-w-[36rem] border-collapse text-sm">
        <thead>
          <tr className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-muted">
            <th className="border-b px-3 py-2 w-[28%]">Item</th>
            <th className="border-b px-3 py-2 w-[32%]">Description</th>
            <th className="border-b px-3 py-2">Value</th>
          </tr>
        </thead>
        <tbody>
          {fields.map((row) => {
            if (row.kind === 'section') {
              return (
                <tr key={row.title} className="bg-sky-50">
                  <td colSpan={3} className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-brand">
                    {row.title}
                  </td>
                </tr>
              )
            }
            return (
              <tr key={row.key} className="align-top border-b border-slate-100">
                <td className="px-3 py-2 font-semibold text-ink">{row.item}</td>
                <td className="px-3 py-2 text-xs text-muted">{row.description ?? ''}</td>
                <td className="px-3 py-2">
                  <MetaValueInput
                    input={row.input ?? 'text'}
                    value={asString(payload[row.key])}
                    locked={locked}
                    onChange={(v) => set(payload, row.key, v, onChange)}
                  />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

function MetaValueInput({
  input,
  value,
  locked,
  onChange,
}: {
  input: NonNullable<Extract<MetaField, { kind: 'field' }>['input']>
  value: string
  locked: boolean
  onChange: (v: string) => void
}) {
  if (input === 'adq') {
    return <PillGroup value={value} options={yesNoOptions} disabled={locked} onChange={onChange} />
  }
  if (input === 'operation') {
    return (
      <PillGroup
        value={value}
        options={[
          { value: 'New', label: 'New', tone: 'ok' },
          { value: 'Amended', label: 'Amended', tone: 'neutral' },
          { value: 'Withdrawn', label: 'Withdrawn', tone: 'bad' },
        ]}
        disabled={locked}
        onChange={onChange}
      />
    )
  }
  if (input === 'textarea') {
    return <TextArea rows={2} value={value} disabled={locked} onChange={onChange} />
  }
  return <TextInput type={input === 'date' ? 'date' : 'text'} value={value} disabled={locked} onChange={onChange} />
}

function of83cStepLevel(stepLabel: string) {
  const lower = stepLabel.toLowerCase()
  if (lower.includes('2nd')) return 3
  if (lower.includes('1st')) return 2
  return 1
}

function of83cActiveLevel(signatures: SignatureSlot[] | undefined) {
  const byKey = new Map((signatures ?? []).map((s) => [s.slotKey, s]))
  if (!byKey.get('update')?.signed) return 1
  if (!byKey.get('firstCheck')?.signed) return 2
  return 3
}

function sameAccount(a: string | null | undefined, b: string | null | undefined) {
  if (!a || !b) return false
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/** Whether the logged-in account may edit/sign the current OF/83c level (4/6-eye). */
export function of83cActorMayAct(
  signatures: SignatureSlot[] | undefined,
  actorUsername: string | null | undefined,
  level?: number
) {
  const active = level ?? of83cActiveLevel(signatures)
  if (!actorUsername) return false
  const byKey = new Map((signatures ?? []).map((s) => [s.slotKey, s]))
  const update = byKey.get('update')
  const first = byKey.get('firstCheck')
  if (active === 1) return true
  if (active === 2) {
    return !(update?.signed && sameAccount(update.signedByAccount, actorUsername))
  }
  // level 3 — 2nd check: must differ from both updater and 1st checker
  if (update?.signed && sameAccount(update.signedByAccount, actorUsername)) return false
  if (first?.signed && sameAccount(first.signedByAccount, actorUsername)) return false
  return true
}

export function of83cCanSignSlot(
  slotKey: string,
  signatures: SignatureSlot[] | undefined,
  actorUsername: string | null | undefined
) {
  if (!actorUsername) return false
  const byKey = new Map((signatures ?? []).map((s) => [s.slotKey, s]))
  if (slotKey === 'update') return true
  if (slotKey === 'firstCheck') {
    const update = byKey.get('update')
    return !(update?.signed && sameAccount(update.signedByAccount, actorUsername))
  }
  if (slotKey === 'secondCheck') {
    const update = byKey.get('update')
    const first = byKey.get('firstCheck')
    if (update?.signed && sameAccount(update.signedByAccount, actorUsername)) return false
    if (first?.signed && sameAccount(first.signedByAccount, actorUsername)) return false
    return true
  }
  return true
}

function part1Level(label: string) {
  if (label.startsWith('2nd')) return 3
  if (label.startsWith('1st')) return 2
  return 1
}

function Of83c({ payload, locked, onChange, context }: Omit<Props, 'formCode'>) {
  const systems = asArray<SystemGroup>(payload.systems)
  const part1 = asArray<Part1Row>(payload.part1)
  const activeLevel = of83cActiveLevel(context?.signatures)
  const mayAct = of83cActorMayAct(context?.signatures, context?.actorUsername, activeLevel)
  const formLocked = locked
  const levelLocked = formLocked || !mayAct

  const levelLabel =
    activeLevel === 1 ? 'Update / insert / edit / delete' : activeLevel === 2 ? '1st check' : '2nd check'

  return (
    <div className="space-y-6">
      <p className="text-xs text-muted">
        Active level: {levelLabel}. Only that level&apos;s actions can be changed until the matching
        sign-off is recorded. Updater, 1st check, and 2nd check must be different accounts.
      </p>
      {!mayAct && !formLocked ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          This account already signed an earlier step. The {levelLabel.toLowerCase()} fields stay
          locked until a different user signs in.
        </div>
      ) : null}
      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold">Processing steps by system</h3>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {systems.map((system, sIdx) => (
            <div key={system.name} className="rounded-md border bg-white p-3">
              <p className="text-sm font-semibold text-ink">{system.name}</p>
              <ul className="mt-2 space-y-1.5">
                {system.steps.map((step, stepIdx) => {
                  const checked = step.done === 'Yes'
                  const stepLevel = of83cStepLevel(step.label)
                  const stepLocked = levelLocked || stepLevel !== activeLevel
                  return (
                    <li key={step.label}>
                      <label
                        className={`flex items-start gap-2 text-sm ${stepLocked ? 'opacity-60' : ''}`}
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={checked}
                          disabled={stepLocked}
                          onChange={(e) => {
                            const next = systems.map((s, i) =>
                              i === sIdx
                                ? {
                                    ...s,
                                    steps: s.steps.map((st, j) =>
                                      j === stepIdx ? { ...st, done: e.target.checked ? 'Yes' : '' } : st
                                    ),
                                  }
                                : s
                            )
                            set(payload, 'systems', next, onChange)
                          }}
                        />
                        <span>{step.label}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold">Part I verification</h3>
        {part1.map((row, idx) => {
          const rowLocked = levelLocked || part1Level(row.label) !== activeLevel
          return (
            <div key={row.label} className="space-y-2 rounded-md border bg-white p-3">
              <p className="text-sm font-semibold">{row.label}</p>
              <Field label="Description / AIP page and section">
                <TextInput
                  value={row.description}
                  disabled={rowLocked}
                  onChange={(v) => {
                    const next = part1.map((r, i) => (i === idx ? { ...r, description: v } : r))
                    set(payload, 'part1', next, onChange)
                  }}
                />
              </Field>
              <Field label="Successfully completed">
                <PillGroup
                  value={row.completed}
                  options={yesNoOptions}
                  disabled={rowLocked}
                  onChange={(v) => {
                    const next = part1.map((r, i) => (i === idx ? { ...r, completed: v } : r))
                    set(payload, 'part1', next, onChange)
                  }}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Remarks">
                  <TextInput
                    value={row.remarks}
                    disabled={rowLocked}
                    onChange={(v) => {
                      const next = part1.map((r, i) => (i === idx ? { ...r, remarks: v } : r))
                      set(payload, 'part1', next, onChange)
                    }}
                  />
                </Field>
                <Field label="Date">
                  <TextInput
                    type="date"
                    value={row.date}
                    disabled={rowLocked}
                    onChange={(v) => {
                      const next = part1.map((r, i) => (i === idx ? { ...r, date: v } : r))
                      set(payload, 'part1', next, onChange)
                    }}
                  />
                </Field>
                <Field label="By">
                  <TextInput
                    value={row.by}
                    disabled={rowLocked}
                    onChange={(v) => {
                      const next = part1.map((r, i) => (i === idx ? { ...r, by: v } : r))
                      set(payload, 'part1', next, onChange)
                    }}
                  />
                </Field>
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}

function Of83d({ payload, locked, onChange }: Omit<Props, 'formCode'>) {
  const completeness = asArray<CompletenessRow>(payload.completeness)
  const column = completeness[0]?.column
  const confidence = parseConfidencePercent(payload.confidenceLevel)
  return (
    <div className="space-y-5">
      <section className="grid gap-3 sm:grid-cols-3">
        <h3 className="font-display text-base font-semibold sm:col-span-3">Approval</h3>
        <Field label="Affected section">
          <TextInput value={asString(payload.affectedSection)} disabled={locked} onChange={(v) => set(payload, 'affectedSection', v, onChange)} />
        </Field>
        <Field label="Approver">
          <TextInput value={asString(payload.approver)} disabled={locked} onChange={(v) => set(payload, 'approver', v, onChange)} />
        </Field>
        <Field label="Date of approval">
          <TextInput type="date" value={asString(payload.approvalDate)} disabled={locked} onChange={(v) => set(payload, 'approvalDate', v, onChange)} />
        </Field>
      </section>

      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold">Quality check</h3>
        <p className="text-xs text-muted">Insert either 100% for compliance or 0% for non-compliance.</p>
        {(
          [
            ['accuracy', 'accuracyComment', 'Accuracy'],
            ['resolution', 'resolutionComment', 'Resolution'],
            ['traceability', 'traceabilityComment', 'Traceability'],
            ['timeliness', 'timelinessComment', 'Timeliness'],
            ['format', 'formatComment', 'Format'],
          ] as const
        ).map(([key, commentKey, label]) => (
          <div
            key={key}
            className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white px-3 py-2"
          >
            <p className="w-28 shrink-0 text-sm font-semibold">{label}</p>
            <PillGroup
              value={asString(payload[key])}
              options={pctOptions}
              disabled={locked}
              onChange={(v) => set(payload, key, v, onChange)}
            />
            <div className="min-w-[12rem] flex-1">
              <TextInput
                value={asString(payload[commentKey])}
                disabled={locked}
                onChange={(v) => set(payload, commentKey, v, onChange)}
                placeholder="Comment"
              />
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-white px-3 py-2">
          <p className="w-28 shrink-0 text-sm font-semibold">Integrity</p>
          <PillGroup
            value={asString(payload.integrity)}
            options={integrityOptions}
            disabled={locked}
            onChange={(v) => set(payload, 'integrity', v, onChange)}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Final draft review date">
            <TextInput type="date" value={asString(payload.finalDraftReviewDate)} disabled={locked} onChange={(v) => set(payload, 'finalDraftReviewDate', v, onChange)} />
          </Field>
          <Field label="Publication date">
            <TextInput type="date" value={asString(payload.publicationDate)} disabled={locked} onChange={(v) => set(payload, 'publicationDate', v, onChange)} />
          </Field>
          <Field label="File type">
            <TextInput value={asString(payload.fileType)} disabled={locked} onChange={(v) => set(payload, 'fileType', v, onChange)} />
          </Field>
          <Field label="Applicable regulation(s)">
            <TextInput value={asString(payload.applicableRegulations)} disabled={locked} onChange={(v) => set(payload, 'applicableRegulations', v, onChange)} />
          </Field>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="font-display text-base font-semibold">
          Completeness{column ? ` (${column})` : ''}
        </h3>
        {completeness.map((row, idx) => (
          <div key={row.item} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
            <p className="text-sm font-medium">{row.item}</p>
            <PillGroup
              value={row.value}
              options={pctNaOptions}
              disabled={locked}
              onChange={(v) => {
                const next = completeness.map((r, i) => (i === idx ? { ...r, value: v } : r))
                set(payload, 'completeness', next, onChange)
              }}
            />
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-md border border-slate-200 bg-white px-4 py-3">
        <h3 className="font-display text-base font-semibold">Confidence level</h3>
        <div className="flex flex-wrap items-center gap-4">
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={confidence}
            disabled={locked}
            className="min-w-[12rem] flex-1 accent-brand"
            onChange={(e) =>
              onChange({
                ...payload,
                confidenceManual: true,
                confidenceLevel: `${e.target.value}%`,
              })
            }
          />
          <span className="font-mono text-sm font-semibold tabular-nums">{confidence}%</span>
        </div>
        <ConfidenceBanner payload={payload} />
      </section>
    </div>
  )
}
