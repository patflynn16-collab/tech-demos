import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-navy-900/15 bg-white/90 text-navy-900 shadow-lg shadow-navy-950/10 backdrop-blur-md',
        'dark:border-ivory/10 dark:bg-navy-900/90 dark:text-ivory dark:shadow-black/40',
        className,
      )}
      {...props}
    />
  )
}
