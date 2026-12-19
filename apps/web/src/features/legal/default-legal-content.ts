/**
 * Built-in legal pages for the Plomum careers portal (people.plomum.com),
 * served until the workspace authors its own text in Legal settings.
 *
 * These policies do not exist on plomum.com, so the portal cannot link out
 * to them: the footer links internally to /legal/<slug> and every valid
 * slug must resolve from day one instead of 404ing. Authored workspace
 * content always wins over this fallback (see data.ts).
 *
 * Pure module (no server-only/db imports) so coverage is unit-testable.
 * Cross-links use /legal/... and are rewritten to the board base path by
 * LegalPageView when rendering a workspace-scoped board.
 */

export const BUILT_IN_LEGAL_SLUGS = [
  "privacy-policy",
  "terms-of-service",
  "cookie-policy",
  "security-policy",
  "candidate-notice",
  "ai-transparency-notice",
] as const;

export type BuiltInLegalSlug = (typeof BUILT_IN_LEGAL_SLUGS)[number];

const CONTACT = "contato@plomum.com";

type PageCopy = (workspaceName: string) => string;

const PT_BR: Record<BuiltInLegalSlug, PageCopy> = {
  "privacy-policy": (name) => `# Política de Privacidade

**Versão vigente:** dezembro de 2026

Esta política explica como a **${name}** trata dados pessoais de quem visita este portal de vagas, se candidata a uma oportunidade (emprego ou estágio) ou usa a área do candidato.

## Controlador e contato

A ${name} é a controladora dos dados pessoais coletados neste portal e durante os processos seletivos. Dúvidas e solicitações sobre privacidade: [${CONTACT}](mailto:${CONTACT}).

Fornecedores que tratam dados em nosso nome (hospedagem, armazenamento de arquivos, envio de e-mail e segurança) atuam como operadores, seguindo nossas instruções e obrigações de confidencialidade e segurança.

## Dados que coletamos

- Nome, e-mail, telefone e localização informados por você.
- Currículo, carta de apresentação, formação, experiência, habilidades e links profissionais.
- Respostas às perguntas da candidatura e mensagens trocadas no processo.
- Dados técnicos necessários para operar e proteger o portal, como endereço IP, navegador e dispositivo.

Não solicitamos dados pessoais sensíveis. Se você enviar algum por iniciativa própria, ele só será tratado quando houver base legal adequada.

## Finalidades e bases legais

Usamos os dados para avaliar sua candidatura, comunicar o andamento do processo, formalizar uma eventual contratação ou estágio, cumprir obrigações legais e proteger o portal. Conforme o caso, o tratamento se baseia em procedimentos preliminares relacionados a contrato, obrigação legal ou regulatória, exercício regular de direitos, legítimo interesse ou consentimento — que pode ser revogado a qualquer momento.

Não tomamos decisões exclusivamente automatizadas para aprovar ou rejeitar candidatos: decisões relevantes passam por revisão humana. Veja o [Aviso de Transparência sobre IA](/legal/ai-transparency-notice).

## Compartilhamento e transferências

Seus dados são acessíveis apenas à equipe envolvida no processo seletivo e aos operadores citados acima. Não vendemos dados pessoais. Se houver transferência internacional (por exemplo, hospedagem em nuvem), ela ocorre com mecanismo válido previsto na LGPD.

## Retenção

Mantemos os dados da candidatura pelo tempo necessário ao processo seletivo e ao cumprimento de obrigações legais. Encerrado esse período, eles são eliminados ou anonimizados, salvo hipótese legal de conservação. Manter seu perfil para futuras oportunidades depende do seu consentimento.

## Seus direitos

Você pode solicitar confirmação de tratamento, acesso, correção, anonimização, bloqueio, eliminação, portabilidade, informação sobre compartilhamentos e revisão de decisão automatizada, quando aplicável, pelo e-mail [${CONTACT}](mailto:${CONTACT}). Também pode peticionar à Autoridade Nacional de Proteção de Dados (ANPD).

## Segurança e alterações

Adotamos medidas técnicas e administrativas contra acesso não autorizado, perda ou alteração indevida, descritas na [Política de Segurança](/legal/security-policy). Podemos atualizar esta política; a versão vigente é sempre a publicada nesta página.`,

  "terms-of-service": (name) => `# Termos de Serviço

**Versão vigente:** dezembro de 2026

Estes termos regulam o uso deste portal de vagas da **${name}**: consultar oportunidades, enviar candidaturas e acompanhar o andamento pela área do candidato. Ao usar o portal, você concorda com estes termos.

## Candidaturas

- Forneça informações verdadeiras e atualizadas; candidaturas com dados falsos podem ser encerradas.
- Candidate-se apenas em seu próprio nome.
- Enviar uma candidatura não cria vínculo de emprego ou de estágio, nem garante entrevista, resposta ou contratação.
- As vagas podem ser alteradas, pausadas ou encerradas a qualquer momento.
- Vagas de estágio obrigatório dependem ainda de formalização com a instituição de ensino do estudante.

## Conta do candidato

O acesso à área do candidato é feito por link mágico enviado ao seu e-mail, sem senha. Mantenha o acesso ao seu e-mail protegido e avise-nos se suspeitar de uso não autorizado da sua conta.

## Uso aceitável

Você concorda em não tentar acessar áreas restritas, sobrecarregar ou prejudicar o portal, enviar arquivos maliciosos, automatizar candidaturas em massa ou se passar por outra pessoa.

## Conteúdo e propriedade intelectual

O portal, sua identidade visual e os textos das vagas pertencem à ${name} ou aos seus licenciadores. Os documentos que você envia (como o currículo) continuam seus; você nos autoriza a armazená-los e compartilhá-los internamente para avaliar sua candidatura, conforme a [Política de Privacidade](/legal/privacy-policy).

## Disponibilidade e responsabilidade

Buscamos manter o portal disponível e correto, mas ele é oferecido no estado em que se encontra, sem garantia de funcionamento ininterrupto. Na medida permitida pela lei, a ${name} não responde por danos indiretos decorrentes do uso do portal. Nada nestes termos limita direitos que a lei não permite limitar.

## Alterações e lei aplicável

Podemos atualizar estes termos; a versão vigente é a publicada nesta página, e continuar usando o portal significa aceitá-la. Estes termos são regidos pelas leis do Brasil.

Dúvidas: [${CONTACT}](mailto:${CONTACT}).`,

  "cookie-policy": (name) => `# Política de Cookies

**Versão vigente:** dezembro de 2026

Este portal de vagas da **${name}** usa poucos cookies. Não usamos cookies próprios de análise de audiência nem de marketing/publicidade.

## Cookies estritamente necessários

Mantêm o portal funcionando e seguro: a sessão da área do candidato (acesso por link mágico), a proteção de formulários contra abuso — incluindo a verificação anti-robô exibida no envio da candidatura — e o registro da sua escolha de cookies, guardado por até 1 ano. Sem eles, partes do portal, como o formulário de candidatura, podem não funcionar.

## Preferências no seu navegador

Tema visual e idioma ficam no armazenamento local do navegador, não em cookies de rastreamento.

## Conteúdo incorporado (embeds)

Algumas páginas podem oferecer conteúdo de terceiros incorporado, como vídeo ou mapa. Esse conteúdo só carrega se você permitir os embeds nas preferências de cookies; ao carregar, o site de origem pode definir os próprios cookies, regidos pelas políticas dele.

## Como gerenciar

Você pode rever sua escolha a qualquer momento em **Preferências de cookies**, no rodapé do portal, e também bloquear ou apagar cookies nas configurações do navegador.

Dúvidas: [${CONTACT}](mailto:${CONTACT}). Veja também a [Política de Privacidade](/legal/privacy-policy).`,

  "security-policy": (name) => `# Segurança

Esta página resume como a **${name}** protege este portal de vagas, as contas de candidatos e os dados enviados em candidaturas.

## Acesso e contas

- A área da equipe é protegida por autenticação corporativa (Cloudflare Access); não há senha de equipe neste portal.
- Candidatos entram por link mágico enviado ao e-mail cadastrado, sem senha.
- Sessões têm prazo de validade e podem ser revogadas.

## Proteção de dados

- O tráfego é criptografado com HTTPS/TLS.
- Currículos e documentos ficam em armazenamento privado, acessível apenas à equipe autorizada.
- Coletamos somente os dados necessários ao processo seletivo, conforme a [Política de Privacidade](/legal/privacy-policy).

## Relatar um problema

Encontrou uma vulnerabilidade ou algo suspeito? Avise a equipe pelo canal oficial da empresa ([${CONTACT}](mailto:${CONTACT})) antes de divulgar publicamente, para podermos corrigir com segurança.`,

  "candidate-notice": (name) => `# Aviso de Privacidade para Candidatos

**Versão vigente:** dezembro de 2026

Resumo de como a **${name}** trata seus dados como candidato. O detalhamento está na [Política de Privacidade](/legal/privacy-policy).

- **O que tratamos:** nome, contato, localização, currículo, formação, experiência, respostas da candidatura e dados técnicos de acesso.
- **Para quê:** avaliar sua candidatura, organizar entrevistas, comunicar o andamento e cumprir obrigações legais.
- **Quem vê:** apenas a equipe envolvida no processo e operadores de hospedagem, armazenamento, e-mail e segurança, sob confidencialidade.
- **Por quanto tempo:** pelo tempo necessário ao processo e a obrigações legais; futuras oportunidades só com seu consentimento.
- **Decisões:** relevantes sempre com revisão humana; veja o [Aviso de Transparência sobre IA](/legal/ai-transparency-notice).

Você pode pedir acesso, correção, eliminação, portabilidade ou informações sobre compartilhamentos pelo e-mail [${CONTACT}](mailto:${CONTACT}), e também peticionar à ANPD.`,

  "ai-transparency-notice": (name) => `# Aviso de Transparência sobre IA

**Versão vigente:** dezembro de 2026

A **${name}** pode usar ferramentas de inteligência artificial para apoiar o processo seletivo, por exemplo extraindo informações de currículos, organizando dados da candidatura e auxiliando na redação de comunicações.

- A IA não aprova, classifica nem elimina candidatos sozinha.
- Decisões relevantes são revisadas e tomadas por pessoas.
- Não usamos IA para inferir características sensíveis ou protegidas.
- Dados de candidatos não são vendidos nem usados para publicidade.

Você pode pedir informações sobre o uso de IA na sua candidatura, ou revisão humana de qualquer etapa, pelo e-mail [${CONTACT}](mailto:${CONTACT}). Veja também a [Política de Privacidade](/legal/privacy-policy).`,
};

