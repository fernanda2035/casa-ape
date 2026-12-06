> **Documento histórico; não reflete o app atual.** Os valores em reais são exemplos fictícios.

# Casa & Apê — controle financeiro do casal

## O que será construído (fase 1: base segura)
- **Login** por e-mail e senha + verificação em duas etapas (app autenticador, TOTP) obrigatória. Sem 2FA ativo, o usuário só vê a tela de cadastrar o autenticador.
- **Casa**: quem cria vira "dona"; convida o parceiro por e-mail (link de convite). Parceiro entra como "parceiro".
- **Navegação**: barra inferior no celular (Início, Lançar, Parcelas, Apê, Previsão); menu lateral no desktop.
- **Telas iniciais** vazias e funcionais (sem dados de exemplo): Início (resumo do mês), Lançar (formulário de lançamento casa/pessoal), Parcelas (planos e parcelas), Apê (premissas, compromissos, séries, obra), Previsão (projeção mensal).
- **Visual**: tema claro/escuro com botão de troca, fonte legível, botões com no mínimo 44px, layout mobile-first.
- **Segurança**: nada financeiro salvo no navegador (só a sessão de login); sessão curta com renovação automática; logout após 15 min sem atividade.

## Banco de dados (Supabase)
Todas as tabelas pedidas, com RLS ativo, sem acesso anônimo, valores em centavos (bigint), meses como date no dia 1 (com CHECK).
- categories: nome com trim automático por trigger + índice único (household_id, lower(name)).
- Funções auxiliares SECURITY DEFINER: `is_member(household)`, `is_owner(household)`.
- **Políticas**:
  - Dados da casa (scope='house' em transactions, plans e card_payment_plan; categories, accounts): membro lê/escreve.
  - plans e card_payment_plan ganham `scope` ('house'|'personal') e `created_by`, com as mesmas regras de transactions.
  - property_commitments, property_series, property_plan, works_progress: membros leem; só a dona escreve.
  - property_plan guarda também manual_variable_cents (com um valor padrão), saved_today_cents, count_other_cards (boolean), count_card_payments (padrão FALSE — faturas já são as contas do mês, evita somar duas vezes), scenario ('original'|'adiado') e plan_start_month.
  - transactions ganha nature ('fixed'|'installment'|'variable') e card_id (opcional); scope passa a ter padrão 'personal'.
  - plans ganha payment_method ('pix_debit'|'loan'|'card_in_bill'|'tbd'); só 'card_in_bill' fica fora da soma do fluxo.
  - Novas tabelas de cartões (mesmas regras de casa/escopo e auditoria): cards(name, due_day, total_debt_cents), card_purchases(description, card_id opcional = "a confirmar", category_id, total_cents, installments, first_month), card_monthly_payments(card_id, month, amount_cents). A tabela accounts fica só para contas bancárias.
  - property_commitments e property_series ganham kind (sinal, entrada, avaliação, custas, mensal, intermediária, assinatura Caixa, chaves) e counts_in_goal ("conta na meta").
  - transactions scope='personal': SELECT se `created_by = auth.uid()` ou `paid_by_user_id = auth.uid()` OU usuário é dona da casa. Parceiro não enxerga pessoais da dona.
  - INSERT/UPDATE: só com `created_by = auth.uid()` e membro da casa.
  - DELETE: dona apaga qualquer coisa da casa; parceiro só apaga o que ele criou (nunca dados da dona).
  - household_members: apenas a dona insere/altera/remove; membros leem. O convite só cria o papel 'partner' (CHECK na tabela de convites + função de aceite que fixa 'partner').
  - Todas as políticas exigem nível AAL2 (2FA verificado) via `auth.jwt()->>'aal' = 'aal2'`.
  - audit_log: trigger genérico AFTER INSERT/UPDATE/DELETE em todas as tabelas; leitura só pela dona; ninguém escreve diretamente.
- household_invites (extra, necessário para o convite por e-mail).

## Provas
- Arquivo de testes SQL (pgTAP-style, rodado no banco) que simula dona e parceiro com JWT/AAL2 e verifica:
  1. Parceiro faz SELECT de transações, plans e card_payment_plan pessoais → 0 linhas da dona.
  1b. Parceiro não escreve em property_* nem works_progress.
  1c. Convite não aceita papel 'owner'.
  2. Dona vê pessoais do parceiro.
  3. Parceiro não consegue alterar household_members nem apagar dados da dona.
  4. Sem 2FA (aal1) nada é retornado.
  5. Cada escrita gera linha em audit_log.
- Na resposta final mostro o SQL das políticas e o resultado dos testes.

## Detalhes técnicos
- TanStack Start + Tailwind v4 + Supabase; MFA via `supabase.auth.mfa` (enroll/challenge/verify); rota protegida checa `getAuthenticatorAssuranceLevel`.
- Convite por e-mail: envio de e-mail exige domínio de e-mail configurado; até lá o convite gera um link copiável.
- Timer de inatividade no cliente (eventos de mouse/teclado/toque) → signOut.
- Dados lidos com React Query apenas em memória.

---

# Fases seguintes (construídas em ordem, após a base)

