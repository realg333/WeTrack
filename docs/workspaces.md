# Workspaces

Use **Novo workspace** no menu lateral ou **Criar workspace** no seletor de operação. O workspace criado é selecionado automaticamente e abre a visão geral com métricas zeradas.

Cada workspace tem campanhas, investimento, vendas, visitas, atribuição, WhatsApp, regras, taxas e preferências próprios. A seleção fica salva neste navegador. Ao trocar, a interface descarta os dados e detalhes da operação anterior, inclusive respostas de atualização que chegarem atrasadas.

Em **Configurações → Gerenciar workspaces**, é possível buscar, abrir e renomear operações. O nome também aparece no seletor e no topo da página. Nomes têm de 2 a 80 caracteres e não podem se repetir, independentemente de maiúsculas e minúsculas. A demonstração não pode ser renomeada.

## Integrações

Na criação, **Reutilizar autorização Meta** disponibiliza as contas do perfil já conectado, com todas desativadas no novo workspace. Essa opção copia somente a autorização criptografada: não importa campanhas, investimento, histórico ou seleção de contas. Não há sincronização automática das autorizações entre workspaces depois da criação.

Em **Integrações → Meta Ads**, ative somente as contas da operação e sincronize o período desejado. Conectar outro perfil ou desativar uma conta afeta apenas o workspace selecionado. Sincronizar uma conta importa o histórico do período solicitado; por isso, selecione contas e datas que pertencem à operação.

Pixels, links e webhooks são próprios de cada workspace. Crie e instale o pixel da nova operação e configure a URL de webhook correspondente no checkout. Pausar um pixel interrompe novos eventos, mantendo seu histórico. As integrações e os dados dos outros workspaces são preservados.

## API

- `GET /api/projects`: lista workspaces.
- `POST /api/projects`: recebe `name` e, opcionalmente, `reuse_meta_from`; retorna o novo workspace com status 201.
- `PATCH /api/projects/:id`: recebe `name`, preservando o identificador e o histórico.
- `GET /api/settings?project=:id` e `PUT /api/settings` com `project_id`: preferências da operação.

Todas essas rotas exigem sessão administrativa em produção. Preferências antigas continuam disponíveis no workspace original; novas operações começam com preferências independentes. A criação e a renomeação são transacionais no SQLite e no driver libSQL de produção.

## Piloto fechado de identidade

Em staging, `WETRACK_IDENTITY_PILOT=1` habilita login individual por e-mail e senha em `/app`. O provisionamento é feito pelo operador. A sessão tem validade de 24 horas, usa cookie HTTP-only e é revogada no logout. O servidor consulta o vínculo a cada leitura. `GET /api/projects` devolve apenas workspaces vinculados. `GET /api/dashboard?project=<id>` exige o ID e devolve 404 tanto para workspaces sem vínculo quanto para IDs inexistentes. A senha administrativa e as sessões antigas só funcionam no modo legado.

O painel do piloto oferece seleção de workspace, filtros e leitura da visão geral, incluindo o financeiro consolidado. `GET /api/dashboard/consolidated` aplica a mesma validação de vínculo por workspace. As demais operações administrativas e o OAuth Meta ficam fechados nesse modo. Ler o dashboard também deixa de disparar regras da operação. Os jobs internos continuam com credenciais de serviço próprias.

### Migração, backup e reversão

