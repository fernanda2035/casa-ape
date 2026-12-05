import { money, monthLabel, monthOf, today } from '@/lib/casa-types';
import type { Phase } from '@/lib/apartment-contract';

export function ApartmentTimeline({ phases }: { phases: Phase[] }) {
  const now = monthOf(today());
  return <section className="panel @container mt-6 p-4 sm:p-5" aria-label="Linha do tempo do apê">
    <h2 className="panel-title">Linha do tempo</h2>
    <ol className="mt-4 grid grid-cols-1 gap-3 @min-[30rem]:grid-cols-2 @min-[56rem]:grid-cols-4">
      {phases.map((p, index) => {
        const current = now >= p.start && now <= p.end;
        const done = now > p.end;
        const at = current ? ((Number(now.slice(0, 4)) - Number(p.start.slice(0, 4))) * 12 + Number(now.slice(5, 7)) - Number(p.start.slice(5, 7)) + 0.5) / p.months : 0;
        const period = p.start === p.end ? monthLabel(p.start) : `${monthLabel(p.start)} – ${monthLabel(p.end)}`;
        return <li key={p.key} aria-current={current ? 'step' : undefined}
          className="relative grid min-w-0 grid-cols-[1.25rem_minmax(0,1fr)] gap-3 @min-[30rem]:block">
          {/* Mobile: vertical rail with a dot per phase */}
          <div className="relative flex justify-center @min-[30rem]:hidden" aria-hidden>
            {index < phases.length - 1 && <span className={`absolute top-5 -bottom-3 w-0.5 ${done ? 'bg-success' : 'bg-border'}`} />}
            <span className={`relative mt-1 size-4 rounded-full border-2 ${done ? 'border-success bg-success' : current ? 'border-primary bg-primary ring-4 ring-primary/20' : 'border-border bg-background'}`} />
          </div>
          <div className={`h-full min-w-0 rounded-lg border p-4 [overflow-wrap:anywhere] ${current ? 'border-primary bg-primary/10' : done ? 'opacity-60' : ''}`}>
            <div className="relative mb-3 hidden h-1.5 rounded-full bg-muted @min-[30rem]:block" aria-hidden><div className={`h-full rounded-full ${done ? 'bg-success' : current ? 'bg-primary' : ''}`} style={{ width: done ? '100%' : current ? `${at * 100}%` : 0 }} />{current && <span className="absolute -top-1 size-3.5 -translate-x-1/2 rounded-full border-2 border-background bg-primary" style={{ left: `${at * 100}%` }} />}</div>
            <div>
              <div className="min-w-0">
                <p className="text-base font-semibold">{p.label}</p>
                <p className="text-xs text-muted-foreground">{p.detail}</p>
              </div>
              <p className="mt-3 font-display text-lg font-semibold tabular-nums">{money(p.typical)}<span className="block text-xs font-normal text-muted-foreground">{p.key === 'chaves' ? 'no mês' : '/mês típico'}</span></p>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{period}{p.key === 'pos' ? ' (2 primeiros anos)' : ''}{p.months > 1 ? ` · ${p.months} meses` : ''}</p>
            {current && <><p className="mt-2 inline-block rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">Você está aqui · {monthLabel(now)}</p>
              <div className="mt-2 h-1.5 rounded-full bg-muted @min-[30rem]:hidden" role="progressbar" aria-label={`Andamento da fase ${p.label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(at * 100)}><div className="h-full rounded-full bg-primary" style={{ width: `${at * 100}%` }} /></div></>}
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