## Fase 2 — Lançar
- Valor com teclado numérico (centavos), categorias mais usadas como botões + "ver todas" (só da lista), responsável, conta/cartão, data = hoje, escopo Casa/Pessoal, parcelas opcional (2x–48x).
- Parcelado: cria um plan e N transações (installment_no 1..N, meses seguintes) numa única função no banco (atômica).
- Últimos lançamentos com editar e excluir (confirmação).
- Ao fechar o app com pendentes na fila: aviso do navegador; lista de pendentes visível; fila apagada no logout.
- Offline: fila em memória + IndexedDB só com o lançamento pendente, cada um com id gerado no aparelho (UUID) usado como chave → reenvio não duplica. Observação: isso guarda temporariamente dados financeiros no aparelho, o que conflita com "nada no navegador"; a fila é apagada após o envio e no logout.

## Fase 3 — Parcelas
- Tabela de plans com todos os campos; "falta pagar" = parcelas restantes × valor; mês final; fim vazio = recorrente.
- Resumo: total mensal ativo hoje + gráfico de barras 36 meses. Planos com "cortar?" saem da previsão, mas ficam salvos.

## Fase 4 — Apê
- Cenário "original" ou "adiado" (salvo em property_plan). No adiado, com plan_start_month: deslocamento = meses entre o 1º pagamento original e esse mês, aplicado a TODAS as datas (sinal, entrada, avaliação, custas, mensais, intermediárias, assinatura Caixa). Chaves e curva da obra não mudam.
- Compromissos e séries com "pago"; itens pagos saem do fluxo.
- Meta do apê: soma dos itens "conta na meta" − guardado hoje (manual), prazo = último pagamento da meta, valor a guardar por mês.
- Correção: fator = (1+taxa)^(meses desde base/12).
- Obra: saldo = financiado × % (medido senão estimado); juros = saldo × taxa mensal + taxas fixas, do mês após assinatura até as chaves.
- Barra de progresso, campo de % medido por mês, indicador % da renda vs 50% com alerta.
- Parceiro vê tudo; só a dona edita (RLS reforça).

## Fase 5 — Previsão
- Projeção mensal até dez/2029: renda (salário, extra, 13º, férias, contribuição do parceiro), planos ativos, cartão, variável (valor manual de property_plan até existirem 3 meses de lançamentos; depois média de 3 meses), apê, sobra, saldo acumulado.
- Pior saldo e mês, meses negativos, mês de retorno ao positivo, corte médio necessário.
- Tetos por categoria: economia potencial = média variável − teto.
- Sugestões em ordem de impacto: candidatos a corte, categorias acima do teto, combinação mínima (guloso por impacto) e quanto falta.
- Simulador com sliders, gráfico atualiza na hora, textos simples. Nunca diz "fecha" se algum mês ficar negativo.
- Cálculos em funções puras com testes automáticos.
- Testes de aceitação (com dados de exemplo):
  - Original: mensal 01/fev/2027 = R$ 1.234,56; obra fev/2027 = R$ 300,00; compromisso mar/2029 = 60% da renda de R$ 5.000,00.
  - Adiado (início mar/2027): sinal R$ 5.000 em mar/2027; total de jun/2027 = R$ 6.000.

## Fase 6 — Importar/Exportar e Google Sheets
- Importar o .xlsx v5 (até 5 MB) com as abas Premissas, Fixos, Cartoes, Ape e Lancamentos (coluna Natureza); leitura e validação no servidor; pré-visualização com erros por linha; grava só após confirmar. Categorias normalizadas (trim, sem diferença de maiúsculas).
- Exportar no mesmo formato.
- Google Sheets: conexão Google da própria conta com escopo `drive.file` (só arquivos criados pelo app). Tokens criptografados em tabela só do servidor. Exporta a cada alteração (com agrupamento de alguns segundos) e diariamente por agendamento. Aviso fixo: edições na planilha não voltam.
- Guia para publicar o app de consentimento do Google (sair de "Teste", senão o acesso expira em 7 dias) e confirmação de que drive.file basta para criar e atualizar a planilha do app.
- Precisarei que você crie um cliente OAuth no Google Cloud e me informe ID e segredo (guardados como segredos do servidor).
- Preciso do arquivo .xlsx v5 real para mapear as colunas e rodar os testes de aceitação.

## Fase 7 — Revisão de segurança
- Testes de acesso cruzado entre duas casas e entre dona e parceiro.
- Nenhuma chave secreta no navegador; segredos só em funções do servidor.
- Validação com zod no servidor (valores, datas, arquivo).
- Limite de tentativas: login usa o limite nativo do Supabase Auth; importações limitadas por contador em tabela (ex.: 10/hora por casa).
- Cabeçalhos CSP, X-Frame-Options, Referrer-Policy, HSTS no servidor; HTTPS já é obrigatório na hospedagem.
- LGPD: exportar todos os meus dados (JSON + xlsx) e excluir conta e dados.
- Logs sem valores e sem e-mails (audit_log só ids/ação).
- Ao final: lista do que mudou e do que depende de configuração manual (ex.: proteção contra senhas vazadas, duração da sessão, domínio de e-mail para convites).

## Observação técnica
- "Edge Functions" serão funções do servidor do próprio app (mesmo papel, mesma segurança), padrão deste projeto.
