import { InputHTMLAttributes, TextareaHTMLAttributes } from 'react'

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`input-field w-full ${props.className ?? ''}`} />
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`input-field w-full ${props.className ?? ''}`} />
}

export function Pill({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode
  tone?: string
}) {
  return (
    <span className="pill ui-badge inline-flex items-center px-3 py-1 text-xs font-medium" data-tone={tone === 'danger' ? 'error' : tone}>
      {children}
    </span>
  )
}
