import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { asPronoun, byPronoun, pronouns, roleLabel } from '@/lib/people';
import { exportBackup } from '@/lib/backup';
import { apartmentScopedTables, backupTablesV1, otherResponsibleCount, parseBackup, type Backup } from '@/lib/backup-schema';
import { backupFixture, partnerUser, sourceHouse, sourceUser } from './backup-fixture';

describe('Pronome', () => {
  it('byPronoun escolhe a forma da pessoa e cai no neutro quando não há preferência válida', () => {
    const words = { feminino: 'convidada', masculino: 'convidado', neutro: 'pessoa convidada' };
    expect(byPronoun('feminino', words)).toBe('convidada');
    expect(byPronoun('masculino', words)).toBe('convidado');
    expect(byPronoun('neutro', words)).toBe('pessoa convidada');
    expect(byPronoun(undefined, words)).toBe('pessoa convidada');
    expect(byPronoun('outro', words)).toBe('pessoa convidada');
    expect(asPronoun(null)).toBe('neutro');
    expect(pronouns).toEqual(['feminino', 'masculino', 'neutro']);
  });
  it('a migração cria a coluna com padrão neutro, só três valores e libera leitura e edição pela própria pessoa', () => {
    const sql = readFileSync('supabase/migrations/20261126000019_neutral_language_pronoun.sql', 'utf8');
    expect(sql).toContain("ADD COLUMN pronoun text NOT NULL DEFAULT 'neutro' CHECK (pronoun IN ('feminino', 'masculino', 'neutro'))");
    expect(sql).toContain('GRANT SELECT (pronoun), UPDATE (pronoun) ON public.profiles TO authenticated');
  });
  it('cadastro pergunta o nome e o pronome (padrão neutro), e o Perfil permite editar', () => {
    const auth = readFileSync('src/routes/auth.tsx', 'utf8');
    expect(auth).toContain('Qual nome devemos usar?');
    expect(auth).toContain('Como prefere que a gente se refira a você?');
    expect(auth).toContain("useState<Pronoun>('neutro')");
    expect(auth).not.toContain('chamada(o)');
    const profile = readFileSync('src/routes/_authenticated/_app/casa.tsx', 'utf8');
    expect(profile).toContain('Como prefere que a gente se refira a você?');
    expect(profile).toContain('update({ full_name: name.trim(), pronoun })');
  });
});

describe('Papéis', () => {
  it('mostra nomes neutros sem mudar os valores do banco', () => {
    expect(roleLabel('owner')).toBe('Responsável pela casa');
    expect(roleLabel('partner')).toBe('Membro');
  });
});

describe('Backup: pessoa:N na versão 2, parceiro:N ainda lido na versão 1', () => {
  const twoPeople = () => {
    const s = backupFixture();
    const tx = s.transactions[0]!;
    s.household_members.push({ household_id: sourceHouse, user_id: partnerUser, role: 'partner', left_at: null });
    s.transactions = [{ ...tx, scope: 'house', paid_by_user_id: partnerUser }, ...s.transactions.slice(1)];
    return s;
  };
  it('exporta outra pessoa como pessoa:1', () => {
    const backup = exportBackup(twoPeople(), sourceHouse, sourceUser, '2026-12-05T20:20:00.000Z');
    expect(backup.data.transactions[0]?.['paid_by_user_id']).toBe('pessoa:1');
    expect(JSON.stringify(backup)).not.toContain('parceiro');
  });
  it('arquivo v1 com parceiro:1 continua sendo lido e vira pessoa:1 (a importação segue bloqueada)', () => {
    const v2 = exportBackup(twoPeople(), sourceHouse, sourceUser, '2026-12-05T20:20:00.000Z');
    const data = Object.fromEntries(backupTablesV1.map((t) => [t, v2.data[t].map((row) => {
      const { apartment_id: _ignored, ...rest } = row;
      const copy = (apartmentScopedTables as readonly string[]).includes(t) ? rest : { ...row };
      if (copy['paid_by_user_id'] === 'pessoa:1') copy['paid_by_user_id'] = 'parceiro:1';
      return copy;
    })]));
    const read: Backup = parseBackup({ app: 'casa-ape', schema_version: 1, exported_at: v2.exported_at, data });
    expect(read.data.transactions[0]?.['paid_by_user_id']).toBe('pessoa:1');
    expect(otherResponsibleCount(read)).toBe(1);
  });
  it('versão 2 não aceita mais parceiro:N', () => {
    const backup = exportBackup(backupFixture(), sourceHouse, sourceUser, '2026-12-05T20:20:00.000Z');
    backup.data.transactions[0]!['paid_by_user_id'] = 'parceiro:1';
    expect(() => parseBackup(backup)).toThrow();
  });
});

