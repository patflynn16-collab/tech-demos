import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'solid' | 'soft' | 'terra' | 'ghost'
type Size = 'xs' | 'sm' | 'md'

const VARIANTS: Record<Variant, string> = {
  solid: 'bg-clay-900 text-sand hover:bg-clay-800',
  soft: 'border border-clay-900/15 bg-white/85 text-clay-900 backdrop-blur-sm hover:bg-white',
  terra: 'bg-terra text-sand hover:bg-terra-soft',
  ghost: 'text-clay-900 hover:bg-clay-900/10',
}

const SIZES: Record<Size, string> = {
  xs: 'h-7 px-2.5 text-[11px]',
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
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terra disabled:pointer-events-none disabled:opacity-50',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    />
  )
}
