CREATE OR REPLACE FUNCTION public.import_household_backup(h uuid, payload jsonb, expected_revision text, confirmation text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp SET statement_timeout='30s' SET lock_timeout='5s' AS $fn$
DECLARE
actor uuid := auth.uid();
spec constant jsonb := public.backup_spec_v1();
allowed constant text[] := ARRAY['households','categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','financial_payments','works_progress','apartment_fund_entries','home_items'];
refs constant jsonb := '{"category_id":"categories","account_id":"accounts","card_id":"cards","plan_id":"plans","transaction_id":"transactions","commitment_id":"property_commitments","series_id":"property_series"}'::jsonb;
ids jsonb := '{}'::jsonb; prepared jsonb := '{}'::jsonb; counts jsonb := '{}'::jsonb;
before_rows jsonb; table_name text; r jsonb; mapped jsonb; f text; target text; id text;
a jsonb; contract_links jsonb; house jsonb; exists_data boolean := false; flag jsonb; member_count integer;
BEGIN
IF actor IS NULL OR NOT public.session_assurance_ok() OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'Somente a dona pode importar.' USING ERRCODE='42501'; END IF;
SELECT count(*) INTO member_count FROM public.household_members WHERE household_id=h;
IF member_count<>1 THEN RAISE EXCEPTION 'Importação só em casa com um único membro (versão 1).' USING ERRCODE='42501'; END IF;
IF payload IS NULL OR octet_length(payload::text)>5242880 OR NOT public.validate_backup_json(payload,spec) OR jsonb_array_length(payload->'data'->'households')<>1 THEN RAISE EXCEPTION 'Backup invalido ou maior que 5 MB.' USING ERRCODE='22023'; END IF;
FOREACH table_name IN ARRAY allowed LOOP
counts:=counts || jsonb_build_object(table_name,jsonb_array_length(payload->'data'->table_name));
FOR r IN SELECT value FROM jsonb_array_elements(payload->'data'->table_name) LOOP
FOREACH f IN ARRAY ARRAY['created_by','paid_by_user_id','owner_user_id'] LOOP
IF r ? f AND r->>f<>'eu' THEN RAISE EXCEPTION 'Backup com outro responsavel: importacao bloqueada na versao 1.' USING ERRCODE='22023'; END IF;
END LOOP;
IF r ? 'id' THEN
id:=r->>'id';
IF id !~ ('^' || table_name || '-[1-9][0-9]*$') OR ids ? id THEN RAISE EXCEPTION 'ID local invalido ou duplicado.' USING ERRCODE='22023'; END IF;
ids:=ids || jsonb_build_object(id,gen_random_uuid()::text);
END IF;
END LOOP;
END LOOP;
FOREACH table_name IN ARRAY allowed LOOP
CONTINUE WHEN table_name='households';
prepared:=prepared || jsonb_build_object(table_name,'[]'::jsonb);
FOR r IN SELECT value FROM jsonb_array_elements(payload->'data'->table_name) LOOP
mapped:=r || jsonb_build_object('household_id',h,'created_by',actor);
IF r ? 'id' THEN mapped:=jsonb_set(mapped,'{id}',ids->(r->>'id')); END IF;
FOREACH f IN ARRAY ARRAY['paid_by_user_id','owner_user_id'] LOOP
IF r ? f THEN mapped:=jsonb_set(mapped,ARRAY[f],to_jsonb(actor)); END IF;
END LOOP;
FOR f,target IN SELECT key,value#>>'{}' FROM jsonb_each(refs) LOOP
IF r ? f AND r->f<>'null'::jsonb THEN
id:=r->>f;
IF NOT (ids ? id) OR id !~ ('^' || target || '-[1-9][0-9]*$') THEN RAISE EXCEPTION 'Ligacao ausente ou incorreta.' USING ERRCODE='22023'; END IF;
mapped:=jsonb_set(mapped,ARRAY[f],ids->id);
END IF;
END LOOP;
IF table_name='transactions' AND (r->>'installment_no')::integer>(r->>'installment_total')::integer THEN RAISE EXCEPTION 'Parcela invalida.'; END IF;
IF table_name='financial_payments' AND num_nonnulls(r->>'transaction_id',r->>'commitment_id',r->>'series_id')<>1 THEN RAISE EXCEPTION 'Pagamento sem destino unico.'; END IF;
IF table_name IN ('plans','recurring_incomes') AND r->>'end_month' IS NOT NULL AND r->>'end_month'<r->>'start_month' THEN RAISE EXCEPTION 'Fim anterior ao inicio.'; END IF;
IF table_name='property_plan' THEN
a:=r->'assumptions'; contract_links:='{}'::jsonb;
IF (a->'contract'->>'down_now')::numeric>(a->'contract'->>'down_total')::numeric THEN RAISE EXCEPTION 'Entrada invalida.'; END IF;
FOR f,id IN SELECT key,value#>>'{}' FROM jsonb_each(coalesce(a->'contract_ids','{}'::jsonb)) LOOP
IF NOT (ids ? id) OR id !~ '^property_(commitments|series)-[1-9][0-9]*$' THEN RAISE EXCEPTION 'Ligacao do contrato ausente.'; END IF;
contract_links:=contract_links || jsonb_build_object(f,ids->id);
END LOOP;
IF a ? 'contract_ids' THEN a:=jsonb_set(a,'{contract_ids}',contract_links); END IF;
mapped:=jsonb_set(mapped,'{assumptions}',a);
END IF;
prepared:=jsonb_set(prepared,ARRAY[table_name],(prepared->table_name) || jsonb_build_array(mapped));
END LOOP;
END LOOP;
PERFORM pg_advisory_xact_lock(hashtextextended('casa-ape-import:' || h::text,0));
PERFORM 1 FROM public.households destination WHERE destination.id=h FOR UPDATE;
IF NOT FOUND THEN RAISE EXCEPTION 'Casa de destino invalida.' USING ERRCODE='42501'; END IF;
PERFORM 1 FROM public.household_members member WHERE member.household_id=h FOR UPDATE;
PERFORM 1 FROM public.categories WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.accounts WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.cards WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.plans WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.transactions WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.recurring_incomes WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.card_purchases WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.card_payment_plan WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.card_monthly_payments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_plan WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_commitments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_series WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.property_series_payments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.financial_payments WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.works_progress WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.apartment_fund_entries WHERE household_id=h FOR UPDATE;
PERFORM 1 FROM public.home_items WHERE household_id=h FOR UPDATE;
SELECT count(*) INTO member_count FROM public.household_members WHERE household_id=h;
IF member_count<>1 OR NOT EXISTS(SELECT 1 FROM public.household_members WHERE household_id=h AND user_id=actor AND role='owner') THEN RAISE EXCEPTION 'A casa mudou de membros. Abra a prévia novamente.' USING ERRCODE='40001'; END IF;
IF expected_revision IS NULL OR expected_revision<>public._household_revision(h) THEN RAISE EXCEPTION 'A casa mudou. Abra a previa novamente e baixe um backup atualizado.' USING ERRCODE='40001'; END IF;
before_rows:=public.read_household_backup(h);
FOREACH table_name IN ARRAY allowed LOOP
IF table_name<>'households' AND jsonb_array_length(before_rows->table_name)>0 THEN exists_data:=true; END IF;
END LOOP;
house:=before_rows->'households'->0;
exists_data:=exists_data OR coalesce((house->>'opening_balance_cents')::bigint,0)<>0 OR coalesce((house->>'home_list_saved_cents')::bigint,0)<>0;
IF exists_data AND confirmation IS DISTINCT FROM 'SUBSTITUIR' THEN RAISE EXCEPTION 'Digite SUBSTITUIR e salve o backup antes de continuar.' USING ERRCODE='22023'; END IF;
DELETE FROM public.financial_payments WHERE household_id=h;
DELETE FROM public.property_series_payments WHERE household_id=h;
DELETE FROM public.transactions WHERE household_id=h;
DELETE FROM public.recurring_incomes WHERE household_id=h;
DELETE FROM public.card_purchases WHERE household_id=h;
DELETE FROM public.card_monthly_payments WHERE household_id=h;
DELETE FROM public.card_payment_plan WHERE household_id=h;
DELETE FROM public.plans WHERE household_id=h;
DELETE FROM public.property_commitments WHERE household_id=h;
DELETE FROM public.property_series WHERE household_id=h;
DELETE FROM public.works_progress WHERE household_id=h;
DELETE FROM public.property_plan WHERE household_id=h;
DELETE FROM public.apartment_fund_entries WHERE household_id=h;
DELETE FROM public.home_items WHERE household_id=h;
DELETE FROM public.cards WHERE household_id=h;
DELETE FROM public.accounts WHERE household_id=h;
DELETE FROM public.categories WHERE household_id=h;
house:=payload->'data'->'households'->0;
UPDATE public.households destination SET name=house->>'name',opening_balance_cents=(house->>'opening_balance_cents')::bigint,home_list_saved_cents=(house->>'home_list_saved_cents')::bigint WHERE destination.id=h;
FOREACH table_name IN ARRAY ARRAY['categories','accounts','cards','plans','transactions','recurring_incomes','card_purchases','card_payment_plan','card_monthly_payments','property_plan','property_commitments','property_series','property_series_payments','works_progress','home_items','apartment_fund_entries','financial_payments'] LOOP
FOR mapped IN SELECT value FROM jsonb_array_elements(prepared->table_name) LOOP
IF table_name IN ('property_commitments','property_series') THEN mapped:=jsonb_set(mapped,'{paid}','false'::jsonb); END IF;
CASE table_name
WHEN 'categories' THEN
INSERT INTO public.categories(id,created_by,name,kind,monthly_cap_cents,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.kind,restored.monthly_cap_cents,restored.household_id FROM jsonb_populate_record(NULL::public.categories,mapped) AS restored;
WHEN 'accounts' THEN
INSERT INTO public.accounts(id,created_by,name,kind,due_day,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.kind,restored.due_day,restored.household_id FROM jsonb_populate_record(NULL::public.accounts,mapped) AS restored;
WHEN 'cards' THEN
INSERT INTO public.cards(id,created_by,name,due_day,closing_day,total_debt_cents,scope,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.due_day,restored.closing_day,restored.total_debt_cents,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.cards,mapped) AS restored;
WHEN 'plans' THEN
INSERT INTO public.plans(id,created_by,name,amount_cents,qty,category_id,owner_user_id,start_month,end_month,cut_candidate,cut_type,cut_decision,payment_method,scope,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.amount_cents,restored.qty,restored.category_id,restored.owner_user_id,restored.start_month,restored.end_month,restored.cut_candidate,restored.cut_type,restored.cut_decision,restored.payment_method,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.plans,mapped) AS restored;
WHEN 'transactions' THEN
INSERT INTO public.transactions(id,created_by,date,description,amount_cents,category_id,paid_by_user_id,account_id,card_id,scope,nature,installment_no,installment_total,plan_id,household_id)
SELECT restored.id,restored.created_by,restored.date,restored.description,restored.amount_cents,restored.category_id,restored.paid_by_user_id,restored.account_id,restored.card_id,restored.scope,restored.nature,restored.installment_no,restored.installment_total,restored.plan_id,restored.household_id FROM jsonb_populate_record(NULL::public.transactions,mapped) AS restored;
WHEN 'recurring_incomes' THEN
INSERT INTO public.recurring_incomes(id,created_by,description,category_id,amount_cents,scope,paid_by_user_id,start_month,end_month,household_id)
SELECT restored.id,restored.created_by,restored.description,restored.category_id,restored.amount_cents,restored.scope,restored.paid_by_user_id,restored.start_month,restored.end_month,restored.household_id FROM jsonb_populate_record(NULL::public.recurring_incomes,mapped) AS restored;
WHEN 'card_purchases' THEN
INSERT INTO public.card_purchases(id,created_by,description,card_id,category_id,total_cents,installments,first_month,scope,household_id)
SELECT restored.id,restored.created_by,restored.description,restored.card_id,restored.category_id,restored.total_cents,restored.installments,restored.first_month,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.card_purchases,mapped) AS restored;
WHEN 'card_payment_plan' THEN
INSERT INTO public.card_payment_plan(id,created_by,month,amount_cents,scope,household_id)
SELECT restored.id,restored.created_by,restored.month,restored.amount_cents,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.card_payment_plan,mapped) AS restored;
WHEN 'card_monthly_payments' THEN
INSERT INTO public.card_monthly_payments(id,created_by,card_id,month,amount_cents,scope,household_id)
SELECT restored.id,restored.created_by,restored.card_id,restored.month,restored.amount_cents,restored.scope,restored.household_id FROM jsonb_populate_record(NULL::public.card_monthly_payments,mapped) AS restored;
WHEN 'property_plan' THEN
INSERT INTO public.property_plan(created_by,manual_variable_cents,saved_today_cents,count_other_cards,count_card_payments,scenario,plan_start_month,assumptions,household_id)
SELECT restored.created_by,restored.manual_variable_cents,restored.saved_today_cents,restored.count_other_cards,restored.count_card_payments,restored.scenario,restored.plan_start_month,restored.assumptions,restored.household_id FROM jsonb_populate_record(NULL::public.property_plan,mapped) AS restored;
WHEN 'property_commitments' THEN
INSERT INTO public.property_commitments(id,created_by,name,amount_cents,original_date,scenario_date,paid,kind,counts_in_goal,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.amount_cents,restored.original_date,restored.scenario_date,restored.paid,restored.kind,restored.counts_in_goal,restored.household_id FROM jsonb_populate_record(NULL::public.property_commitments,mapped) AS restored;
WHEN 'property_series' THEN
INSERT INTO public.property_series(id,created_by,name,monthly_cents,qty,start_original,start_scenario,corrected,kind,counts_in_goal,paid,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.monthly_cents,restored.qty,restored.start_original,restored.start_scenario,restored.corrected,restored.kind,restored.counts_in_goal,restored.paid,restored.household_id FROM jsonb_populate_record(NULL::public.property_series,mapped) AS restored;
WHEN 'property_series_payments' THEN
INSERT INTO public.property_series_payments(created_by,series_id,month,paid,household_id)
SELECT restored.created_by,restored.series_id,restored.month,restored.paid,restored.household_id FROM jsonb_populate_record(NULL::public.property_series_payments,mapped) AS restored;
WHEN 'financial_payments' THEN
INSERT INTO public.financial_payments(id,created_by,transaction_id,commitment_id,series_id,installment_no,amount_cents,payment_date,household_id)
SELECT restored.id,restored.created_by,restored.transaction_id,restored.commitment_id,restored.series_id,restored.installment_no,restored.amount_cents,restored.payment_date,restored.household_id FROM jsonb_populate_record(NULL::public.financial_payments,mapped) AS restored;
WHEN 'works_progress' THEN
INSERT INTO public.works_progress(created_by,month,estimated_pct,measured_pct,household_id)
SELECT restored.created_by,restored.month,restored.estimated_pct,restored.measured_pct,restored.household_id FROM jsonb_populate_record(NULL::public.works_progress,mapped) AS restored;
WHEN 'apartment_fund_entries' THEN
INSERT INTO public.apartment_fund_entries(id,created_by,entry_date,kind,purpose,description,amount_cents,owner_user_id,household_id)
SELECT restored.id,restored.created_by,restored.entry_date,restored.kind,restored.purpose,restored.description,restored.amount_cents,restored.owner_user_id,restored.household_id FROM jsonb_populate_record(NULL::public.apartment_fund_entries,mapped) AS restored;
WHEN 'home_items' THEN
INSERT INTO public.home_items(id,created_by,name,category,priority,estimated_cents,have,bought,paid_cents,notes,link,store,quantity,household_id)
SELECT restored.id,restored.created_by,restored.name,restored.category,restored.priority,restored.estimated_cents,restored.have,restored.bought,restored.paid_cents,restored.notes,restored.link,restored.store,restored.quantity,restored.household_id FROM jsonb_populate_record(NULL::public.home_items,mapped) AS restored;
ELSE RAISE EXCEPTION 'Tipo de registro não permitido.' USING ERRCODE='22023';
END CASE;
END LOOP;
END LOOP;
FOREACH table_name IN ARRAY ARRAY['property_commitments','property_series'] LOOP
FOR flag IN SELECT value FROM jsonb_array_elements(prepared->table_name) LOOP
IF (flag->>'paid')::boolean THEN
CASE table_name
WHEN 'property_commitments' THEN UPDATE public.property_commitments SET paid=true WHERE id=(flag->>'id')::uuid AND household_id=h;
WHEN 'property_series' THEN UPDATE public.property_series SET paid=true WHERE id=(flag->>'id')::uuid AND household_id=h;
ELSE RAISE EXCEPTION 'Tipo de registro não permitido.' USING ERRCODE='22023';
END CASE;
END IF;
END LOOP;
END LOOP;
INSERT INTO public.audit_log(household_id,user_id,action,table_name,row_id,at,import_counts) VALUES(h,actor,'IMPORT_BACKUP','households',h::text,clock_timestamp(),counts);
RETURN jsonb_build_object('counts',counts);
END $fn$;
REVOKE EXECUTE ON FUNCTION public.import_household_backup(uuid,jsonb,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_household_backup(uuid,jsonb,text,text) TO authenticated;