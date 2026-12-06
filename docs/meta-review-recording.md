# Roteiro de gravação — reenvio à análise da Meta

A rejeição recebida informa que o caso de uso é permitido, mas o vídeo não demonstrou a experiência completa. A interface em inglês é parte da correção; ela sozinha não resolve a análise.

## Antes de gravar

1. Abra https://wetrack-psi.vercel.app/app?lang=en e confirme English no seletor. Configure também Facebook e navegador em inglês.
2. Use uma operação de teste e uma conta de anúncios à qual o perfil tem acesso suficiente. Evite mostrar dados pessoais de clientes.
3. Prepare uma campanha pausada de teste. Para demonstrar alterações reais, prefira renomear essa campanha e restaurar o nome, sem ativar entrega ou aumentar gastos.
4. Grave em 1920×1080, com zoom que permita ler os textos. Mova o cursor devagar e espere os resultados carregarem.
5. Use legendas em inglês, sincronizadas com cada ação. Mostre a autorização da Meta e o resultado dentro da WeTrack. Não substitua esse fluxo por telas de token manual.
6. Garanta que as credenciais e instruções fornecidas no formulário permitam ao avaliador repetir exatamente o fluxo. Não coloque senhas neste roteiro ou em arquivos versionados.

## Vídeo 1 — ads_read (aproximadamente 3 minutos)

| Trecho    | O que gravar                                                                                                                                                   | Legenda sugerida em inglês                                                                                |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 0:00–0:20 | WeTrack em inglês; abra Integrations e Meta Ads.                                                                                                               | WeTrack helps advertisers view campaign performance and connect advertising costs with sales attribution. |
| 0:20–1:20 | Clique Connect with Facebook, abra a conexão neste navegador, faça o fluxo completo da Meta, selecione os ativos e conceda os acessos. Mostre cada etapa real. | The user connects their own Meta account and grants access to the advertising accounts they manage.       |
| 1:20–1:50 | Retorne à WeTrack, atualize as contas e selecione a conta de teste desta operação.                                                                             | The user selects the ad account to include in this workspace.                                             |
| 1:50–2:40 | Sincronize os dados e abra campanhas, conjuntos e anúncios. Mostre nomes, status e métricas reais retornadas pela Meta. Escolha um período com dados.          | With ads_read, WeTrack reads the selected account's advertising structure and performance metrics.        |
| 2:40–3:00 | Mostre a correspondência com a mesma conta e período no Ads Manager, se necessário.                                                                            | These results come from the connected Meta ad account.                                                    |

Se a Meta apresentar um fluxo diferente por configuração do Business Login, grave o fluxo que realmente aparecer. Não invente telas de consentimento ou afirme que uma permissão foi concedida sem evidência.

## Vídeo 2 — ads_management (aproximadamente 3 minutos)

Repita a conexão e autorização completa, ou inclua esse trecho no início deste vídeo para que ele seja compreensível sozinho.

1. Abra o gerenciamento de campanhas da conta conectada e selecione a campanha pausada de teste.
2. Abra o editor da entidade Meta. Explique o botão e o campo antes de clicar.
3. Altere somente o nome, por exemplo adicionando “Review test”, e salve a alteração na Meta.
4. Espere a confirmação, atualize a lista e mostre o novo nome. Confira a mesma entidade no Ads Manager.
5. Restaure o nome anterior e mostre o resultado persistido.

Legendas sugeridas:

- “With ads_management, the user can edit advertising entities in their connected Meta ad account.”
- “This action updates the campaign in Meta. It is different from enabling a campaign only inside the WeTrack workspace.”
- “After saving, WeTrack refreshes the entity and displays the updated name.”

Não use apenas o botão de ativar/pausar uma campanha local da WeTrack como prova de escrita na Meta. Demonstre uma alteração confirmada pela API na entidade Meta. Se a configuração da conta impedir a escrita, resolva esse acesso antes da gravação.

## Vídeo 3 — Pages e publicações

O App Review exigiu `pages_read_engagement` no pedido de `ads_management`. Para validar o fluxo, adicione `pages_show_list` e `pages_read_engagement` à configuração existente do Facebook Login para Empresas. Use um perfil com papel no app e acesso a uma Página de teste com publicações. Reconecte o perfil para que o novo consentimento inclua as duas permissões.

1. Em inglês, mostre o login no WeTrack, abra **Integrations → Meta Ads** e grave o consentimento na Meta.
2. De volta ao WeTrack, abra **Facebook Pages → Load Pages**. Mostre a lista retornada e escolha a Página de teste. Esse é o uso de `pages_show_list` em `/me/accounts`.
3. Mostre as publicações da Página selecionada, a data, a contagem de compartilhamentos quando disponível e **View on Facebook**. Esse é o uso de `pages_read_engagement` em `/{page-id}/published_posts`. A lista ajuda a identificar conteúdo publicado que vale considerar para divulgação na mesma área em que o anunciante acompanha seus anúncios.

## Observações para o formulário

Descreva em inglês, por permissão, o benefício, os passos reproduzíveis, a conta/ativo de teste e onde o resultado aparece. Use apenas fatos confirmados pela sua gravação.

Modelo para ads_read:

“WeTrack uses ads_read to retrieve the advertising structure and performance metrics of ad accounts selected by the user. Open Integrations → Meta Ads, connect with Facebook, complete authorization, select the test ad account, synchronize it, and open Campaigns to inspect the imported results.”

Modelo para ads_management (ajuste aos botões efetivamente visíveis):

“WeTrack uses ads_management to let an authorized advertiser edit entities in their own connected Meta ad account. After connecting the test account, open the Meta entity editor for the paused test campaign, change its name, save, and refresh. The updated name is persisted in Meta and can be verified in Ads Manager.”

O acesso por token é uma alternativa avançada existente. Se ele for o caso de uso submetido, explique explicitamente se é servidor a servidor ou usa usuário do sistema, conforme a rejeição. Isso não substitui a demonstração do uso efetivo de cada permissão.

## Revisão final

Assista aos vídeos sem áudio: as legendas devem explicar toda a ação. Confira interface em inglês, consentimento completo, resultado real por permissão, correspondência entre vídeo e observações, acesso reproduzível pelo avaliador e ausência de informações privadas desnecessárias.

Referências oficiais consultadas:

- https://developers.facebook.com/docs/app-review/submission-guide/common-mistakes
- https://developers.facebook.com/docs/resp-plat-initiatives/app-review/introduction