/** Every .ts/.tsx file under a folder. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : []; });
}
describe('Textos neutros nas telas e mensagens', () => {
  const screens = [...files('src/routes'), ...files('src/components'), ...files('src/lib')].map((path) => [path, readFileSync(path, 'utf8')] as const);
  it.each(['dona', 'Dona', 'parceiro', 'Parceiro', 'parceira', 'casal', 'vocês', 'Nosso apê', 'Nossa casa', 'Conquista compartilhada', 'Guardei dinheiro', 'Gastei com o apê', 'Paguei', 'Quanto vocês', 'Comprei', 'Já comprei', 'Quanto paguei', 'o que eu quero', 'Heart'])('nenhum texto usa "%s"', (word) => {
    // The only exception: reading version 1 backups, whose files label other people parceiro:N.
    const found = screens.filter(([path, text]) => text.includes(word) && !(path.endsWith('backup-schema.ts') && /parceiro/i.test(word))).map(([path]) => path);
    expect(found).toEqual([]);
  });
  it('títulos e chamadas novas', () => {
    const all = screens.map(([, text]) => text).join('\n');
    for (const phrase of ['Finanças da casa', 'Finanças da casa, sem complicar', 'Um plano para toda a casa', 'Privacidade para cada pessoa', 'Seu futuro, com clareza', 'O mês da casa', 'das outras pessoas da casa', 'Minha renda + receitas da casa', "'Minha casa'", 'O apê', 'Rumo às chaves', 'Todos da casa', '>Depósito<', '>Gasto com o apê<', 'Quanto havia em conta', 'Entre ou crie sua conta para usar o código de convite', 'Link do produto', 'Valor pago (R$)', 'Ver produto', '<Users className=']) {
      expect(all, phrase).toContain(phrase);
    }
  });
});

describe('Investimentos: textos novos neutros', () => {
  const paths = ['supabase/migrations/20261126000023_investment_returns.sql', 'src/lib/investment-projection.ts', 'src/components/market-rates-card.tsx', 'src/components/emergency-reserve-card.tsx', 'src/components/investment-project-form.tsx', 'src/components/projection-chart.tsx', 'src/routes/_authenticated/_app/investimentos.$id.tsx', 'src/routes/_authenticated/_app/projetos.tsx'];
  const text = paths.map((path) => readFileSync(path, 'utf8')).join('\n');
  it.each(['dona', 'Dona', 'dono', 'parceir', 'casal', 'vocês', 'sua esposa', 'seu marido'])('nenhum texto novo usa "%s"', (word) => {
    expect(text).not.toContain(word);
  });
  it('os textos pedidos estão nas telas', () => {
    for (const phrase of ['Taxas de referência', 'Confira as taxas atuais no site do seu banco ou do Banco Central', 'Atualizado em', 'Também lançar no meu Pessoal', 'Reserva de emergência', 'Quantos meses de gastos?', 'Média de gastos', 'Criar minha reserva', 'Reserva costuma ficar onde dá para sacar no mesmo dia.', 'não atinge no período', 'O IOF']) {
      expect(text, phrase).toContain(phrase);
    }
  });
});
