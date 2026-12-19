import Link from "next/link";
import { requirePagePermission } from "@/features/workspaces/permissions-server";

const items: Array<[string, string]> = [
  ["Acesso da equipe", "Somente pelo Cloudflare Access com conta corporativa. Não existe login de administrador no aplicativo; /login é a tela única e encaminha a equipe ao painel."],
  ["Vagas e candidaturas", "Vagas publicadas são públicas sem login. Cada candidatura exige currículo em PDF, link do LinkedIn e carta de apresentação em PDF."],
  ["Assistente", "O assistente dentro do painel responde sobre candidatos, vagas e pipeline usando suas permissões. Ele não aplica mudanças silenciosamente: ações pedem confirmação."],
  ["Conector MCP", "Em Configurações → Agentes de IA (MCP), copie a URL do servidor e conecte um cliente compatível com MCP remoto via OAuth. O agente age com as permissões de quem conectou; revogue conexões na mesma tela. Detalhes em /docs ou no documento MCP-E-ASSISTENTE.md do repositório."],
  ["Erros", "Telas de erro mostram código de referência. Anote o código e o horário para cruzar com os logs do Worker na Cloudflare."],
];

export default async function AjudaGestoresPage() {
  await requirePagePermission("jobs:view");
  return (
    <main className="mx-auto max-w-3xl px-6 py-10">
      <h1 className="text-3xl font-semibold">Ajuda para gestores e administradores</h1>
      <div className="mt-8 space-y-6">
        {items.map(([q, a]) => (
          <section key={q}><h2 className="font-semibold">{q}</h2><p className="mt-1 text-soft-ink">{a}</p></section>
        ))}
      </div>
      <Link href="/dashboard" className="mt-10 inline-flex h-11 items-center rounded-full bg-[#2F63FF] px-5 font-semibold text-white">Voltar ao painel</Link>
    </main>
  );
}
