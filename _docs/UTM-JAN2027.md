# UTMs orgânicas — janeiro/2027 (distribuição a partir de 04/01)

Formato: `utm_source / utm_medium / utm_campaign / utm_content`. Só minúsculas, números, `_` e `-`; sem nome, e-mail, telefone ou sequência de 7+ dígitos.
Campanhas: `jan2027_caixa`, `jan2027_rotina`, `jan2027_radar`. Content: peça (`post_s1`, `bio`, `video_s1`, `proposta_v1`).

## Vocabulário aceito (cliente e RPC)
Valor fora da lista é descartado (o evento segue sem aquele campo). Nunca use pessoa, cliente ou proposta individual como valor.

| Dimensão | Aceito |
|---|---|
| source | linkedin, instagram, ig, tiktok, youtube, proposta, portal, app-sem-licenca |
| medium | organic_social, organic_video, document, social |
| campaign | {jan…dez}{2026–2029}_{caixa, rotina, radar} |
| content | bio, link_in_bio, post_s1–53, video_s1–53, story_s1–53, reel_s1–53, proposta_v1–9 |

`ig`, `social` e `link_in_bio` cobrem o que o Instagram acrescenta ao link da bio; `portal` e `app-sem-licenca` já existem em links internos. Nova peça fora dessas famílias exige mudar `track.js` e uma migration. Dados históricos não são alterados.

| Canal | source / medium | Caixa e margem | Rotina+ | Radar |
|---|---|---|---|---|
| LinkedIn | linkedin / organic_social | https://wrgestao.com/?utm_source=linkedin&utm_medium=organic_social&utm_campaign=jan2027_caixa&utm_content=post_s1#contato | https://wrgestao.com/?utm_source=linkedin&utm_medium=organic_social&utm_campaign=jan2027_rotina&utm_content=post_s1#rotina | https://wrgestao.com/radarclientes/?utm_source=linkedin&utm_medium=organic_social&utm_campaign=jan2027_radar&utm_content=post_s1 |
| Instagram | instagram / organic_social | https://wrgestao.com/?utm_source=instagram&utm_medium=organic_social&utm_campaign=jan2027_caixa&utm_content=bio#contato | https://wrgestao.com/?utm_source=instagram&utm_medium=organic_social&utm_campaign=jan2027_rotina&utm_content=bio#rotina | https://wrgestao.com/radarclientes/?utm_source=instagram&utm_medium=organic_social&utm_campaign=jan2027_radar&utm_content=bio |
| TikTok | tiktok / organic_social | https://wrgestao.com/?utm_source=tiktok&utm_medium=organic_social&utm_campaign=jan2027_caixa&utm_content=bio#contato | https://wrgestao.com/?utm_source=tiktok&utm_medium=organic_social&utm_campaign=jan2027_rotina&utm_content=bio#rotina | https://wrgestao.com/radarclientes/?utm_source=tiktok&utm_medium=organic_social&utm_campaign=jan2027_radar&utm_content=bio |
| YouTube | youtube / organic_video | https://wrgestao.com/?utm_source=youtube&utm_medium=organic_video&utm_campaign=jan2027_caixa&utm_content=video_s1#contato | https://wrgestao.com/?utm_source=youtube&utm_medium=organic_video&utm_campaign=jan2027_rotina&utm_content=video_s1#rotina | https://wrgestao.com/radarclientes/?utm_source=youtube&utm_medium=organic_video&utm_campaign=jan2027_radar&utm_content=video_s1 |
| Propostas | proposta / document | https://wrgestao.com/?utm_source=proposta&utm_medium=document&utm_campaign=jan2027_caixa&utm_content=proposta_v1#contato | https://wrgestao.com/?utm_source=proposta&utm_medium=document&utm_campaign=jan2027_rotina&utm_content=proposta_v1#rotina | https://wrgestao.com/radarclientes/?utm_source=proposta&utm_medium=document&utm_campaign=jan2027_radar&utm_content=proposta_v1 |

## Atribuição
- Só com aceite. Vale a UTM da URL em que a medição começa; navegação interna na mesma aba mantém a atribuição (sessionStorage). Sem aceite nada é guardado.
- No Admin, a sessão é atribuída pelo primeiro pageview do período (`utm_source`, ou origem por referrer).
- `utm_content` só é gravado após a migration 20261231000004.
- Leads não são ligados a sessões: não calcular lead ÷ sessão por canal.

## Metas semanais a validar (não são garantia)
100 visitas medidas · 10 cliques · 3 leads qualificados · 2 propostas · 1 venda. Visitas medidas contam só quem aceitou.
