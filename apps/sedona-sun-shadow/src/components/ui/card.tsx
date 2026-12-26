import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-clay-900/15 bg-white/88 text-clay-900 shadow-lg shadow-clay-950/15 backdrop-blur-md',
        className,
      )}
      {...props}
    />
  )
}
