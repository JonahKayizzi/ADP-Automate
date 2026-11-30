import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

/** Reads ?focus=<id>, highlights that card, scrolls once the row exists, then clears the query param. */
export function useFocusRecord() {
  const [params, setParams] = useSearchParams()
  const focusId = params.get('focus')
  const [activeId, setActiveId] = useState<string | null>(focusId)

  useEffect(() => {
    if (!focusId) {
      setActiveId(null)
      return
    }
    setActiveId(focusId)

    let scrolled = false
    let attempts = 0
    const tryScroll = () => {
      const el = document.getElementById(`record-${focusId}`)
      if (el) {
        if (!scrolled) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
          scrolled = true
        }
        return true
      }
      return false
    }

    tryScroll()
    const poll = window.setInterval(() => {
      attempts += 1
      if (tryScroll() || attempts > 40) {
        window.clearInterval(poll)
      }
    }, 100)

    // Keep ?focus until highlight ends so late-mounted rows still match.
    const clearParam = window.setTimeout(() => {
      const next = new URLSearchParams(window.location.search)
      next.delete('focus')
      setParams(next, { replace: true })
    }, 8000)
    const clearHighlight = window.setTimeout(() => setActiveId(null), 8000)

    return () => {
      window.clearInterval(poll)
      window.clearTimeout(clearParam)
      window.clearTimeout(clearHighlight)
    }
  }, [focusId, setParams])

  return activeId
}

export function focusClass(activeId: string | null, id: string) {
  return activeId === id ? 'ring-2 ring-brand ring-offset-2' : ''
}
