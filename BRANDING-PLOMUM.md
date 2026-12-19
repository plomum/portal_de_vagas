# Branding Plomum — portal de vagas (Plomum People)

Data: 2026-12-19 · Fonte obrigatória: Manual de Marca e Design System Plomum v2.1
(`~/workspace/user/files/Plomum_-_Manual_de_Marca_e_Design_System_0_c5fl.md`).
Escopo: identidade aplicada no código local (fork `plomum/portal_de_vagas`), poda do
bundle Workers. **Nenhum deploy feito, nenhum segredo exposto.**

## O que o manual manda (extraído)

- Cores: Azul Elétrico `#2F63FF` (ação/links/foco), Ciano `#22CCE6` (dados/IA),
  Verde Fluxo `#12B076` (sucesso), Grafite `#14171B`, Branco. Escalas e papéis
  Material 3 da seção 8.3 (primary/on-primary, tertiary verde 700, info ciano 700,
  superfícies chumbo, outline/outline-variant). Contraste AA sempre.
- Gradiente Fluxo `135deg #2F63FF → #22CCE6 → #12B076`: só símbolo, faixas finas
  de assinatura e grafismos. Nunca em botões, textos ou fundo de formulário.
- Proporção: 80% neutros, 15% azul, 5% ciano/verde.
- Tipografia: Geist (interface/texto) e Geist Mono (números/dados/rótulos), pesos
  400/500/600 (700 só números de destaque), `font-display: swap`, self-hosted.
  E-mail: Arial.
- Forma: cards 12px (`shape-md`), painéis/modais 16px (`shape-lg`), campos 8px,
  botões e chips pill (`shape-full`). Hierarquia por superfície, não sombra.
- Claro em páginas públicas/documentos/formulários; escuro em peças de marca e
  painéis. Seguir `prefers-color-scheme` com seletor manual (já existia).
- Motivo gráfico único por composição: células, órbitas ou linhas de fluxo
  1–2px, opacidade 8–20% como fundo.
- Logo: assinatura oficial `plomum_dark.svg` (fundo claro) / `plomum_light.svg`
  (fundo escuro), símbolo `icon_dark/light.svg`, servidos em cdn.plomum.com.
  Nunca redesenhar, recolorir, redigitar ou distorcer. Mínimo 120px de largura
  na assinatura, área de proteção de 1/4 da altura do símbolo.
- Voz: clara antes de técnica, benefício primeiro, "você", sem gírias, **sem
  emojis**, frases de 15–20 palavras, títulos em sentence case, português
  primeiro. Botões com verbo. Nada de "100% seguro".
- Nome em texto corrido: "Plomum"; minúsculas só no logotipo desenhado.

## Arquivos alterados