const EN: Record<BuiltInLegalSlug, PageCopy> = {
  "privacy-policy": (name) => `# Privacy Policy

**Current version:** December 2026

This policy explains how **${name}** handles personal data when you visit this careers portal, apply for an opportunity (job or internship) or use the candidate area.

## Controller and contact

${name} is the controller of the personal data collected on this portal and during hiring processes. Privacy questions and requests: [${CONTACT}](mailto:${CONTACT}).

Providers that process data on our behalf (hosting, file storage, email delivery and security) act as processors, following our instructions and confidentiality and security obligations.

## Data we collect

- Name, email, phone and location you provide.
- Resume, cover letter, education, experience, skills and professional links.
- Answers to application questions and messages exchanged during the process.
- Technical data needed to run and protect the portal, such as IP address, browser and device.

We do not ask for sensitive personal data. If you send any on your own initiative, it is only processed where there is an adequate legal basis.

## Purposes and legal bases

We use the data to assess your application, communicate progress, formalise a possible hire or internship, comply with legal obligations and protect the portal. Depending on the case, processing relies on pre-contractual steps, legal or regulatory obligations, the regular exercise of rights, legitimate interest or consent — which can be withdrawn at any time.

We do not make solely automated decisions to approve or reject candidates: relevant decisions go through human review. See the [AI Transparency Notice](/legal/ai-transparency-notice).

## Sharing and transfers

Your data is accessible only to the team involved in the hiring process and to the processors named above. We never sell personal data. Any international transfer (for example, cloud hosting) uses a valid mechanism under Brazil's LGPD.

## Retention

We keep application data for as long as needed for the hiring process and legal obligations. After that period it is deleted or anonymised, unless a legal retention ground applies. Keeping your profile for future opportunities depends on your consent.

## Your rights

You may request confirmation of processing, access, correction, anonymisation, blocking, deletion, portability, information about sharing and review of automated decisions, where applicable, via [${CONTACT}](mailto:${CONTACT}). You may also petition Brazil's data protection authority (ANPD).

## Security and changes

We apply technical and administrative measures against unauthorised access, loss or improper alteration, described in the [Security Policy](/legal/security-policy). We may update this policy; the current version is always the one published on this page.`,

  "terms-of-service": (name) => `# Terms of Service

**Current version:** December 2026

These terms govern your use of this **${name}** careers portal: browsing opportunities, submitting applications and following their progress in the candidate area. By using the portal, you agree to these terms.

## Applications

- Provide truthful, up-to-date information; applications with false data may be closed.
- Apply only on your own behalf.
- Submitting an application creates no employment or internship relationship and guarantees no interview, reply or hire.
- Openings may be changed, paused or closed at any time.
- Mandatory curricular internship openings also depend on formalisation with the student's educational institution.

## Candidate account

Access to the candidate area uses a magic link sent to your email, with no password. Keep your email account secure and tell us if you suspect unauthorised use of your account.

## Acceptable use

You agree not to attempt to access restricted areas, overload or harm the portal, upload malicious files, automate mass applications or impersonate another person.

## Content and intellectual property

The portal, its visual identity and job texts belong to ${name} or its licensors. Documents you submit (such as your resume) remain yours; you authorise us to store them and share them internally to assess your application, as described in the [Privacy Policy](/legal/privacy-policy).

## Availability and liability

We work to keep the portal available and accurate, but it is provided as is, with no guarantee of uninterrupted operation. To the extent permitted by law, ${name} is not liable for indirect damages arising from use of the portal. Nothing in these terms limits rights that cannot be limited by law.

## Changes and governing law

We may update these terms; the current version is the one published on this page, and continuing to use the portal means accepting it. These terms are governed by the laws of Brazil.

Questions: [${CONTACT}](mailto:${CONTACT}).`,

  "cookie-policy": (name) => `# Cookie Policy

**Current version:** December 2026

This **${name}** careers portal uses few cookies. We do not use our own analytics or marketing/advertising cookies.

## Strictly necessary cookies

They keep the portal working and secure: the candidate-area session (magic-link sign-in), form protection against abuse — including the anti-bot check shown when you submit an application — and the record of your cookie choice, kept for up to 1 year. Without them, parts of the portal, such as the application form, may not work.

## Preferences in your browser

Visual theme and language are kept in your browser's local storage, not in tracking cookies.

## Embedded content

Some pages may offer embedded third-party content, such as a video or a map. It only loads if you allow embeds in the cookie preferences; when it loads, the source site may set its own cookies, governed by its own policies.

## Managing cookies

You can revisit your choice at any time under **Cookie preferences** in the portal footer, and you can also block or delete cookies in your browser settings.

Questions: [${CONTACT}](mailto:${CONTACT}). See also the [Privacy Policy](/legal/privacy-policy).`,

  "security-policy": (name) => `# Security

This page summarises how **${name}** protects this careers portal, candidate accounts and the data submitted with applications.

## Access and accounts

- The staff area is protected by corporate authentication (Cloudflare Access); there is no staff password on this portal.
- Candidates sign in with a magic link sent to their registered email, no password.
- Sessions expire and can be revoked.

## Data protection

- Traffic is encrypted with HTTPS/TLS.
- Resumes and documents live in private storage, accessible only to authorised staff.
- We collect only the data needed for hiring, as described in the [Privacy Policy](/legal/privacy-policy).

## Reporting a problem

Found a vulnerability or something suspicious? Tell the team through the company's official channel ([${CONTACT}](mailto:${CONTACT})) before disclosing publicly, so we can fix it safely.`,

  "candidate-notice": (name) => `# Candidate Privacy Notice

**Current version:** December 2026

A summary of how **${name}** handles your data as a candidate. Full detail is in the [Privacy Policy](/legal/privacy-policy).

- **What we process:** name, contact details, location, resume, education, experience, application answers and technical access data.
- **Why:** to assess your application, organise interviews, communicate progress and comply with legal obligations.
- **Who sees it:** only the team involved in the process and hosting, storage, email and security processors, under confidentiality.
- **How long:** for as long as needed for the process and legal obligations; future opportunities only with your consent.
- **Decisions:** relevant ones always with human review; see the [AI Transparency Notice](/legal/ai-transparency-notice).

You may request access, correction, deletion, portability or information about sharing via [${CONTACT}](mailto:${CONTACT}), and you may also petition Brazil's ANPD.`,

  "ai-transparency-notice": (name) => `# AI Transparency Notice

**Current version:** December 2026

**${name}** may use artificial-intelligence tools to support hiring, for example extracting information from resumes, organising application data and helping draft communications.

- AI does not approve, rank or eliminate candidates on its own.
- Relevant decisions are reviewed and made by people.
- We do not use AI to infer sensitive or protected characteristics.
- Candidate data is never sold or used for advertising.

You may ask about AI use in your application, or request human review of any step, via [${CONTACT}](mailto:${CONTACT}). See also the [Privacy Policy](/legal/privacy-policy).`,
};

/**
 * Built-in content for a legal slug, or null for an unknown slug (the only
 * /legal/<slug> case that may still 404, besides a missing workspace).
 * pt-BR gets Portuguese; every other locale gets English, matching the
 * portal's pt-BR/en surface.
 */
export function defaultLegalPageContent(
  slug: string,
  workspaceName: string,
  locale: string,
): string | null {
  const copy = (locale === "pt-BR" ? PT_BR : EN)[slug as BuiltInLegalSlug];
  return copy ? copy(workspaceName) : null;
}

export function isBuiltInLegalSlug(slug: string): boolean {
  return (BUILT_IN_LEGAL_SLUGS as readonly string[]).includes(slug);
}
