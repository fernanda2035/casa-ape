> **Documento histórico; não reflete o app atual.** Os valores em reais são exemplos fictícios.

# Backup portátil — Casa & Apê

## Objetivo
Adicionar **Backup dos dados** em **Perfil e casa**, com exportação JSON, exportação de lançamentos CSV e importação para a casa ativa, inclusive em outra instalação do app. Não alterar os dados atuais durante a implementação ou os testes.

## Dados que entrarão no backup

O JSON terá uma chave por tipo, com os dados destas **18 tabelas existentes**, limitados à casa ativa e às linhas que a pessoa pode consultar:

| Tabela | O que será levado |
|---|---|
| `households` | Nome da casa, saldo inicial e total guardado para a lista; sem identidade da dona |
| `categories` | Categorias de despesas/receitas e limites mensais |
| `accounts` | Contas, tipos e dias de vencimento |
| `cards` | Cartões, dívida cadastrada, escopo, vencimento e fechamento |
| `transactions` | Despesas e receitas, datas, valores, categorias, responsável local, cartão/conta, parcelas e ligação com planos |
| `recurring_incomes` | Receitas recorrentes, início e fim opcional |
| `plans` | Despesas mensais/parceladas, calendário, categoria, escopo e decisões de corte |
| `card_purchases` | Compras parceladas no cartão e mês inicial |
| `card_payment_plan` | Planejamento de pagamentos de cartões |
| `card_monthly_payments` | Valores pagos por cartão e mês |
| `property_plan` | Contrato completo, premissas financeiras permitidas, descontos, guardado hoje, cenário e ligações do contrato |
| `property_commitments` | Entrada, intermediárias, outros custos, datas originais/alternativas, pago e conta na meta |
| `property_series` | Séries de parcelas do apê, correção, datas, pago e conta na meta |
| `property_series_payments` | Status de pagamento por mês de cada série |
| `financial_payments` | Pagamentos parciais/totais de lançamentos e parcelas do apê, com data e valor |
| `works_progress` | Evolução de obra estimada e medida por mês |
| `apartment_fund_entries` | Depósitos/despesas da caixinha, finalidade e responsável local |
| `home_items` | Itens, quantidade, prioridade, previsto/pago, comprado/já tenho, loja, link e observações |

**Não entram:** `profiles`, `household_members`, `household_invites`, `audit_log`, dados de login, e-mails de conta, senhas, MFA, tokens e códigos de convite. A importação preserva a casa de destino, suas contas de acesso e seus membros; não cria contas nem substitui permissões.

Juros de obra, parcelas calculadas da Caixa, saldos e resultados da Previsão serão recalculados com os mesmos dados e regras; não serão duplicados como registros novos.

## Exportar

- Botão **Exportar dados da casa**: arquivo `casa-ape-backup-AAAA-MM-DD.json`.
- Formato: `{ "app": "casa-ape", "schema_version": 1, "exported_at": "…", "data": { … } }`.
- Valores monetários como números inteiros em **centavos**, taxas como números e datas financeiras em `aaaa-mm-dd`; `exported_at` como instante ISO.
- Substituir IDs por identificadores locais, incluindo as ligações internas das premissas do contrato. Nunca copiar identificadores de login.
- Responsáveis anônimos: **eu** e **parceiro**, com identificadores locais distintos quando houver vários parceiros. Preservar separadamente autoria e responsável quando os cálculos dependem disso.
- Exportar somente campos explicitamente permitidos; não copiar premissas arbitrárias nem objetos de conta completos.
- Botão **Exportar lançamentos em CSV**: `data;descrição;categoria;escopo;valor`, data ISO e valor em reais com vírgula decimal. Escapar separadores/aspas e impedir execução de fórmulas ao abrir em planilha.
- Avisar que o arquivo contém dados financeiros e deve ser guardado em local seguro.

## Importar

