import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { describe, expect, it } from 'vitest';

describe('Padrão do gasto variável manual do apê', () => {
  it('a migração nova põe o padrão em 0 sem editar a migração base', async () => {
    const sql = readFileSync('supabase/migrations/20261126000020_property_plan_variable_default.sql', 'utf8');
    expect(sql).toContain('ALTER TABLE public.property_plan ALTER COLUMN manual_variable_cents SET DEFAULT 0;');
    const db = new PGlite();
    // Same column as the base schema; the old default here is any non-zero number.
    await db.exec('CREATE TABLE public.property_plan (id int PRIMARY KEY, manual_variable_cents bigint NOT NULL DEFAULT 999 CHECK (manual_variable_cents >= 0));');
    await db.exec(sql);
    await db.exec('INSERT INTO public.property_plan (id) VALUES (1);');
    const { rows } = await db.query<{ manual_variable_cents: number }>('SELECT manual_variable_cents::int AS manual_variable_cents FROM public.property_plan');
    expect(rows).toEqual([{ manual_variable_cents: 0 }]);
    await db.close();
  }, 60000); // starting PGlite can take longer than 5s when the whole suite runs in parallel
});
