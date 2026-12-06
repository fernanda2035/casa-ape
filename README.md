# Casa & Apê

Controle financeiro para quem mora sozinho, em casal ou dividindo a casa, e quer planejar a compra de um apartamento. O app junta o orçamento do dia a dia e o plano de pagamento do apê para responder, mês a mês pelos próximos anos, se vai sobrar ou faltar dinheiro.

A proposta completa está em [docs/proposta.md](docs/proposta.md).

## O que tem no app

| Tela | Para que serve |
|---|---|
| **Início** | Resumo do mês: receitas, gastos da casa, gastos pessoais e saldo. |
| **Lançar** | Registrar receitas e despesas, casa ou pessoal, à vista ou parcelado. Sugere a categoria a partir dos lançamentos anteriores. |
| **Pessoal** | O mês de cada pessoa: salário, gastos pessoais, parcelas e quanto resta. |
| **Parcelas** | Parcelas e planos ativos, quanto falta pagar e os próximos 36 meses. |
| **Apê** | Um ou mais planejamentos de apê, cada um com contrato, entrada, mensais, intermediárias, juros de obra e parcelas da Caixa; cenário original ou adiado; caixinha do apê. |
| **Lista** | Lista de compras da casa nova, por prioridade, com valor previsto e pago. |
| **Projetos** | Metas e investimentos pessoais (aportes, resgates e rendimentos), privados para quem os criou. |
| **Previsão** | Projeção mensal com saldo acumulado, meses negativos e onde cortar. |
| **Perfil e casa** | Perfil, autenticador, membros, convites, saldo inicial e backup dos dados. |

A casa tem uma **pessoa responsável pela casa**, que a criou, e quantos **membros** quiser convidar (por código de convite de uso único, válido por 7 dias). Só a pessoa responsável edita o apê, os convites e o saldo inicial. Gastos marcados como pessoais só aparecem para quem os lançou e para a pessoa responsável. Dá também para usar só a parte pessoal e ligar as áreas da casa e do apê depois.

## Segurança

- Cada tabela tem regras de acesso no banco (RLS): uma casa nunca vê os dados de outra.
- Login com e-mail e senha. O autenticador (TOTP) é opcional; quem o ativa passa a precisar dele para ver qualquer dado financeiro.
- Nenhum valor financeiro é guardado no navegador. Ficam ali só:
  - a sessão de login do Supabase (token de acesso e de renovação), em `localStorage`;
  - `casa-theme`: tema claro ou escuro;
  - `casa-last-email`: o último e-mail usado no login (pode ser esquecido na tela de entrada);
  - `casa-remember-me`: se a pessoa marcou "Lembrar de mim", e `casa-session-alive` (no `sessionStorage`) para saber quando é uma nova sessão do navegador;
  - `casa-screen:<pessoa>`: a última tela aberta;
  - `casa-apartment:<pessoa>`: o id do último planejamento de apê visto;
  - `casa-entry-mode:<pessoa>`: se a tela Lançar abre em despesa ou receita;
  - `casa_invite` (no `sessionStorage`): o código de convite aberto por link, até a conta ser criada.
- O backup leva os dados financeiros da casa sem e-mails, senhas, identidades ou códigos de convite.

## Tecnologias

- [TanStack Start](https://tanstack.com/start) (React 19 + TypeScript), com Vite e Nitro
- Tailwind CSS 4 e componentes Radix
- [Supabase](https://supabase.com) rodando localmente no Docker: Postgres, login e armazenamento das fotos de perfil
- Vitest e PGlite para os testes

## Como rodar no seu computador

Você precisa de **Node.js 22.12 ou mais novo**, **npm**, **Docker** (rodando) e **Git**.

```sh
git clone https://github.com/fernanda2035/casa-ape.git
cd casa-ape
npm install

# 1. Sobe o banco, o login e o armazenamento no Docker.
#    Na primeira vez demora alguns minutos para baixar as imagens.
npm run db:start

# 2. Configura as variáveis de ambiente.
cp .env.example .env
npx supabase status    # copie a "Publishable key" para as duas linhas do .env

# 3. (Opcional) Popula o banco com dados.
cp supabase/seed.example.sql supabase/seed.sql   # edite com seus dados
npm run db:reset    # atenção: apaga o que já houver no banco local

# 4. Abre o app em http://localhost:3000
npm run dev
```

O painel do banco local (Supabase Studio) fica em http://127.0.0.1:54323. Os e-mails que o app enviaria, como o de redefinir senha, aparecem em http://127.0.0.1:54324.

## Avisos

- **`npm run db:reset` apaga os dados.** Antes, exporte o backup em **Perfil e casa → Backup dos dados**, e importe de volta depois.
- **Os serviços locais ficam abertos na rede.** O Supabase local (banco, API, painel e caixa de e-mails) aceita conexões de outros aparelhos da mesma rede. Em Wi-Fi público ou compartilhado, rode `npm run db:stop` quando não estiver usando.
- **O cadastro é aberto.** Qualquer pessoa que acesse o app pode criar uma conta (`enable_signup` em `supabase/config.jsonc`). Para fechar o cadastro depois de criar as contas da casa, mude para `false` e reinicie com `npm run db:stop` e `npm run db:start`.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Roda o app em modo de desenvolvimento, na porta 3000. |
| `npm run build` | Gera a versão de produção em `.output/`. |
| `npm run start` | Roda a versão de produção gerada pelo build, lendo as variáveis do `.env`. |
| `npm test` | Roda os testes. |
| `npm run typecheck` | Confere os tipos do TypeScript, sem gerar arquivos. |
| `npm run lint` | Confere a qualidade do código (ESLint). |
| `npm run format` | Formata os arquivos com o Prettier (reescreve os arquivos). |
| `npm run db:start` | Sobe o Supabase local. |
| `npm run db:stop` | Desliga o Supabase local (os dados ficam salvos). |
| `npm run db:reset` | **Apaga todos os dados do banco local**, aplica todas as migrações e roda o `seed.sql`. |
| `npm run db:types` | Regenera os tipos TypeScript a partir do banco local. |

## Organização do código

```
src/routes/                 telas (cada arquivo é uma rota)
src/components/             componentes de interface
src/lib/                    regras de negócio e cálculos (saldo mensal, apê, parcelas, backup)
src/integrations/supabase/  cliente do Supabase e tipos gerados do banco
src/test/                   testes
supabase/migrations/        estrutura do banco, em ordem
supabase/seed.example.sql   modelo de dados para popular o banco
docs/                       proposta do app e documentos históricos
```

## Mudando o banco

Crie um arquivo **novo** em `supabase/migrations/`, com número maior que o último, e rode `npm run db:reset` para testar. Não edite migrações que já foram aplicadas. Depois rode `npm run db:types` para atualizar os tipos.

As regras de negócio que o código precisa respeitar estão em [AGENTS.md](AGENTS.md).

## Dados pessoais

O `.env` (chaves) e o `supabase/seed.sql` (seus dados reais) ficam fora do Git, assim como backups exportados (`casa-ape-backup-*.json`) e planilhas (`*.csv`, `*.xlsx`). Nunca coloque senhas, nomes ou valores reais em código, testes ou documentação.
