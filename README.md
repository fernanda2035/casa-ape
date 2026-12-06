# Casa & Apê

Finanças para quem mora sozinho, em casal ou dividindo a casa. O app junta o orçamento do dia a dia e o plano de compra de um apartamento para responder, mês a mês pelos próximos anos, se vai sobrar ou faltar dinheiro.

Tudo roda no seu computador: o app, o banco de dados e o login. Nenhum serviço externo é usado.

## Como funciona

### Pessoas e papéis

- **Pessoa responsável pela casa:** quem criou a casa. Convida outras pessoas, edita o apê e o saldo inicial, e faz backup e restauração.
- **Membros:** quem entrou por um código de convite. Lançam gastos e receitas e acompanham a casa e o apê.

Não há limite de pessoas por casa. Também dá para usar o app sozinho, só com a parte pessoal, e ligar as áreas da casa e do apê depois.

### O que é da casa e o que é pessoal

Todo lançamento é **da casa** ou **pessoal**:

| | Quem vê |
|---|---|
| Lançamentos da casa | Todas as pessoas da casa. |
| Lançamentos pessoais | Quem lançou e a pessoa responsável pela casa. Os outros membros não veem. |
| Apê (contrato, parcelas, caixinha) | Todas as pessoas da casa; só a pessoa responsável edita. |
| Investimentos | Só quem os criou, nem a pessoa responsável vê. |

Os saldos de cada pessoa contam os lançamentos da casa mais os seus próprios.

## Telas

| Tela | Para que serve |
|---|---|
| **Início** | Resumo do mês, contas vencidas e as que vencem nos próximos 30 dias, e o balanço acumulado. |
| **Lançar** | Registra despesas e receitas, da casa ou pessoais, à vista ou parceladas, com sugestão de categoria. |
| **Pessoal** | O mês de cada pessoa: gastos, cartões, faturas e quanto resta. |
| **Parcelas** | Planos e parcelas ativos, quanto falta pagar e o peso dos próximos 36 meses. |
| **Previsão** | Saldo de cada mês e acumulado nos próximos anos, meses negativos e onde cortar. |
| **Apê** | Um ou mais planejamentos de apê, cada um com contrato, pagamentos e caixinha; um seletor troca entre eles, e os que já acabaram podem ser arquivados. |
| **Lista da casa** | Compras para a casa nova, por prioridade, com valor previsto e pago. |
| **Projetos e investimentos** | Liga as áreas da casa e do apê, restaura apês arquivados e acompanha investimentos com aportes, resgates e rendimentos, projeção da rentabilidade (pré, CDI ou IPCA+, com imposto de renda) e reserva de emergência. |
| **Perfil e casa** | Nome, foto e pronome, autenticador opcional, convite por código, saldo inicial e backup dos dados. |

## Como rodar do zero

Você precisa de **Node.js 22.12 ou mais novo**, **npm** e **Docker** (aberto e rodando).

```sh
# 1. Instala as dependências.
npm install

# 2. Cria o arquivo de configuração.
cp .env.example .env

# 3. Sobe o banco, o login e o armazenamento no Docker.
#    Na primeira vez demora alguns minutos para baixar as imagens.
npm run db:start
#    Depois rode `npx supabase status` e copie a "Publishable key"
#    para as duas linhas de chave do .env.

# 4. (Opcional) Popula o banco com dados de exemplo.
#    Edite o seed.sql (e-mail, senha e valores) antes de rodar.
cp supabase/seed.example.sql supabase/seed.sql
npm run db:reset

# 5. Abre o app.
npm run dev
```

