## Infraestrutura

- Banco, login (com autenticador TOTP opcional) e arquivos rodam no Supabase local (Docker): `npm run db:start` sobe, `npm run db:stop` desliga. Nenhum serviço externo é necessário.
- Mudanças de banco: crie um arquivo NOVO em `supabase/migrations/`, com número maior que o último (nunca edite migrações já aplicadas), e teste com `npm run db:reset`. Atenção: `db:reset` apaga os dados locais.
- `src/integrations/supabase/types.ts` é gerado: regenere com `npm run db:types`.
- Dados reais para popular o banco ficam em `supabase/seed.sql` (fora do Git). O modelo é `supabase/seed.example.sql`.
- Segredos ficam em `.env` (fora do Git). Só chaves `VITE_*` públicas podem ir ao navegador; no navegador não existe `process.env`.
- Use npm (não bun, pnpm nem yarn). Antes de entregar: `npm run typecheck`, `npm test` e `npm run lint`. Nunca rode `npm audit fix --force`.

## Regras gerais

- Linguagem neutra em todos os textos: o app é para quem mora sozinho, em casal ou dividindo a casa. Papéis: "pessoa responsável pela casa" (owner) e "membro" (partner); use `roleLabel()` e `byPronoun()` de `src/lib/people.ts`. Nunca "dona", "parceiro" ou "casal".
- Nunca coloque valores reais (salários, contratos, saldos), nomes de pessoas reais ou dados de conta em código, testes ou documentação. Use exemplos fictícios e redondos (por exemplo 1.234,56 e 5.000,00).
- `monthlyLedger` (`src/lib/monthly-ledger.ts`) é a única fonte de saldo mensal e acumulado; nenhuma tela calcula saldo por conta própria.

## Regras do app

