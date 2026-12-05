import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money, monthLabel } from '@/lib/casa-types';

export type Milestone = { month: string; label: string };

export function ForecastChart({ rows, milestones }: { rows: { month: string; cumulative: number }[]; milestones: Milestone[] }) {
  const data = rows.map((row) => ({ month: row.month.slice(0, 7), acumulado: row.cumulative / 100, negativo: Math.min(0, row.cumulative) / 100 }));
  const months = new Set(data.map((d) => d.month));
  const marks = new Map<string, string[]>();
  for (const m of milestones) if (months.has(m.month)) marks.set(m.month, [...new Set([...(marks.get(m.month) ?? []), m.label])]);
  return <div className="min-w-0">
    <div className="h-80 w-full min-w-0" role="img" aria-label="Gráfico do saldo acumulado mês a mês">
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m)} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} minTickGap={36} interval="preserveStartEnd" tickMargin={10} />
        <YAxis tickFormatter={(v: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact', style: 'currency', currency: 'BRL' }).format(v)} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} width={80} tickMargin={8} />
        <Tooltip content={({ active, payload, label }) => {
          const value = payload?.find((item) => item.dataKey === 'acumulado')?.value;
          if (!active || value === undefined) return null;
          const month = String(label);
          return <div className="max-w-52 rounded-md border bg-popover p-3 text-sm text-popover-foreground shadow-md [overflow-wrap:anywhere]">
            <p className="font-medium">{monthLabel(month)}</p>
            <p className="mt-1">Acumulado: {money(Math.round(Number(value) * 100))}</p>
            {marks.has(month) && <p className="mt-1 text-xs text-muted-foreground">{marks.get(month)?.join(' · ')}</p>}
          </div>;
        }} />
        <Area type="monotone" dataKey="negativo" stroke="none" fill="var(--destructive)" fillOpacity={0.25} isAnimationActive={false} tooltipType="none" />
        <ReferenceLine y={0} stroke="var(--foreground)" strokeOpacity={0.5} />
        {[...marks].map(([month]) => <ReferenceLine key={month} x={month} stroke="var(--primary)" strokeDasharray="4 3" />)}
        <Line type="monotone" dataKey="acumulado" stroke="var(--primary)" strokeWidth={2} dot={false} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>
    </div>
    {marks.size > 0 && <ul aria-label="Marcos do apê no gráfico" className="mt-3 grid min-w-0 gap-2 border-t pt-3 text-xs text-muted-foreground sm:grid-cols-2">
      {[...marks].sort(([a], [b]) => a.localeCompare(b)).map(([month, labels]) => <li key={month} className="grid min-w-0 grid-cols-[1rem_minmax(0,1fr)] items-start gap-2">
        <span className="mt-2 w-4 border-t-2 border-dashed border-primary" aria-hidden="true" />
        <span className="min-w-0 break-words"><span className="font-medium text-foreground">{monthLabel(month)}</span> · {labels.join(' · ')}</span>
      </li>)}
    </ul>}
  </div>;
}
