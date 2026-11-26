# Kurio — desafio frontend

Projeto em desenvolvimento para o marketplace do desafio da Jungle Gaming. A entrega ainda não atende todos os requisitos: compra, tempo real, cenários completos de falha, regressão visual, auditorias e deploy estão pendentes.

## Executar

Requisitos: Node.js e npm. Execute `npm ci` e depois `npm run dev`. Os dados do catálogo são simulados pelo MSW no navegador, sem backend externo.

- `npm run build`: verificação de tipos e build.
- `npm run lint`: lint.
- `npx playwright install chromium`: instalação do navegador de testes.
- `npm run test:e2e`: testes E2E disponíveis, com relatório HTML em `playwright-report/`.

O catálogo usa busca, filtros, ordenação e página na URL. O detalhe pode ser acessado diretamente. As imagens presentes foram obtidas do arquivo Figma fornecido para o desafio.

O carrinho de visitante é persistido pelo mock no armazenamento local e permite adicionar, alterar e remover itens. Valores de ETH são calculados com precisão inteira de 18 casas decimais. A cotação simulada aplica taxa de 0,016 ETH e aceita o cupom `KURIO10` (10%); `EXPIRADO` simula um cupom expirado. Checkout ainda não foi implementado.

O cadastro e a sessão são simulados localmente. As contas fictícias `ana@kurio.test` e `bruno@kurio.test` usam a senha `Kurio123!`. O mock armazena hashes derivados com PBKDF2 e a sessão expira após 24 horas. É uma simulação executada no navegador, sem garantias de segurança de um servidor real; use apenas dados fictícios. Cada conta possui um carrinho independente. Ao autenticar, o mock mescla os itens do visitante até o limite disponível; eventuais quantidades excedentes permanecem no carrinho de visitante.

Favoritos são vinculados à conta e podem ser alterados no detalhe. Para simular uma falha transitória na próxima alteração, execute no console do navegador `localStorage.setItem('kurio:scenario:favorite-fail-once', '1')`; a interface desfaz a alteração otimista e permite uma nova tentativa.

As rotas `/perfil` e `/carteiras` exigem login e preservam o destino ao autenticar. O perfil inclui avatar (PNG, JPEG ou WebP de até 250 KB) e alteração de senha. O e-mail do perfil é de contato e não altera o e-mail usado para entrar. As carteiras principal e secundária são simuladas e vinculadas à conta; endereços Ethereum/Polygon devem conter 40 dígitos hexadecimais após `0x`, e Solana aceita endereços Base58.