1. Use um staging restrito com SQLite dedicado ou banco Turso e chaves exclusivos. Inicialize o banco antes de migrar. No Turso, faça um snapshot pelo mecanismo de backup do ambiente. No SQLite, gere um backup consistente com a API `backup` de `node:sqlite` ou faça uma cópia com o serviço parado e o WAL consolidado. Preserve separadamente a chave de criptografia usada pelo banco.
2. Injete `WETRACK_ACCOUNT_EMAIL` e `WETRACK_ACCOUNT_PASSWORD` no ambiente privado do processo que roda a migração. Use esses valores apenas para provisionamento. Execute `node scripts/workspace-identity.mjs ./data/staging.sqlite migrate`. Para Turso, substitua o caminho por `--cloud` e forneça as variáveis Turso de staging ao processo.
3. A migração cria uma conta proprietária e vincula os workspaces que já existiam. Tudo ocorre na mesma transação. Reexecutar com o mesmo e-mail tem o mesmo efeito, sem alterar a senha. IDs, vendas, eventos, tokens, pixels e URLs de coleta são preservados. Para provisionar uma segunda conta em uma operação escolhida, injete o novo e-mail e senha e execute `node scripts/workspace-identity.mjs ./data/staging.sqlite member <workspace-id>`.
4. Habilite a flag apenas no staging. Verifique a lista e o dashboard com os dois logins. Em produção, deixe a flag desativada e adie a migração até validar as demais rotas administrativas.
5. Para reverter, faça backup do estado atual, desative a flag e reinicie as instâncias que usavam o modo piloto. Use `node scripts/workspace-identity.mjs ./data/staging.sqlite rollback` ou o mesmo comando com `--cloud`. A reversão remove contas, vínculos e sessões do piloto de forma transacional. A operação e a coleta continuam usando os mesmos registros. Separe a restauração completa do backup para casos de recuperação do banco inteiro, pois ela pode descartar a coleta posterior ao snapshot.

### Mapa de rotas e dados por workspace

Inventário da auditoria em `7f45f3c` com o estado deste primeiro incremento. Os caminhos abaixo são relativos a `/api`, exceto o script do pixel.

| Grupo                         | Rotas e recursos                                                                                                                                                                                                                                                                                                                                                                                               | Estado no piloto                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Sessão e visão geral          | `/session`, `/login`, `/logout`, GET `/projects`, GET `/dashboard`. O dashboard sintetiza campanhas, gasto, vendas, visitas, funil, regras e taxas da operação.                                                                                                                                                                                                                                                | Sessão individual e vínculo conferido no servidor para a lista e o dashboard.       |
| Gestão de workspace           | POST/PATCH `/projects`, `/settings`, `/fees`, `/report-columns`. A criação legada pode copiar autorização Meta de outra operação.                                                                                                                                                                                                                                                                              | Gestão fechada.                                                                     |
| Relatórios e escrita de mídia | `/ad-hierarchy`, `/sale-attribution-options`, `/sales/:id/attribution`, `/visitors[/:id]`, `/campaigns` e seus subcaminhos, `/ad-entities/:level/:id`, `/rules` e seus subcaminhos. CSV gerado no navegador a partir das respostas de visão geral, campanhas, vendas e WhatsApp.                                                                                                                               | Relatórios separados, exportações e escritas fechados.                              |
| Integrações e registros       | `/integrations`, `/pixels` e seus subcaminhos (eventos, tracking e CAPI), `/tokens`, `/platform-connections`, `/platform-receipts/:id/retry`, `/capi`, `/capi/:id/retry`, `/tracking`, `/tracking/events`, `/smart-links`, `/webinar` (conexões e pessoas) e caminhos administrativos de `/whatsapp` (conexões, contatos, vendas e onboarding). Incluem credenciais, histórico, retentativas e dados privados. | Fechados.                                                                           |
| Meta Ads e OAuth              | `/meta/connect`, `/meta/accounts/:id`, `/meta/sync`, `/meta/:project`, `/meta/entities/:level/:id`, `/meta/oauth/links`, `/meta/oauth/start/:ticket` e `/meta/oauth/callback`. O fluxo legado associa ticket, estado, conexão, contas selecionadas e estrutura importada ao workspace.                                                                                                                         | Fechados. A emissão de OAuth autorizado por vínculo fica para o próximo incremento. |
| Coleta e redirecionamento     | `/pixel.js`, `/collect/:pixel`, `/webhooks/:token` (API personalizada e conectores nativos), `/webhooks/webinar`, `/compat/utmify`, `/track-events`, `/r/:id` e `/whatsapp/webhook/{app,id}`. A operação vem do pixel/domínio, token, conexão, referência ou ativo resolvido pelo próprio endpoint.                                                                                                            | Contratos de ingestão e credenciais existentes.                                     |
| Jobs e diagnóstico            | `/internal/capi-drain` drena as filas de checkout e CAPI. `/internal/rules-run` atende o agendador externo. Node também executa workers locais e a Vercel usa `waitUntil` após ingestão elegível. `/health` é público e `/internal/storage-check` é diagnóstico administrativo.                                                                                                                                | Jobs por credencial de serviço, health disponível e diagnóstico fechado no piloto.  |