1. **Importar backup** aceita JSON de até **5 MB**. Validar app, versão, campos, limites, datas, valores e todas as referências antes de qualquer gravação.
2. Mostrar prévia com quantidade por tipo, responsáveis locais e resumo do contrato: valor do imóvel, entrada e data das chaves.
3. Na casa vazia, confirmar a importação. Se houver dados financeiros, oferecer somente **Substituir tudo** ou **Cancelar**, exigir digitar **SUBSTITUIR** e gerar/baixar automaticamente o backup da casa de destino antes de apagar. Registrar pessoa, instante e contagens por tipo no audit_log, sem valores financeiros.
4. Criar novos IDs e reconstruir todas as referências, mantendo status e pagamentos. Não chamar o salvamento normal do contrato para regenerar parcelas, pois isso poderia duplicar ou sobrescrever o calendário importado.
5. Fazer substituição e inclusão em **uma única transação**: qualquer falha desfaz tudo. Verificar novamente a dona, a casa ativa e o estado da casa no momento da gravação.
6. Atualizar as telas apenas depois do sucesso e mostrar o resumo do que foi importado.

### Dados do parceiro

Na versão 1, **eu = quem importa**. Se existir qualquer registro com outro responsável/autoria, mostrar a quantidade na prévia e **bloquear a importação** com uma mensagem clara. Não criar área de dados pendentes, não criar tabela nova para parceiros e não modificar a leitura central nem os cálculos existentes.

## Segurança

- Exportação: membro autenticado da casa, respeitando as permissões atuais de leitura de cada tipo.
- Importação/substituição: somente a dona autenticada da casa. Se a RPC for SECURITY DEFINER, validar auth.uid() como dona dentro dela, fixar search_path, revogar EXECUTE de anon/public e conceder somente a authenticated. Mostrar o SQL antes de aplicar.
- Revisão aprovada: versão 1 só importa em casa com um membro; bloqueio por casa, limites de tempo e revisão interna compartilhada. A leitura de households escolhe somente nome e saldos, sem identidade original.
- Não ampliar a visibilidade dos gastos pessoais como efeito do backup.
- Validação Zod no navegador e no servidor, com validação adicional dentro da operação de gravação; rejeitar referências ausentes, duplicadas ou de outra casa.
- Sem cliente privilegiado no navegador; toda autorização deve ser revalidada no servidor/banco.
- Conteúdo do arquivo apresentado como texto escapado; links só com protocolos seguros.
- Nenhum conteúdo financeiro do backup em logs ou armazenamento persistente do navegador.

## Verificação

- Testes de ida e volta com **dados de exemplo/mocks**, sem gravar na casa real ou deixar dados de teste no banco de produção. Teste com casa real de teste exige confirmação prévia, conta de teste e limpeza ao final.
- Comparar quantidades dos 18 tipos, soma dos lançamentos, total das parcelas, status/pagamentos, links e fechamento/vencimento dos cartões.
- Confirmar a entrada de um contrato de exemplo (por exemplo **R$ 15.000,00 = 1.500.000 centavos**).
- Comparar mês a mês o resultado de `monthlyLedger` e os cenários da Previsão, usando a mesma data de referência e os responsáveis locais correspondentes.
- Testar bloqueio de registros de outro responsável, inclusive várias pessoas, sem qualquer gravação.
- Testar arquivo inválido, versão desconhecida, mais de 5 MB, referências quebradas e tentativa de importação por parceiro/não membro.
- Forçar falha durante a gravação para comprovar que a substituição deixa a casa anterior intacta.
- Verificar download JSON/CSV e importação pelos botões com respostas simuladas, incluindo prévia, cancelar, backup automático e SUBSTITUIR; conferir a seção em celular de 390 px. Não criar conta/casa de teste no banco sem autorização adicional.

## Detalhes técnicos

- Lista explícita de tabelas/campos e modelo portátil compartilhado entre exportação, validação e importação; não exportar o Snapshot bruto.
- Funções autenticadas para consultas paginadas e estáveis, restritas à casa ativa. RPC transacional com validação de membro/dona e garantias de acesso equivalentes ao RLS, sem desativá-lo.
- Novas referências locais serão resolvidas dentro da transação; dependentes removidos/inseridos em ordem compatível com vínculos e gatilhos existentes.
- Nenhuma mudança na leitura central ou nos cálculos. Bloquear responsáveis diferentes de “eu” na versão 1.
- Reutilizar a tela Perfil e casa e os controles existentes. Incluir testes específicos junto aos testes atuais e registrar as decisões estruturais em `AGENTS.md` durante a implementação.

## Limite desta etapa

Plano aprovado com os ajustes acima. Antes de aplicar, mostrar o SQL da RPC e listar os campos excluídos de households/property_plan.