| Arquivo | Mudança |
|---|---|
| `apps/web/src/app/globals.css` | Retema completo claro+escuro nos papéis do manual: primary Azul Elétrico (antes tinta preta), superfícies chumbo 50/branco, texto grafite/chumbo 900, secundário chumbo 600, bordas outline-variant chumbo 200, sucesso verde 700, info ciano 700, erro vermelho 700, gráficos na paleta categórica do manual (azul, ciano 500, verde, âmbar, chumbo), sidebar/portal em grafite, board público com primary azul. Escuro: superfície grafite, primary azul 300/on azul 950, tertiary verde 400, info ciano. Raios: card 12px, botão pill. Sombras em grafite. Tokens `--pl-*` oficiais + utilitários `.pl-flux-band` (faixa fina Fluxo) e `.pl-cells`/`.pl-cells-fade` (motivo células) ao final do arquivo. Aliases legados (`--pine`, `--sage`, `--lime`…) reapontados para os papéis Plomum, então toda a UI existente herda sem tocar em componente. |
| `apps/web/src/app/layout.tsx` | Geist Sans + Geist Mono via pacote `geist` (antes Instrument Sans local); título "Plomum People"; favicon símbolo oficial; theme-color chumbo 50/grafite. |
| `apps/web/public/plomum/*.svg` | Assinaturas e símbolos oficiais baixados de `cdn.plomum.com/images/svg/` sem alteração: `plomum_dark.svg`, `plomum_light.svg`, `icon_dark.svg`, `icon_light.svg`. |
| `apps/web/src/features/auth/branding.server.ts` | Fallback sem workspace: nome "Plomum People", logo assinatura oficial fundo claro, tagline "Inteligência que sustenta." |
| `apps/web/src/app/(auth)/_components/auth-shell.tsx` | Fallback do lockup de login usa a assinatura oficial Plomum. |
| `apps/web/src/features/career-page/theme.ts` | Accent padrão Azul Elétrico, canvas escuro grafite, raios do manual (card 12, campo 8, botão pill). |
| `apps/web/src/features/career-page/config.ts` | Presets playful/showcase sem amarelo/creme: fundo branco/chumbo 50, accent azul. |
| `packages/emails/src/templates/theme.ts` | Paleta de e-mail nos papéis Plomum (canvas chumbo 50, texto grafite, brand azul, sage→primary-container, rust→erro), sombra em azul/grafite, Arial mantido (manual para e-mail). |
| `packages/emails/src/templates/EmailLogo.tsx` | Logo de e-mail: PNG oficial `cdn.plomum.com/images/png/plomum_dark.png` (145×40), monograma de fallback em azul/branco, link "Powered by" em azul. |
| `deploy/people-plomum/career-page-plomum.json` | Seed da página pública de carreiras em pt-BR na voz da marca (ver abaixo). |
| `apps/web/next.config.ts` + `apps/web/cloudflare/models-snapshot-stub.json` | Poda do bundle Workers (ver abaixo). |
| `CHANGELOG.md` | Entradas em `[Unreleased]` (regra do repo). |
| `apps/web/src/i18n/config.ts` | Só comentário: default segue `en` (mudar quebra testes e defaults do upstream); pt-BR entra pelo seed de carreiras e pela negociação Accept-Language/cookie. |

Observação: `apps/web/src/i18n/catalogs-workers.ts` já tinha alteração não
commitada da preparação anterior (catálogos como assets); não foi tocada aqui.

## Página de carreiras — textos (pt-BR, voz da marca)

Seed pronto em `deploy/people-plomum/career-page-plomum.json`, para aplicar em
`workspaceSettings.careerPageConfig` após o primeiro acesso:

- Nome público: **Plomum People** (já nas vars do wrangler preparado:
  `HARLY_APP_NAME=Plomum People`, `HARLY_ORG_NAME=Plomum`,
  `EMAIL_FROM=Plomum <vagas@plomum.com.br>`).
- Hero: "Construa com a Plomum" + subhead benefício primeiro, CTA
  "Ver vagas abertas", eyebrow "Plomum People", logo à esquerda com nome.
- Intro: startup de Belo Horizonte, agentes integrados aos sistemas existentes,
  segurança/governança/resultado mensurável; chips de local e slogan.
- Valores: "Clareza primeiro", "Sólido e honesto", "A pessoa decide",
  "Companheirismo" (valores do manual).
- Processo: Candidatura → Triagem → Conversa → Decisão, com formalização do
  estágio com a instituição de ensino na etapa final.
- CTA final e SEO: título "Carreiras · Plomum", descrição 140–160 caracteres,
  favicon símbolo oficial. Tema claro, fundo branco, accent azul, fonte sans.

## Poda do bundle Workers

Antes: upload **65.767 KiB** (limite 65.536 KiB), excedia por 231 KiB.
Depois: **61.076,62 KiB / gzip 17.439,41 KiB** — `check:workers` **passa**,
com folga de ~4.459 KiB.

Cortes (só no build Workers, via `NormalModuleReplacementPlugin` em
`next.config.ts`, padrão já usado pelo upstream para shiki/catálogos):

1. `src/lib/ai/models-snapshot.json` (755 KiB) → stub vazio
   (`cloudflare/models-snapshot-stub.json`). É só fallback offline do catálogo
   de modelos de IA; no Workers a busca ao vivo em models.dev continua. Sem
   rede e sem cache, a lista de modelos fica vazia em vez de desatualizada.
2. Catálogos de e-mail es/de/fr/nl-NL → en (portal opera pt-BR + en; outros
   idiomas de e-mail caem para inglês). Catálogos web já iam como assets.

O handler caiu de ~59 MB para 56,27 MB. Nenhuma feature removida da interface.

## Verificação

