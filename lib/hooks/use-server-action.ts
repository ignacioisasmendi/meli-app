'use client'

import { useCallback, useOptimistic, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

/** What every Server Action returns, plus whatever extra fields it carries. */
type Result = { ok: true } | { ok: false; error: string }

interface RunOptions<R> {
  /** Toast shown when the action succeeds. */
  success?: string | ((result: R) => string)
  onSuccess?: (result: R) => void
  onError?: () => void
}

/**
 * Runs a Server Action inside a transition and reports the outcome the same
 * way everywhere: a toast for success or for the action's own error, and a
 * generic one if the request itself fails. A thrown action would otherwise
 * escape to the route's error boundary and replace the whole page.
 */
export function useServerAction() {
  const tCommon = useTranslations('Common')
  const [isPending, startTransition] = useTransition()

  const run = useCallback(
    <R extends Result>(action: () => Promise<R>, options: RunOptions<R> = {}) => {
      startTransition(async () => {
        try {
          const result = await action()
          if (result.ok) {
            const { success } = options
            if (success) toast.success(typeof success === 'function' ? success(result) : success)
            options.onSuccess?.(result)
          } else {
            toast.error((result as { error: string }).error)
            options.onError?.()
          }
        } catch {
          toast.error(tCommon('somethingWentWrong'))
          options.onError?.()
        }
      })
    },
    [tCommon],
  )

  return { isPending, run }
}

/**
 * A value the server owns that the user can change in place (a status, a link).
 * The new value shows the moment it is picked; the action then runs in the
 * background. If it fails the value falls back to the server's on its own —
 * `useOptimistic` drops the guess when the transition ends — and the error is
 * toasted, so a failed save is never left looking saved.
 */
export function useOptimisticValue<T>(serverValue: T) {
  const tCommon = useTranslations('Common')
  const [value, setValue] = useOptimistic(serverValue)
  const [isPending, startTransition] = useTransition()

  const commit = useCallback(
    (next: T, action: () => Promise<Result>, success?: string) => {
      startTransition(async () => {
        setValue(next)
        try {
          const result = await action()
          if (result.ok) {
            if (success) toast.success(success)
          } else {
            toast.error(result.error)
          }
        } catch {
          toast.error(tCommon('somethingWentWrong'))
        }
      })
    },
    [setValue, tCommon],
  )

  return { value, isPending, commit }
}
