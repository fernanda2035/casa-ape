-- ═══════════════════════════════════════════════════════════════════
-- SEED DE EXEMPLO — popula o banco local por código.
--
-- Como usar:
--   1. Copie este arquivo para supabase/seed.sql (o seed.sql fica FORA do Git,
--      porque vai ter seus dados reais).
--   2. Edite os valores abaixo.
--   3. Rode:  npm run db:reset
--      (APAGA o banco local, recria tudo e roda este seed; exporte o backup antes).
--
-- Os valores abaixo são fictícios. O seed.sql não vai para o Git.
--
-- Valores em centavos: R$ 1.234,56 = 123456.
-- Meses sempre no dia 1: '2026-12-01'.
-- ═══════════════════════════════════════════════════════════════════

DO $$
DECLARE
  -- ── Sua conta (login no app) ──
  eu        uuid := '00000000-0000-4000-8000-000000000001';
  email     text := 'voce@exemplo.com';
  senha     text := 'troque-esta-senha';
  nome      text := 'Seu nome';
  casa      uuid := '00000000-0000-4000-8000-0000000000aa';
  nome_casa text := 'Minha casa';
  pronome   text := 'neutro';  -- 'feminino', 'masculino' ou 'neutro'
  ape       uuid := '00000000-0000-4000-8000-0000000000bb';
  nome_ape  text := 'Meu apê';
  c         uuid;  -- auxiliar
  plano     uuid;
  i         int;
BEGIN
  -- ── Usuário (cria login com e-mail e senha) ──
  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, recovery_token, email_change, email_change_token_new)
  VALUES ('00000000-0000-0000-0000-000000000000', eu, 'authenticated', 'authenticated', email,
          extensions.crypt(senha, extensions.gen_salt('bf')), now(),
          '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', nome), now(), now(), '', '', '', '');
  INSERT INTO auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), eu, eu::text, jsonb_build_object('sub', eu::text, 'email', email), 'email', now(), now(), now());
  -- O perfil é criado pelo gatilho do login; aqui só escolhemos o pronome.
  UPDATE public.profiles SET pronoun = pronome WHERE id = eu;

  -- ── Casa (house_enabled/apartment_enabled ligam as áreas Casa e Apê) ──
  INSERT INTO public.households (id, name, created_by, opening_balance_cents, house_enabled, apartment_enabled)
  VALUES (casa, nome_casa, eu, 0, true, true);
  INSERT INTO public.household_members (household_id, user_id, role) VALUES (casa, eu, 'owner');

  -- ── Categorias (kind: 'expense' = despesa, 'income' = receita) ──
  INSERT INTO public.categories (household_id, name, kind, monthly_cap_cents, created_by) VALUES
    (casa, 'Mercado',     'expense', 120000, eu),
    (casa, 'Transporte',  'expense', NULL,   eu),
    (casa, 'Moradia',     'expense', NULL,   eu),
    (casa, 'Eletro',      'expense', NULL,   eu),
    (casa, 'Salário',     'income',  NULL,   eu);

  -- ── Contas e cartões ──
  INSERT INTO public.accounts (household_id, name, kind, created_by) VALUES (casa, 'Conta corrente', 'bank', eu);
  INSERT INTO public.cards (household_id, name, due_day, closing_day, scope, created_by) VALUES (casa, 'Cartão exemplo', 10, 3, 'personal', eu);

  -- ── Lançamentos avulsos ──
  -- scope: 'house' (casa) ou 'personal'; nature: 'fixed', 'variable'
  INSERT INTO public.transactions (household_id, date, description, amount_cents, category_id, paid_by_user_id, scope, nature, created_by)
  SELECT casa, v.date::date, v.descr, v.cents, cat.id, eu, v.scope, v.nature, eu
  FROM (VALUES
    ('2026-12-01', 'Salário dezembro', 650000, 'Salário',    'personal', 'fixed'),
    ('2026-12-05', 'Aluguel',          180000, 'Moradia',    'house',    'fixed'),
    ('2026-12-06', 'Mercado Extra',     35420, 'Mercado',    'house',    'variable'),
    ('2026-12-07', 'Uber',               2390, 'Transporte', 'personal', 'variable')
  ) AS v(date, descr, cents, categoria, scope, nature)
  JOIN public.categories cat ON cat.household_id = casa AND cat.name = v.categoria;

  -- ── Compra parcelada (um plano + uma transação por parcela) ──
  SELECT id INTO c FROM public.categories WHERE household_id = casa AND name = 'Eletro';
  INSERT INTO public.plans (household_id, name, amount_cents, qty, category_id, owner_user_id, start_month, end_month, payment_method, scope, created_by)
  VALUES (casa, 'Geladeira', 45000, 10, c, eu, '2026-12-01', '2027-09-01', 'card_in_bill', 'house', eu) RETURNING id INTO plano;
  FOR i IN 1..10 LOOP
    INSERT INTO public.transactions (household_id, date, description, amount_cents, category_id, paid_by_user_id, card_id, scope, nature, installment_no, installment_total, plan_id, created_by)
    VALUES (casa, public.month_with_day(('2026-12-01'::date + make_interval(months => i - 1))::date, 10), 'Geladeira', 45000, c, eu,
            (SELECT id FROM public.cards WHERE household_id = casa LIMIT 1), 'house', 'installment', i, 10, plano, eu);
  END LOOP;

  -- ── Receita recorrente (repete todo mês a partir do início) ──
  INSERT INTO public.recurring_incomes (household_id, description, category_id, amount_cents, scope, paid_by_user_id, start_month, created_by)
  SELECT casa, 'Salário', id, 650000, 'personal', eu, '2027-01-01', eu FROM public.categories WHERE household_id = casa AND name = 'Salário';

  -- ── Lista da casa ──
  INSERT INTO public.home_items (household_id, name, category, priority, estimated_cents, link, created_by) VALUES
    (casa, 'Sofá', 'Sala', 1, 250000, 'https://exemplo.com/sofa', eu),
    (casa, 'Panelas', 'Cozinha', 2, 40000, NULL, eu);

  -- ── Apê (o contrato completo é mais fácil de preencher pela tela Apê) ──
  -- Cada planejamento de apê é uma linha em apartments; dá para ter vários na mesma casa.
  INSERT INTO public.apartments (id, household_id, name, created_by) VALUES (ape, casa, nome_ape, eu);
  INSERT INTO public.property_plan (household_id, apartment_id, saved_today_cents, created_by) VALUES (casa, ape, 1000000, eu);
END $$;