- `pnpm --filter web build:workers`: **OK** (OpenNext completo, `.open-next`
  gerado; CSS compilado contém `#2f63ff`). Build levou ~18 min nesta máquina.
- `pnpm --filter web check:workers`: **OK**, Total Upload 61.076,62 KiB.
- Testes focados: `career-page/config.test.ts` + `seo.test.ts` — 23/23 verdes.
  (Uma primeira tentativa de `defaultLocale=pt-BR` quebrou 4 testes de
  defaults; revertida, ver tabela.)
- `typecheck` completo: **não concluído** — rodou >8 min sem terminar nesta
  máquina (1,5 CPU) e foi interrompido; o build Workers compila com
  `ignoreBuildErrors` do upstream. Rodar no CI do fork antes do deploy.
- Screenshots: sem navegador headless nesta máquina e sem banco para subir o
  app; telas descritas abaixo em vez de capturadas.

## Telas alteradas (descrição)

- **Login/auth**: fundo chumbo 50, card branco 16px, assinatura oficial Plomum
  no topo (ou logo do workspace), botão principal pill azul, foco azul.
- **Dashboard (claro)**: canvas chumbo 50, cards brancos 12px com borda
  chumbo 200, ação principal azul, seleção/nav em azul 50/100, sucesso verde,
  links azuis. **Escuro**: grafite, superfícies chumbo 925/900, primary azul
  300 com texto azul 950.
- **Página pública de carreiras**: tema claro branco, accent azul nos botões
  pill e destaques, cards 12px; seed pt-BR acima.
- **E-mails**: card branco sobre chumbo 50, logo PNG oficial, botão/link azul,
  texto grafite/chumbo, Arial.

## Pendências

1. Aplicar o seed de carreiras e cadastrar as 7 vagas de estágio no primeiro
   acesso (workspace ainda não existe; depende do deploy).
2. Logo do workspace no painel: subir a assinatura oficial (fundo claro) e a
   variante escura na configuração de branding/sidebar, para dashboard e
   e-mails usarem a peça oficial também logado.
3. `typecheck` e suíte completa no CI do fork; QA visual claro/escuro e
   mobile após o deploy (contraste AA dos papéis já vem do manual).
4. Motivo células/faixa Fluxo: utilitários prontos (`.pl-cells`,
   `.pl-flux-band`), ainda não aplicados em hero/login — aplicar um único
   motivo por composição no refinamento visual pós-deploy.
5. Fontes antigas (`src/app/fonts/instrument-sans`, `onest`) ficaram no repo
   sem uso; remover em commit próprio se o fork não for sincronizar com o
   upstream. Ícones Material Symbols do manual não foram trocados (app usa
   Lucide); decisão de produto, não de tema.
6. Deploy continua dependendo do restante da implantação (Postgres, R2,
   Resend, segredos) — ver `IMPLANTACAO-PEOPLE-PLOMUM.md`. Workers Paid já
   confirmado por Pedro.

## Correcao 2026-12-19 (tarefa A): contraste e remocao de Harly da interface

Causa do painel esquerdo ilegivel no /setup: o painel usava `bg-pine`, alias
legado que no tema escuro resolve para quase-branco (`--pine: var(--near-ink)`)
mantendo texto branco; no claro, blobs `sage/lime` claros sobre o azul
derrubavam o contraste do texto secundario. Correcao: paineis de marca
(setup/enter) em Grafite fixo `#14171B` com assinatura `plomum_light.svg`,
grafismo azul/ciano/verde de baixa opacidade, faixa Fluxo na base, texto
branco/branco-75/branco-70 (AA calculado, ver relatorio da tarefa); superficies
claras usam `plomum_dark.svg` com troca `dark:` (mobile setup/enter, convite,
join, no-workspace, setup-2fa, rodape de carreiras). Portal do candidato:
painel grafite fixo (cor do workspace so como grafismo) e scrim grafite 70%
sobre imagem. Catalogos pt-BR/en: 152 strings por idioma sem marca Harly
(Plomum / Plomum People / Assistente Plomum), preservando chaves, tags ICU e
identificadores funcionais (`HARLY_*`, comandos `harly update/updater`,
placeholder de webhook). Alvos de 48px nos botoes/campos/links dessas telas;
tokens `--faint-ink/--quiet-mist` ajustados para AA.
