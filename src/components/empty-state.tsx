import type { LucideIcon } from 'lucide-react';

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="flex flex-col items-center px-6 py-12 text-center">
    <div className="empty-icon"><Icon className="size-5" aria-hidden="true" /></div>
    <h3 className="mt-4 text-base font-semibold">{title}</h3>
    {description && <p className="mt-2 max-w-sm text-sm leading-6 text-muted-foreground">{description}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>;
}
