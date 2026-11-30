# Arquitetura e contratos

## Organização e navegação

- `src/main.tsx` define as rotas TanStack Router, o catálogo e o carrinho. Busca, coleção, rede, faixa de preço, destaque, ordenação e página integram a URL. As rotas privadas consultam a sessão antes de carregar; destinos e filtros são preservados quando uma sessão expira.
- `src/account.tsx` contém perfil e carteiras; `src/checkout.tsx`, pagamento e recibo. `src/api.ts` concentra o Axios e os contratos de transporte; `src/types.ts` define os tipos compartilhados.
- `src/mocks/` implementa os handlers MSW, cenários, autenticação e transporte de eventos. O MSW inicia antes da interface, inclusive no build padrão; `VITE_ENABLE_MOCKS=false` desativa a simulação.

## REST simulado

As rotas usam o prefixo `/api`. Valores em ETH são strings decimais com até 18 casas; `src/money.ts` converte para inteiros com `bigint` durante os cálculos. Erros retornam `{ message: string }`; o cenário de rede também pode simular falha sem resposta HTTP. O cliente valida a estrutura do catálogo em tempo de execução antes de renderizá-lo, tratando respostas inesperadas como erro recuperável.

| Recurso | Operações e principais dados |
| --- | --- |
| Sessão | `GET /session` retorna o usuário ou `null` para visitantes; uma sessão expirada, inválida ou divergente retorna 401. `POST /session` recebe `email` e `password`; `DELETE /session` encerra a sessão; `POST /users` (`name`, `email`, `password`) cria usuário e sessão. |
| Catálogo | `GET /nfts` aceita `q`, `collection`, `network`, `tab`, `minPrice`, `maxPrice`, `sort` e `page`; retorna itens, total, paginação e contagens. `collection` e `network` aceitam valores separados por vírgula: dentro de cada grupo basta corresponder a uma opção; grupos distintos são combinados entre si. `GET /nfts/:id` consulta um NFT. |
| Favoritos | `GET /favorites`; `PUT /favorites/:id` recebe `favorite` e `userId`. |
| Carrinho | `GET /cart`; `PUT /cart/:id` recebe `quantity` e `editionId`; `DELETE /cart/:id` recebe `editionId` na query. |
| Cotação | `POST /quote` recebe `coupon` e retorna `subtotal`, `discount`, `networkFee`, `total` e `coupon`. |
| Pedidos | `POST /orders` recebe `OrderInput` e o cabeçalho `Idempotency-Key`; `GET /orders/pending` e `GET /orders/:id` retornam o estado e o snapshot do pedido. |
| Conta | `GET`/`PUT /profile`; `PUT /password`; `GET /wallets`; `PUT /wallets/:slot`; `POST /wallet-connection` simula a conexão. |

O mock usa 400 para dados malformados, 401 para sessão ausente ou alterada, 403 para conexão de carteira recusada, 404 para recurso inexistente, 409 para conflitos e 422 para validação. Cenários configuráveis podem produzir 400, 503, timeout ou erro de rede. Os tipos completos de NFT, edição, carrinho, cotação, perfil, carteira e pedido estão em `src/types.ts`; exemplos e configuração dos cenários estão no README.

## Estado, sessão e pedido

TanStack Query mantém cache por recurso, parâmetros e, nos dados privados, usuário. O padrão é `staleTime` de 30 segundos, uma tentativa adicional e atualização ao voltar o foco; consultas e mutations específicas podem alterar essa política. Requisições de consulta recebem `AbortSignal`. O favorito usa atualização otimista e rollback em falha. A troca ou expiração da sessão cancela consultas e remove o cache privado; o socket anterior é encerrado.

O carrinho do visitante e os carrinhos de usuários são separados no armazenamento local. No login, itens do visitante são mesclados até a disponibilidade; o excedente continua no carrinho do visitante. A cotação retornada pela API é revalidada no pedido, juntamente com itens, edição, estoque, carteira e cupom. Uma chave idempotente é preservada na sessão da aba: o mesmo conteúdo recupera o pedido e a mesma chave com conteúdo diferente gera conflito. O pedido pendente reserva estoque; recusa o devolve e confirmação remove apenas as quantidades compradas. O recibo conserva o snapshot do pedido.

A sessão simulada expira em 24 horas e usa armazenamento local. Senhas são derivadas com PBKDF2, mas a simulação roda no navegador e não oferece a segurança ou isolamento de um backend real. Use apenas dados fictícios. O armazenamento não garante exclusão mútua entre abas durante compras simultâneas.

## Eventos e reconciliação

`socket.io-client` conecta via WebSocket a um endpoint interceptado pelo MSW; `@mswjs/socket.io-binding` implementa o protocolo para a simulação. `nft.updated` e `order.updated` carregam `id`, `resourceId` e `version`; pedidos também carregam `userId`. O cliente descarta versões repetidas ou antigas e eventos de pedido de outra sessão. Em conexão, evento e reconexão, cancela consultas ativas e reconcilia catálogo, detalhe, carrinho, cotação e pedidos via REST. Falhas de reconciliação usam nova tentativa com intervalo crescente de 1 a 10 segundos; o checkout bloqueia a confirmação enquanto desconectado ou sincronizando.

O servidor simulado de eventos vive na aba: não compartilha conexões entre dispositivos nem reproduz todos os recursos de um servidor Socket.IO. Os comandos de atualização, interrupção, reset e falhas estão no README.

## Interface e limitações

As contagens dos filtros refletem os dados do catálogo simulado. É possível selecionar várias coleções e redes, combinando-as com busca, preço e demais filtros. O filtro de preço oferece controles deslizantes até 12,3 ETH e campos para informar valores exatos, inclusive acima desse limite.

Links para conteúdos fora do escopo levam a uma página em construção. No pagamento mobile, apenas provedores com carteira cadastrada podem ser selecionados; antes do envio, um diálogo apresenta os dados e valores para revisão. As conexões de carteira e os pagamentos são simulados.

As miniaturas adicionais do Emerald Ape disponíveis nos assets mostram a mesma imagem. No cabeçalho desktop, o ícone de conta usa Lucide; os ícones de busca e carrinho usam os SVGs do protótipo.

As referências visuais do Playwright foram geradas no Windows com Chromium e verificam mudanças em relação às imagens versionadas. Diferenças de sistema, fontes ou versão do navegador podem afetar a comparação. Os resultados das auditorias Lighthouse e as condições de execução estão no README e nos relatórios versionados.
