import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money, monthLabel } from '@/lib/casa-types';
import type { ProjectionRow } from '@/lib/investment-projection';

/** Simple line chart of the projected gross and net balance; the table next to it has the same values. */
export function ProjectionChart({ rows }: { rows: ProjectionRow[] }) {
  const data = rows.map((r) => ({ month: r.date.slice(0, 7), bruto: r.gross / 100, liquido: r.net / 100 }));
  return <div className="h-64 w-full min-w-0" role="img" aria-label="Gráfico do saldo projetado, bruto e líquido, mês a mês">
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 12, right: 12, left: 0, bottom: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m)} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} minTickGap={36} interval="preserveStartEnd" tickMargin={10} />
        <YAxis tickFormatter={(v: number) => new Intl.NumberFormat('pt-BR', { notation: 'compact', style: 'currency', currency: 'BRL' }).format(v)} tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} width={80} tickMargin={8} />
        <Tooltip formatter={(value, name) => [money(Number(value) * 100), name === 'bruto' ? 'Saldo bruto' : 'Saldo líquido']} labelFormatter={(m) => monthLabel(String(m))} />
        <Legend formatter={(name) => (name === 'bruto' ? 'Saldo bruto' : 'Saldo líquido')} />
        <Line type="monotone" dataKey="bruto" stroke="var(--primary)" strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line type="monotone" dataKey="liquido" stroke="var(--success)" strokeWidth={2} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  </div>;
}
