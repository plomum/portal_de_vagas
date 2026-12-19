# MCP e assistente — Plomum People

## Assistente (dentro do painel)
- Fica no painel administrativo, atrás do Cloudflare Access.
- Responde sobre candidatos, vagas, pipeline e relatórios usando as permissões de quem está logado.
- Não aplica mudanças silenciosamente: ações que alteram dados ou enviam e-mail pedem confirmação.
- Requer chave de IA configurada no workspace; sem ela, o assistente fica indisponível e o resto do portal funciona normalmente.

## Conector MCP (agentes externos)
- Endpoint remoto: `https://people.plomum.com/mcp` (streamable HTTP, OAuth 2.1 com PKCE).
- Conectar: painel → Configurações → Agentes de IA (MCP) → copiar a URL → adicionar como servidor MCP remoto no cliente (Claude, ChatGPT, Cursor, VS Code etc.) → aprovar na tela de consentimento.
- O agente nunca tem mais acesso que a pessoa que conectou: cada chamada roda com o papel e as permissões dela, nos escopos aprovados.
- Ferramentas cobrem candidatos/pipeline, vagas, mensagens, entrevistas, ofertas, documentos, tarefas, relatórios, automações e configurações selecionadas.
- Controle: quem tem `mcp:manage` liga/desliga o MCP do workspace, restringe clientes e revoga conexões; quem tem `mcp:use` conecta e revoga as próprias.
- Segurança: tokens de acesso de 15 min, refresh rotativo, conexão expira em 90 dias, trilha de auditoria por chamada, rate limit por pessoa/cliente.
- Não colocar Cloudflare Access nem regras de bot na frente de `/mcp`, `/oauth/*` e `/.well-known/*`: a autenticação é o OAuth do próprio MCP.
