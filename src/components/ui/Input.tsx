import { cn } from '@/lib/utils'

type InputProps = {
  label?: string
  error?: string
  placeholder?: string
  value?: string
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void
  type?: string
  disabled?: boolean
  className?: string
  id?: string
}

export default function Input({
  label,
  error,
  placeholder,
  value,
  onChange,
  type = 'text',
  disabled = false,
  className,
  id,
}: InputProps) {
  const inputId = id ?? label?.toLowerCase().replace(/\s+/g, '-')

  return (
    <div className="flex flex-col gap-1">
      {label && (
        <label htmlFor={inputId} className="text-[13px] font-medium text-text-primary">
          {label}
        </label>
      )}
      <input
        id={inputId}
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        disabled={disabled}
        className={cn(
          'w-full px-3 py-2 rounded-md bg-surface border text-text-primary text-sm',
          'placeholder:text-text-muted transition-colors outline-none',
          'focus:border-primary',
          error ? 'border-severity-critical' : 'border-border',
          disabled && 'opacity-50 cursor-not-allowed',
          className
        )}
      />
      {error && (
        <p className="text-[12px] text-severity-critical">{error}</p>
      )}
    </div>
  )
}
