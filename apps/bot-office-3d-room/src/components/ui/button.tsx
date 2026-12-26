import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'solid' | 'soft' | 'gold' | 'ghost'
type Size = 'sm' | 'md'

const VARIANTS: Record<Variant, string> = {
  solid: 'bg-navy-900 text-ivory hover:bg-navy-800 dark:bg-ivory dark:text-navy-900 dark:hover:bg-white',
  soft: 'border border-navy-900/15 bg-white/85 text-navy-900 backdrop-blur-sm hover:bg-white dark:border-ivory/15 dark:bg-navy-800/85 dark:text-ivory dark:hover:bg-navy-700',
  gold: 'bg-gold text-navy-950 hover:bg-gold-soft',
  ghost: 'text-navy-900 hover:bg-navy-900/10 dark:text-ivory dark:hover:bg-ivory/10',
}

const SIZES: Record<Size, string> = {
  sm: 'h-8 px-3 text-xs',
  md: 'h-9 px-4 text-sm',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: Size
}

export function Button({ variant = 'soft', size = 'md', className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full font-medium transition-colors select-none',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  )
}