- O autenticador é opcional e se ativa em Perfil e casa; só fatores verificados exigem o desafio, conferidos pelo predicado compartilhado do cliente e pela função de garantia no banco. Assim quem usa só senha continua entrando, sem contornar um segundo fator ativado.
- O Snapshot vem da lista explícita `dataTables`, não de todas as tabelas públicas; tabelas de auditoria e de convites não fazem parte do snapshot financeiro.
- Parâmetros de pagamento que podem ser nulos nas RPCs usam valor padrão no SQL e chaves omitidas no cliente; os tipos gerados das RPCs não representam argumentos nulos.
- Todo destino de navegação é uma rota de arquivo real do TanStack; perfil/segurança e as telas de lançamento ficam dentro do layout protegido do app.
- Preço do apê, descontos e data das chaves ficam em `property_plan.assumptions`, e os cronogramas de pagamento nos `commitments`/`series` existentes; isso mantém a regra de que só a pessoa responsável escreve neles.
- Receitas são lançamentos (transactions) ligados a categorias de receita; resumos mensais e previsões usam a mesma fonte.
- No navegador fica só a última tela aberta, de uma lista permitida e por pessoa; os valores financeiros só existem nas leituras e escritas autenticadas do Supabase. O mesmo vale para o último planejamento de apê visto (`casa-apartment:<pessoa>`, só o id).
- Pagamentos parciais ficam no registro autenticado `financial_payments` e são descontados das obrigações; o dinheiro conta na data do pagamento, para não contar duas vezes.
- Cronogramas de planos são editados de uma vez pela RPC (invoker), preservando parcelas passadas ou pagas; números de parcela estáveis mantêm os pagamentos do apê ligados quando as datas mudam.
- A sugestão de categoria de despesa é local, a partir dos lançamentos anteriores da própria casa; sem IA ou serviço externo, e a sugestão nunca cria categoria.
- Códigos de convite da casa são curtos, guardados com hash, de uso único e valem 7 dias (e-mail "*"); por decisão de produto, a casa não tem limite de pessoas.
- No navegador fica só o último e-mail usado no login (`casa-last-email`), por conveniência; nunca senhas ou dados financeiros.
- Cada planejamento de apê (linha de `apartments`) tem o próprio contrato em `property_plan.assumptions.contract` (uma linha de `property_plan` por `apartment_id`; campos espelham a aba Premissas). Salvar passa pela RPC `save_contract` (uma transação), que refaz commitments/series pelos `contract_ids` estáveis (partes fixas pelo nome, intermediárias e extras pelo próprio id) e nunca apaga itens com pagamento; os centavos que sobram do restante da entrada vão na última parcela. Juros de obra e parcelas da Caixa são calculados no fluxo, não gravados.
- Uma casa pode ter vários planejamentos de apê (`apartments`). `property_plan`, `property_commitments`, `property_series`, `property_series_payments`, `works_progress` e `apartment_fund_entries` têm `apartment_id` com chave estrangeira composta (`household_id`, `apartment_id`) e ON DELETE CASCADE; membros leem, só a pessoa responsável cria, renomeia, arquiva ou exclui planejamentos. `/ape` aceita `?apto=<id>`; sem ele, abre o último visto ativo e, se não houver, o primeiro.
- Excluir um planejamento só pela RPC `delete_apartment` (o DELETE direto em `apartments` é revogado): com `financial_payments` ligados às parcelas dele ou movimentos na caixinha, ela recusa com "Este planejamento tem pagamentos registrados. Arquive em vez de excluir.". Arquivar grava `apartments.archived_at`: o planejamento some do seletor (`householdApartments`), aparece em Projetos com "Restaurar" (`archivedApartments`), e `forApartment` mantém os pagamentos dele, porque esse dinheiro já saiu e continua no saldo. O backup não leva `archived_at`: importado, o planejamento volta ativo.
- O backup portátil é `schema_version` 2 (`apartments` mais `apartment_id`). Arquivos da versão 1 continuam aceitos: o Zod e o importador SQL os transformam em um apê, "Meu apê", com todas as linhas do apê.
- "Lembrar de mim" guarda só a escolha manter/esquecer (`casa-remember-me`) e uma marca no sessionStorage (`casa-session-alive`); desligado, o app sai da conta numa nova sessão do navegador. Nunca guarde senhas.
- Receitas recorrentes ficam em `recurring_incomes` (o primeiro mês é gravado como lançamento real pela RPC idempotente `create_income`); lançamentos apontam para a recorrência por `transactions.recurring_income_id`, e a previsão projeta a recorrência só nos meses seguintes sem lançamento ligado, para não contar duas vezes.
- `households.opening_balance_cents` (editado pela pessoa responsável em Perfil e casa) é o ponto de partida de todo saldo acumulado, via `openingBalance()`.
- Saldos mensais e acumulados vêm só de `monthlyLedger` para Início, Apê e Previsão; mês negativo = resultado do próprio mês < 0, contado até `ledgerEnd()` (hoje + 5 anos, ou o último item agendado se for depois), para todas as telas concordarem. Receitas e despesas contam as linhas da casa mais as da própria pessoa (`paid_by_user_id`); pagamentos de lançamentos que a pessoa não vê são ignorados. Conta só o planejamento de apê escolhido: o contexto do app limita o snapshot com `forApartment`.
- Datas completas aparecem como dd/mm/aaaa por `formatDate()` em `casa-types`; rótulos só de mês usam `monthLabel()`.
- A caixinha do apê fica em `apartment_fund_entries`: depósitos/gastos com `owner_user_id` e finalidade; é dinheiro separado e fica fora de `monthlyLedger`.
- O backup portátil usa uma especificação explícita de campos, compartilhada pelo Zod e pelo validador SQL, com responsáveis anônimos e referências locais; isso evita vazar identidades ou segredos e preserva as ligações financeiras.
- Substituir dados por um backup usa a RPC atômica que confere a pessoa responsável, depois de um download de segurança síncrono e da conferência da revisão da casa de destino; isso evita restauração parcial e sobrescrever edições simultâneas sem backup correspondente.
- A substituição por backup só vale em casas com um único membro e usa travas da casa (advisory/linha), não travas globais de tabela; isso protege dados de outras pessoas e deixa as outras casas funcionando.
- O importador privilegiado de backup usa SQL estático e listas explícitas de colunas; chaves e valores do backup nunca podem montar comandos executáveis.
- A prévia do perfil de membros da casa usa só nome/foto/papel do snapshot autenticado, limitado à casa atual; o RLS e as regras de armazenamento das fotos continuam sendo a autoridade, e os controles da conta são só da própria pessoa.
- O início só pessoal usa o mesmo espaço da pessoa responsável, com as áreas casa/apê opcionais; ligar qualquer uma preserva os mesmos lançamentos e membros, e os espaços existentes mantêm as duas áreas.
- Projetos de investimento e seu registro de aportes/resgates/rendimentos (com sinal) são privados de quem os criou e ficam fora de `monthlyLedger`; o backup portátil mantém sua lista explícita (sem investimentos), e as telas de investimento avisam dessa exclusão.
- Linhas pessoais (`scope='personal'`) pertencem só a quem está logado: `created_by` e `paid_by_user_id`/`owner_user_id` precisam ser `auth.uid()`; linhas da casa precisam de pagador/responsável que seja membro da casa. `created_by` e `household_id` nunca mudam no UPDATE (gatilho `keep_row_owner`).
- `financial_payments` só podem ser lidos, incluídos e removidos quando a linha alvo é visível para quem chama (EXISTS sob o RLS de quem chama); pagamentos de commitments/series do apê são só da pessoa responsável.
- Planos são encerrados pela RPC `delete_financial_plan` (parcelas futuras não pagas removidas, `end_month` definido, histórico mantido); transactions → plans é ON DELETE RESTRICT, então nunca apague um plano diretamente.
- Mensagens de erro do banco ficam em português correto e neutro ("pessoa responsável pela casa", nunca "dona").
- Mostre erros do banco pelo `error.code` com `dbError()` (`src/lib/db-errors.ts`); nunca passe o `error.message` do Postgres para a tela. A única exceção é o código P0001 (RAISE EXCEPTION das nossas funções), que `dbError()` mostra como está: por isso toda mensagem de RAISE sem ERRCODE precisa estar em português correto e neutro, sem nomes de tabela ou coluna.
- Mudar o dia de vencimento de uma despesa para a série toda passa por `set_entry_due_day`, que acha a série pelo `plan_id`.
