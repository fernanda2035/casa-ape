# Proposta — Casa & Apê

## Em uma frase

Ajudar quem mora sozinho, em casal ou dividindo a casa a manter as contas no azul enquanto junta dinheiro e paga o próprio apartamento.

## O problema

Quem compra um apartamento na planta vive dois orçamentos ao mesmo tempo. Um é o do dia a dia: mercado, contas, cartão, parcelas. O outro é o do apê: sinal, entrada, mensais da construtora, intermediárias, juros de obra, financiamento da Caixa e, depois das chaves, móveis e eletrodomésticos.

Esses dois orçamentos costumam ficar em planilhas separadas, ou só na cabeça. O resultado é não saber, com antecedência, em quais meses o dinheiro não fecha. Quando mais de uma pessoa divide a casa, há outra dificuldade: parte dos gastos é da casa e parte é de cada pessoa, e nem tudo precisa ser visível para todo mundo.

## O que o app faz

O Casa & Apê junta tudo num lugar só e responde a uma pergunta: **mês a mês, pelos próximos anos, vai sobrar ou faltar dinheiro?**

- **Lançar** receitas e despesas em segundos, separando o que é da casa do que é pessoal. Compras parceladas viram uma parcela por mês automaticamente, e a categoria é sugerida a partir dos lançamentos anteriores.
- **Acompanhar parcelas e planos**: quanto falta pagar e como ficam os próximos 36 meses.
- **Planejar o apê**: contrato, entrada, mensais, intermediárias, juros de obra e parcelas da Caixa, com um cenário original e outro adiado, além de uma caixinha para o dinheiro guardado.
- **Prever**: saldo de cada mês e saldo acumulado, os meses negativos e quanto seria preciso cortar.
- **Preparar a mudança**: lista de compras da casa por prioridade, com valor previsto e pago.
- **Metas e investimentos pessoais**: aportes, resgates e rendimentos, privados para quem os criou.

Dá para usar só a parte pessoal e ligar as áreas da casa e do apê quando fizer sentido.

## Princípios

1. **Os dados financeiros são privados.** Cada casa só enxerga os próprios dados. Gastos pessoais de um membro não aparecem para os outros, salvo para a pessoa responsável pela casa. Nada financeiro fica guardado no navegador.
2. **Segurança sem atrito.** Login com e-mail e senha, e um autenticador (TOTP) opcional. Quem ativa o autenticador passa a precisar dele para ver qualquer dado financeiro.
3. **Uma única fonte para os números.** Início, Apê e Previsão usam o mesmo cálculo mensal, então as telas nunca se contradizem.
4. **Feito para o celular.** Botões grandes, teclado numérico para valores e navegação inferior.
5. **Os dados são da casa.** Backup completo em JSON, exportação de lançamentos em CSV e importação para outra instalação, sem levar e-mails, senhas ou identidades.

## Como saber se está funcionando

O app roda localmente e não coleta dados de uso, então não dá para medir quantas pessoas abrem cada tela. A métrica precisa vir dos próprios dados de cada casa.

**Métrica principal:** quantos meses seguidos a casa registrou lançamentos e marcou os pagamentos do mês (faturas, parcelas e pagamentos do apê).

Isso já fica guardado nos dados da própria casa, então cada pessoa pode conferir sem nenhuma coleta extra. Manter os lançamentos e pagamentos em dia mostra que o app está sendo usado para decidir, não só para registrar gastos de vez em quando.
