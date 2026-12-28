import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

/** The one busy indicator, so every pending control spins the same way. */
function Spinner({ className, ...props }: React.ComponentProps<typeof Loader2>) {
  return (
    <Loader2
      data-slot="spinner"
      aria-hidden
      className={cn('size-4 animate-spin', className)}
      {...props}
    />
  )
}

export { Spinner }
