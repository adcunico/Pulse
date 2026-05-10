import { cn } from '@/lib/utils'

type LabelProps = {
  children: React.ReactNode
  htmlFor?: string
  required?: boolean
  className?: string
}

export default function Label({ children, htmlFor, required = false, className }: LabelProps) {
  return (
    <label
      htmlFor={htmlFor}
      className={cn('text-[13px] font-medium text-text-primary', className)}
    >
      {children}
      {required && <span className="text-severity-critical ml-1">*</span>}
    </label>
  )
}
