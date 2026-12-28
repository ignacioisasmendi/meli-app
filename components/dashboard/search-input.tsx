'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams, usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { usePendingScope } from '@/components/dashboard/pending-scope'

/** Long enough to skip the keystrokes in between, short enough to feel live. */
const DEBOUNCE_MS = 300

/**
 * Search box backed by `?q=`. Typing updates the box at once; the URL (and so
 * the server query) only follows once the user pauses, rather than on every
 * keystroke. The icon turns into a spinner from the first keystroke until the
 * results are in, and inside a `PendingScope` the results dim meanwhile.
 */
export function SearchInput({ placeholder }: { placeholder?: string }) {
  const t = useTranslations('Common')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { isPending, startTransition } = usePendingScope()
  const [value, setValue] = useState(searchParams.get('q') ?? '')
  const [waiting, setWaiting] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  function apply(next: string) {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setWaiting(false)
    // Read the live URL, not the params captured when the timer was set.
    const params = new URLSearchParams(window.location.search)
    if ((params.get('q') ?? '') === next) return
    if (next) params.set('q', next)
    else params.delete('q')
    const query = params.toString()
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname))
  }

  function onChange(next: string) {
    setValue(next)
    setWaiting(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => apply(next.trim()), DEBOUNCE_MS)
  }

  const busy = waiting || isPending

  return (
    <div className="relative w-full max-w-xs">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground">
        {busy ? <Spinner /> : <Search className="size-4" />}
      </span>
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') apply(value.trim())
        }}
        placeholder={placeholder ?? t('search')}
        aria-busy={busy || undefined}
        className="pl-9"
      />
      <span className="sr-only" aria-live="polite">
        {isPending ? t('searching') : ''}
      </span>
    </div>
  )
}
