# Kurio — desafio frontend

Marketplace para o desafio da Jungle Gaming, com compra, conta e tempo real simulados. A demonstração está disponível em [desafio-tecnico-nft-marketplace.vercel.app](https://desafio-tecnico-nft-marketplace.vercel.app/). Veja [ARCHITECTURE.md](./ARCHITECTURE.md) para contratos, política de estado e limitações.

## Executar

Requisitos: Node.js e npm. Execute `npm ci` e depois `npm run dev`. Os dados do catálogo são simulados pelo MSW no navegador, sem backend externo.

- `npm run build`: verificação de tipos e build.
- `npm run lint`: lint.
- `npm run typecheck`: verificação de tipos.
- `npm run preview -- --host 127.0.0.1 --port 4173`: serve o build otimizado localmente.
- `npm run audit:lighthouse`: com o preview em execução e o Chrome instalado, gera três relatórios HTML e JSON por página e perfil em `lighthouse-reports/`. A URL pode ser alterada pela variável `LIGHTHOUSE_BASE_URL`.
- `npx playwright install chromium`: instalação do navegador de testes.
- `npm run test:e2e`: testes E2E disponíveis, com relatório HTML em `playwright-report/`.
- `npm run test:e2e -- tests/visual.spec.ts --workers=1`: compara início, detalhe, carrinho e pagamento com as referências versionadas de Chromium desktop e mobile em `tests/__screenshots__/`. As imagens foram geradas no Windows; diferenças de renderização entre sistemas podem exigir referências específicas do ambiente. Para atualizar após uma alteração visual revisada, use `npm run test:e2e -- tests/visual.spec.ts --update-snapshots --workers=1`.

Para publicar na Vercel, importe o repositório como projeto Vite, mantendo o comando `npm run build` e a saída `dist`. O arquivo `vercel.json` encaminha rotas internas para a aplicação; os mocks permanecem habilitados por padrão. Após publicar, confira acesso direto e refresh nas rotas, o service worker e os fluxos de compra e tempo real na URL pública.

## Auditoria Lighthouse

Execute `npm run build`, inicie o preview em outro terminal e rode `npm run audit:lighthouse`. O script usa o Chrome em modo headless e os perfis padrão mobile e desktop do Lighthouse, com o cenário padrão do MSW, uma nova sessão do navegador por medição e throttling simulado pelo Lighthouse. Os relatórios individuais, incluindo métricas e diagnósticos, estão em [`lighthouse-reports/`](./lighthouse-reports/).

Medições em 28/11/2026, no código da aplicação do commit `3ce0b36` (anterior à troca dos ícones desktop): Windows x64, Intel Core 5 210H, 16 GB de RAM, Node 24.13.0, Chrome 158.0.8127.88 e Lighthouse 13.6.0. Valores abaixo são as medianas de três execuções por combinação; LCP e TBT em milissegundos.

| Página / perfil | Performance | Acessibilidade | Boas práticas | SEO | LCP | CLS | TBT |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Início mobile | 92 | 100 | 100 | 100 | 3435 | 0,039 | 31 |
| Início desktop | 97 | 100 | 100 | 100 | 971 | 0,084 | 0 |
| Detalhe mobile | 89 | 100 | 100 | 100 | 3766 | 0,031 | 3 |
| Detalhe desktop | 99 | 100 | 100 | 100 | 882 | 0,019 | 0 |

A meta de performance de 90 não foi atingida no detalhe mobile. O Lighthouse aponta o tempo até a imagem principal e o JavaScript não utilizado na carga inicial como oportunidades; a imagem depende da resposta do NFT simulado e os mocks são carregados normalmente durante a auditoria. Os resultados variam conforme máquina e condições da execução.

O catálogo usa busca, coleção, rede, faixa de preço, destaque, ordenação e página na URL. As abas “Novos lançamentos” e “Em alta” filtram classificações definidas nas fixtures simuladas; os filtros são combináveis e a aba também é restaurada no histórico. Os limites de preço são strings decimais de até 18 casas e a comparação é feita em unidades inteiras. No mobile, os filtros abrem em um diálogo com controle de foco. O detalhe pode ser acessado diretamente. As imagens do catálogo e dos destaques foram obtidas do export Figma fornecido para o desafio; a fonte Roboto Mono é distribuída localmente. Os ícones mobile de carrinho, busca e conta, a seta de ordenação e o ícone de fechar usam os SVGs exportados. No desktop, busca e carrinho também usam os SVGs exportados; o ícone de conta continua sendo uma aproximação da biblioteca Lucide.

Login e cadastro são apresentados em modal no desktop e em tela no mobile; os endereços `/entrar` e `/cadastro` também aceitam acesso direto. O painel de filtros oferece controles deslizantes de 0 a 12,3 ETH e, em “Informar valores exatos”, campos para valores com até 18 casas decimais, inclusive fora desse intervalo. As contagens de coleções e redes correspondem ao catálogo simulado completo, não aos números ilustrativos do frame. O Diário da Cunhagem reproduz os destaques do layout; seus links e os de páginas auxiliares sem conteúdo levam à página compartilhada `/em-construcao`.

No início mobile, os ícones da navegação, o botão de filtros e o desenho da barra inferior usam os SVGs exportados. O fundo do hero foi adaptado dos vetores do banner; os textos e o link permanecem em HTML, e as artes já disponíveis são reutilizadas.

O carrinho de visitante é persistido pelo mock no armazenamento local e permite adicionar, alterar e remover itens. Valores de ETH são calculados com precisão inteira de 18 casas decimais. A cotação simulada aplica taxa de 0,016 ETH e aceita o cupom `KURIO10` (10%); `EXPIRADO` simula um cupom expirado.

O cadastro e a sessão são simulados localmente. As contas fictícias `ana@kurio.test` e `bruno@kurio.test` usam a senha `Kurio123!`. O mock armazena hashes derivados com PBKDF2 e a sessão expira após 24 horas. É uma simulação executada no navegador, sem garantias de segurança de um servidor real; use apenas dados fictícios. Cada conta possui um carrinho independente. Ao autenticar, o mock mescla os itens do visitante até o limite disponível; eventuais quantidades excedentes permanecem no carrinho de visitante.

A consulta de sessão retorna `null` com status 200 para visitantes; uma sessão expirada, inválida ou divergente continua retornando 401. No build de produção, os logs informativos do MSW ficam desativados; falhas e avisos continuam disponíveis no navegador.

Quando uma sessão expira, a aplicação limpa o cache privado e retorna ao login. O destino é retomado após autenticação; no pagamento, os campos editados, a carteira escolhida e a chave da tentativa ficam na sessão da aba, por usuário. A carteira precisa ser conectada novamente e os dados revisados antes do envio. Para simular expiração, use `fetch('/api/__mock/expire-session', { method: 'POST' })`; a próxima operação privada ou verificação de sessão mostrará o login. Para expirar no envio do pedido, use `localStorage.setItem('kurio:scenario:expire-on-next-order', '1')` antes de confirmar.

Favoritos são vinculados à conta e podem ser alterados no detalhe ou nos cards do catálogo mobile. Para simular uma falha transitória na próxima alteração, execute no console do navegador `localStorage.setItem('kurio:scenario:favorite-fail-once', '1')`; a interface desfaz a alteração otimista e permite uma nova tentativa.

As rotas `/perfil` e `/carteiras` exigem login e preservam o destino ao autenticar. O perfil inclui avatar (PNG, JPEG ou WebP de até 250 KB) e alteração de senha. O e-mail do perfil é de contato e não altera o e-mail usado para entrar. As carteiras principal e secundária são simuladas e vinculadas à conta; endereços Ethereum/Polygon devem conter 40 dígitos hexadecimais após `0x`, e Solana aceita endereços Base58.

O pagamento exige uma carteira cadastrada, simula sua conexão e solicita revisão dos dados e valores. O pedido usa uma chave de idempotência, revalida o carrinho, a carteira e a cotação no mock e conserva um recibo imutável por conta. A tentativa fica na sessão do navegador para recuperação após refresh ou timeout. Para reproduzir cenários, defina no console `localStorage.setItem('kurio:scenario:payment-declined', '1')` para recusar pagamentos, `localStorage.setItem('kurio:scenario:wallet-refused', '1')` para recusar conexão ou `localStorage.setItem('kurio:scenario:order-timeout-once', '1')` para atrasar uma resposta após criar o pedido. Remova as duas primeiras chaves para voltar ao sucesso.

No checkout, as redes disponíveis correspondem às carteiras cadastradas; mudar a carteira ou rede exige nova conexão. No mobile, “Confirmar compra” conecta a carteira simulada e abre uma revisão dos itens, dados e valores; a compra só é enviada após a confirmação nessa revisão. Os dados podem ser editados no diálogo de revisão. Opções de provedor sem carteira cadastrada ficam indisponíveis. A alteração dos dados do colecionador invalida a revisão anterior. O componente de botão segue o padrão do [shadcn/ui](https://ui.shadcn.com/docs/components/radix/button), adaptado à identidade visual com utilitários Tailwind.

O pedido começa pendente e muda para confirmado ou recusado na simulação. Enquanto estiver pendente, uma nova compra para a mesma conta é bloqueada; a página do pedido acompanha o resultado e pode ser aberta novamente após refresh ou reconexão. Para prolongar o estado pendente, use `localStorage.setItem('kurio:scenario:pending-duration-ms', '9000')` (de 500 a 30000 ms). O mock reavalia o prazo quando o pedido é consultado, inclusive após recarregar a aba.

O detalhe permite selecionar edição e quantidade; o carrinho, a cotação e os pedidos mantêm as edições separadas. O mock reserva a disponibilidade de cada edição quando cria um pedido pendente, mantém a redução após confirmação e devolve as edições após recusa. Alterações de disponibilidade são versionadas, persistidas e anunciadas por `nft.updated`; a reprodução de uma chave de idempotência não reserva novamente. O recibo conserva os valores e dados da compra. A galeria aceita múltiplas imagens e permite ampliação; usa as artes individuais exportadas quando disponíveis. As miniaturas adicionais exportadas do Emerald Ape mostram a mesma vista, por isso não são apresentadas como imagens distintas. O checkout apresenta campos adicionais do colecionador e as carteiras cadastradas. A conexão, transação e dados são simulados; nenhuma carteira real é acessada.

## Tempo real simulado

O cliente usa `socket.io-client` com transporte WebSocket; o MSW intercepta a conexão e `@mswjs/socket.io-binding` faz a codificação Socket.IO. Os eventos `nft.updated` e `order.updated` contêm ID estável, recurso e versão; eventos antigos ou repetidos são descartados e dados ativos são reconciliados via REST na conexão, no evento e na reconexão. Pedidos são vinculados à sessão atual. O checkout fica bloqueado durante a sincronização ou desconexão e exige nova revisão se os dados mudarem.

Se uma reconciliação falhar enquanto o socket estiver conectado, o cliente informa o problema e tenta novamente, começando em um segundo e aumentando o intervalo até dez segundos. O checkout continua bloqueado até a sincronização ser concluída.

Para simular uma atualização de NFT no console da aplicação:

```js
fetch('/api/__mock/nft', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: '1', price: '2.5', available: 5 }) })
```

Para alterar a disponibilidade de uma edição específica, inclua `editionId` (por exemplo, `'1-10'`) no corpo da requisição; sem esse campo, o cenário usa a edição `1/50`. Use `fetch('/api/__mock/disconnect', { method: 'POST' })` para interromper a conexão e testar a reconciliação. A implementação do servidor de eventos vive na própria aba, não é um servidor compartilhado entre abas ou dispositivos e não reproduz todos os recursos do Socket.IO. O armazenamento local não fornece transações entre abas: compras simultâneas em abas diferentes não têm exclusão mútua garantida.

### Cenários de rede e reset

O MSW é iniciado por padrão, inclusive no build de demonstração. Para desativá-lo quando houver uma API compatível, configure `VITE_ENABLE_MOCKS=false` antes de iniciar ou gerar o build. Sem essa API externa, a aplicação não terá dados.

No console do navegador, configure um cenário para um caminho exato da API (o padrão é `/api/nfts`):

```js
fetch('/api/__mock/scenario', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ mode: 'slow', path: '/api/nfts' }),
})
```

Os modos são `normal`, `slow` (2 s), `offline` (erro de conexão), `http400`, `http500` (HTTP 503), `timeout` (11 s, acima do limite de 10 s do Axios), `out-of-order` (requisições alternam entre 2 s e 50 ms) e `invalid-response` (HTML inesperado com status 200). O cliente valida o contrato do catálogo antes de usá-lo, exibindo uma opção de recuperação para respostas inválidas. A latência normal do handler também é aplicada. O cenário persiste após refresh; reconfigurá-lo reinicia a sequência de latências. Os controles `/api/__mock/*` não são afetados.

Para restaurar os dados iniciais, execute `await fetch('/api/__mock/reset', { method: 'POST' })` e recarregue a aplicação. O reset remove as chaves `kurio:` dos armazenamentos local e da sessão da aba atual, cancela os temporizadores de pedidos e interrompe o socket; outras chaves não são alteradas. Outras abas devem ser fechadas ou recarregadas, pois sua memória, timers e armazenamento de sessão são independentes.
