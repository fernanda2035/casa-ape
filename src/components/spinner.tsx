import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Loading indicator that screen readers announce: role="status" plus a hidden text. */
export function Spinner({ label = 'Carregando…', className }: { label?: string; className?: string }) {
  return <span role="status" className="inline-flex items-center"><LoaderCircle aria-hidden="true" className={cn('animate-spin', className)} /><span className="sr-only">{label}</span></span>;
}