| Endereço | O que é |
|---|---|
| http://localhost:3000 | O app. |
| http://localhost:54323 | Supabase Studio, o painel do banco local. |
| http://localhost:54324 | Caixa de e-mails local: os e-mails que o app enviaria (como o de redefinir senha) aparecem aqui. |

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Roda o app em modo de desenvolvimento, na porta 3000. |
| `npm run build` | Gera a versão de produção em `.output/`. |
| `npm run build:dev` | Gera o build em modo de desenvolvimento, útil para investigar erros do build. |
| `npm run preview` | Abre uma prévia do build gerado. |
| `npm run start` | Roda a versão de produção gerada pelo build, lendo as variáveis do `.env`. |
| `npm test` | Roda todos os testes uma vez. |
| `npm run test:watch` | Roda os testes e repete a cada arquivo salvo. |
| `npm run typecheck` | Confere os tipos do TypeScript, sem gerar arquivos. |
| `npm run lint` | Confere a qualidade do código com o ESLint. |
| `npm run format` | Formata os arquivos com o Prettier (reescreve os arquivos). |
| `npm run db:start` | Sobe o Supabase local no Docker. |
| `npm run db:stop` | Desliga o Supabase local. Os dados ficam salvos. |
| `npm run db:reset` | **Apaga todos os dados do banco local**, aplica todas as migrações e roda o `supabase/seed.sql`. |
| `npm run db:types` | Regenera `src/integrations/supabase/types.ts` a partir do banco local. |

## Dados e segurança

- **Os dados ficam só no seu computador**, nos volumes do Docker do Supabase local.
- **Nenhum valor financeiro fica no navegador.** Ficam ali só:
  - a sessão de login do Supabase (token de acesso e de renovação);
  - `casa-theme`: tema claro ou escuro;
  - `casa-last-email`: o último e-mail usado no login (dá para esquecer na tela de entrada);
  - `casa-remember-me` e `casa-session-alive`: a escolha de "Lembrar de mim";
  - `casa-screen:<pessoa>`: a última tela aberta;
  - `casa-apartment:<pessoa>`: o id do último planejamento de apê visto;
  - `casa-entry-mode:<pessoa>`: se Lançar abre em despesa ou receita;
  - `casa_invite`: o código de convite aberto por link, até a conta ser criada.
- **`npm run db:reset` apaga tudo.** Antes, exporte o backup em **Perfil e casa → Backup dos dados**.
- **Os serviços locais ficam abertos na rede.** Outros aparelhos da mesma rede conseguem acessar o Supabase local. Em Wi-Fi público ou compartilhado, rode `npm run db:stop` quando não estiver usando.
- **O cadastro é aberto.** Qualquer pessoa que acesse o app pode criar uma conta. Para fechar o cadastro depois de criar as contas da casa, mude `enable_signup` para `false` em `supabase/config.jsonc` e reinicie com `npm run db:stop` e `npm run db:start`.
- **Nunca versione** o `.env`, o `supabase/seed.sql`, backups (`casa-ape-backup-*.json`) ou planilhas (`*.csv`, `*.xlsx`). O `.gitignore` já ignora esses arquivos.
- O banco tem regras de acesso por linha (RLS): uma casa nunca vê os dados de outra. Quem ativa o autenticador passa a precisar dele para ver qualquer dado financeiro.

## Estrutura do projeto

```
src/routes/                 telas; cada arquivo é uma rota (TanStack Start)
src/components/             componentes de interface
src/components/ui/          componentes básicos (botão, diálogo, avatar...)
src/lib/                    regras de negócio e cálculos: saldo mensal (monthly-ledger), apê, parcelas, backup
src/lib/*.functions.ts      funções de servidor, sempre autenticadas
src/integrations/supabase/  cliente do Supabase e tipos gerados do banco
src/test/                   testes (Vitest; os de banco usam PostgreSQL em memória, o PGlite)
supabase/migrations/        estrutura do banco, em ordem
supabase/seed.example.sql   modelo de dados fictícios para popular o banco
supabase/config.jsonc       configuração do Supabase local
docs/                       proposta do app e documentos históricos
```

### Mudando o banco

Toda mudança de banco é uma **migração nova** em `supabase/migrations/`, com número maior que o último. **Nunca edite uma migração que já existe.** Depois de criar o arquivo:

1. `npm run db:reset` para aplicar e testar (apaga os dados locais);
2. `npm run db:types` para atualizar os tipos.

As regras de negócio e as decisões que o código precisa respeitar estão em [AGENTS.md](AGENTS.md). Leia antes de mexer.

## Próximos passos

O que já existe e o que vem, como investimentos com reserva e a aba Carro, está em [roadmap.md](roadmap.md).
