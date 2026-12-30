# Pacote final — home WR (30/12/2026)

Branch isolada, sem publicação. Base: main do site (Etapa 3).

## Alterações
- Contato nativo, com quatro campos equivalentes ao formulário atual: nome, empresa/atividade opcional, WhatsApp com DDD ou e-mail, processo. HTML responsivo, labels, feedback acessível, navegação por teclado e fallback explícito ao Google Forms ou e-mail. Sem iframe.
- RadarClientes PRO como oferta discreta dentro de soluções, R$ 97,00 (pagamento único, licença vitalícia), CTA somente à página dedicada /radarclientes/. O checkout depende de QA e ativação independente; não há link de pagamento na home.
- Instagram, LinkedIn, YouTube e TikTok no rodapé. URLs já presentes nos Termos e na Privacidade publicados. Rotina+ e preços dos serviços, identidade visual, política/consentimento e analytics existentes preservados.

## Contrato de captação
- O formulário vem intencionalmente desligado: `data-enabled="false"`, `data-sitekey=""`. Não publicar a home nesse estado (apenas protótipo). O formulário atual continua ativo e nenhuma submissão foi realizada.
- Após QA e autorização, configurar apenas a chave **pública** do Turnstile e mudar o atributo de ativação. Frontend só ativa na origem https://wrgestao.com, para o endpoint fixo https://contato.wrgestao.com/api/contato (subdomínio dedicado, CORS restrito, sem alteração do DNS apex).
- Body JSON exato: idempotency_key, nome, empresa, contato, processo, website, turnstile_token. Token de verificação novo em cada envio/retry, action wr_contact. O desafio é carregado apenas ao interagir com o formulário, independentemente das estatísticas opcionais.
- Envio só confirmado com HTTP 200 {ok:true,status:"recebido"}; retry conserva o UUID e os dados na memória da página, sem gravá-los em storage, sem recarregar; 400 permite corrigir os campos, 409 bloqueia novo envio e orienta contato por e-mail. Não há retry automático, envio por GET ou mock publicável.
- Antes do merge: validar Worker, CORS, Turnstile, CRM+painel/Zoho 1 vez cada em QA autorizada, dedup/recusa e revogação de analytics. Confirmar link de checkout do Radar ativo, sem compra real; preservar antigo Google Form até prova ponta a ponta. Conferir política de privacidade quanto à proteção anti-spam e novo canal de captação.

## QA
- PASS: Node `node _testes/contact-mock.mjs` (desligado/nenhum envio, Turnstile mock, formato telefone/e-mail, JSON exato, retry 503/rede com mesmo UUID e token novo, 400 permite correção, 409 bloqueia, sucesso limpa campos, sem requisição real).
- PASS: sintaxe JS e teste estático de HTML (IDs únicos, labels associados, 4 campos + honeypot, proteção por configuração, fallback ativo como link, sem iframe, link dedicado Radar).
- PENDENTE: `python _testes/home-contato.py` no ambiente Chromium do Claude (320/390/1440 px, todas as requisições interceptadas, sem produção, Turnstile/API mocks, recusar estatísticas, sem scroll lateral, sem storage de PII). Opcional `WR_UI_SCREENSHOTS=1`, `CHROMIUM=/caminho/executavel`.
- O Chromium na nuvem da Ruby não possui binário e o download oficial retornou HTTP 403. Navegador remoto não acessou servidor localhost isolado. Não afirmar PASS visual ou axe nesta rodada. Requer suíte browser e axe no ambiente já usado pelo Claude.
- Nenhum deploy, nenhum checkout, nenhum lead ou e-mail real. R$0.

## Rollback
Antes de publicar, descartar branch. Depois de publicar, reverter o commit/merge do site e manter rota nova desabilitada; o Google Form e o mecanismo anterior de captação continuam intactos até a aceitação completa.

## Gate SEO Radar — somente depois da ativação
Branch `etapa-final/seo-radar-ativo-20261230` acrescenta RadarClientes PRO às descrições da home (meta, Open Graph, Twitter e Organization JSON-LD), sem alterar a canonical, inserir checkout ou declarar disponibilidade de compra. O sitemap mantém os quatro destinos existentes e acrescenta `https://wrgestao.com/radarclientes/`, sem inventar a data de atualização.

**Não publicar esta branch antes de**: checkout a R$97 e licença validados (sem compra real não autorizada); página dedicada ativa publicada, HTTP 200 e canonical correta; ausência de `noindex` ou bloqueio de indexação no HTML/headers/robots. Se o Radar estiver pausado, manter sitemap anterior com quatro destinos. A reativação do produto e o fluxo de contato nativo devem cumprir seus próprios critérios de QA. Não publicar branch de home com formulário desabilitado. Após a ativação, conferir sitemap com cinco URLs únicas, descriptions equivalentes e canônicas. Nenhuma alteração em produção nesta etapa.
