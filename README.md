# Distrito 47

RPG urbano de navegador com contas, gangues e ranking compartilhado. A rota `/solo` abre o protótipo com progresso local.

## Desenvolvimento

Use Node.js 24 e PostgreSQL. Execute `npm ci`, copie `.env.example` para `.env` e configure `DATABASE_URL`. Inicie com `node --env-file=.env local.mjs`. O servidor cria as tabelas na primeira conexão.

## Vercel

Configure `DATABASE_URL` no ambiente de produção. O frontend é servido a partir de `public/` e a API usa uma Vercel Function.

Para ativar Google, configure `APP_ORIGIN` com a origem pública do projeto e preencha `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`. No cliente OAuth do Google, autorize a URI `<APP_ORIGIN>/api/google-callback`. A conta Google recebe seu próprio perfil de jogador.
