import type { ReactNode } from 'react'

type WorkspaceHeaderProps = {
  title: string
  description: ReactNode
  actions?: ReactNode
}

/** Use as the first child of a dashboard-page. Content starts on the same grid on every screen. */
export function WorkspaceHeader({ title, description, actions }: WorkspaceHeaderProps) {
  return (
    <header className="workspace-header">
      <div className="workspace-heading">
        <h1>{title}</h1>
        <div className="workspace-description">{description}</div>
      </div>
      {actions && <div className="workspace-actions screen-only">{actions}</div>}
    </header>
  )
}
