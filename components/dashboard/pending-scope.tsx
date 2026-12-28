'use client'

import { createContext, useContext, useTransition, type TransitionStartFunction } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'

/*
 * Filters and searches that live in the URL re-render the same page. Next keeps
 * the current results on screen until the new ones are ready (no skeleton, no
 * lost input focus) — which, unaided, looks like nothing happened. A scope
 * shares one transition between the controls that change the URL and the
 * results they affect, so the results can visibly go stale while they reload.
 */

interface Scope {
  isPending: boolean
  startTransition: TransitionStartFunction
}

const PendingScopeContext = createContext<Scope | null>(null)

export function PendingScope({ children }: { children: React.ReactNode }) {
  const [isPending, startTransition] = useTransition()
  return (
    <PendingScopeContext.Provider value={{ isPending, startTransition }}>
      {children}
    </PendingScopeContext.Provider>
  )
}

/** The surrounding scope's transition, or a private one outside any scope. */
export function usePendingScope(): Scope {
  const scope = useContext(PendingScopeContext)
  const [isPending, startTransition] = useTransition()
  return scope ?? { isPending, startTransition }
}

/** Results that dim (and are marked busy) while the scope reloads them. */
export function PendingContent({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const { isPending } = usePendingScope()
  return (
    <div
      aria-busy={isPending || undefined}
      className={cn(
        'transition-opacity duration-200',
        // Only after a beat, so a fast reload doesn't blink.
        isPending && 'pointer-events-none opacity-60 [transition-delay:150ms]',
        className,
      )}
    >
      {children}
    </div>
  )
}

/**
 * A link that changes this page's filters, navigating inside the scope so the
 * results dim while they reload. Modified clicks (new tab etc.) behave as a
 * normal link.
 */
export function ScopedLink({
  href,
  className,
  children,
}: {
  href: string
  className?: string
  children: React.ReactNode
}) {
  const router = useRouter()
  const { startTransition } = usePendingScope()
  return (
    <Link
      href={href}
      className={className}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        startTransition(() => router.push(href))
      }}
    >
      {children}
    </Link>
  )
}
