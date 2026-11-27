import type { ComponentProps } from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '../../lib/utils'

// Adapted from the shadcn/ui Button registry component to Kurio's visual identity.
const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f3c17c] disabled:cursor-not-allowed disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'rounded bg-[#d28a4c] px-5 py-3 text-[#140d0a] hover:bg-[#e8a665]',
        outline: 'rounded border border-[#d28a4c] bg-transparent px-5 py-3 text-[#f5f1eb] hover:bg-[#3f2319]',
      },
    },
    defaultVariants: { variant: 'default' },
  },
)

export function Button({ className, variant, type = 'button', ...props }: ComponentProps<'button'> & VariantProps<typeof buttonVariants>) {
  return <button data-slot="button" type={type} className={cn(buttonVariants({ variant }), className)} {...props} />
}
