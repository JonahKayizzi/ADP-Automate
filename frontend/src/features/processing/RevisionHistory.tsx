import { useState } from 'react'
import type { FormRevision } from '@/services/processingApi'
import { asArray, asString } from './formControls'

type Props = {
  revisions: FormRevision[]
  formCode: string
}

function summaryLines(formCode: string, payload: Record<string, unknown>): string[] {
  const lines: string[] = []
  if (formCode.endsWith('/OF/82') || formCode.endsWith('/OF/83d')) {
    if (asString(payload.confidenceLevel)) {
      lines.push(`Confidence: ${asString(payload.confidenceLevel)}`)
    }
    if (asString(payload.approver)) {
      lines.push(`Approver: ${asString(payload.approver)}`)
    }
    const completeness = asArray<{ item: string; value: string }>(payload.completeness)
    const scored = completeness.filter((r) => r.value && r.value !== 'N/A')
    const ok = scored.filter((r) => r.value === '100%').length
    if (scored.length) {
      lines.push(`Completeness: ${ok}/${scored.length} at 100%`)
    }
  }
  if (formCode.endsWith('/OF/83c')) {
    const systems = asArray<{ name: string; steps: { label: string; done: string }[] }>(payload.systems)
    const done = systems.reduce(
      (n, s) => n + s.steps.filter((st) => st.done === 'Yes').length,
      0
    )
    const total = systems.reduce((n, s) => n + s.steps.length, 0)
    lines.push(`Systems checked: ${done}/${total} steps`)
    const part1 = asArray<{ label: string; completed: string }>(payload.part1)
    for (const row of part1) {
      if (row.completed) lines.push(`${row.label}: ${row.completed}`)
    }
  }
  return lines
}

export function RevisionHistory({ revisions, formCode }: Props) {
  const [openId, setOpenId] = useState<string | null>(null)
  if (revisions.length === 0) return null

  return (
    <div className="mt-6 space-y-2 border-t pt-4">
      <h3 className="font-display text-base font-semibold">Check / version history</h3>
      <p className="text-xs text-muted">
        Earlier check attempts are archived when a form does not pass and a new check is started.
      </p>
      <ul className="space-y-2">
        {revisions.map((rev) => {
          const open = openId === rev.id
          const signed = (rev.signatures ?? []).filter((s) => Boolean(s.signed)).length
          const lines = summaryLines(formCode, rev.payload ?? {})
          return (
            <li key={rev.id} className="rounded-md border bg-slate-50">
              <button
                type="button"
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm"
                onClick={() => setOpenId(open ? null : rev.id)}
                aria-expanded={open}
              >
                <span>
                  <span className="font-semibold">Check attempt {rev.revisionNumber}</span>
                  <span className="ml-2 text-xs font-normal text-muted">
                    by {rev.revisedByAccount} ·{' '}
                    {new Intl.DateTimeFormat('en-GB', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(rev.revisedAt))}
                  </span>
                </span>
                <span className="text-xs text-muted">{open ? 'Hide' : 'Show'}</span>
              </button>
              {open ? (
                <div className="border-t border-slate-200 px-3 py-2 text-xs text-muted">
                  <p className="mb-1">{signed} signature(s) archived with this attempt</p>
                  {lines.length ? (
                    <ul className="list-inside list-disc space-y-0.5">
                      {lines.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>No summary fields recorded.</p>
                  )}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
