import Link from "next/link";
import { getLocale } from "next-intl/server";
import { BrandLogo } from "@/features/career-page/BrandLogo";

export default async function AjudaPage() {
  const en = (await getLocale()) === "en";
  const items = en ? [
    ["How do I apply?", "Open a job, click Apply and send your résumé (PDF, DOC or DOCX), your LinkedIn profile link and a simple cover letter in PDF. No account is needed to apply."],
    ["Do I need an account?", "No. An account (magic link by email) is only to follow your applications."],
    ["Which files are accepted?", "Résumé in PDF, DOC or DOCX and cover letter in PDF, up to 10 MB each. Keep each file simple and readable."],
    ["I had an error. What now?", "Try again. If it persists, note the error code shown and contact contato@plomum.com."],
  ] : [
    ["Como me candidato?", "Abra uma vaga, clique em candidatar-se e envie currículo (PDF, DOC ou DOCX), link do seu perfil no LinkedIn e uma carta de apresentação simples em PDF. Não precisa de conta para se candidatar."],
    ["Preciso de conta?", "Não. A conta, por link mágico no e-mail, serve só para acompanhar suas candidaturas."],
    ["Quais arquivos são aceitos?", "Currículo em PDF, DOC ou DOCX e carta de apresentação em PDF, até 10 MB cada. Arquivo simples e legível."],
    ["Deu erro. E agora?", "Tente novamente. Se persistir, anote o código do erro exibido e fale com contato@plomum.com."],
  ];
  return (
    <main className="mx-auto max-w-3xl px-6 py-16">
      <BrandLogo />
      <h1 className="mt-8 text-3xl font-semibold">{en ? "Candidate help" : "Ajuda para candidatos"}</h1>
      <div className="mt-8 space-y-6">
        {items.map(([q, a]) => (
          <section key={q}><h2 className="font-semibold">{q}</h2><p className="mt-1 text-soft-ink">{a}</p></section>
        ))}
      </div>
      <Link href="/" className="mt-10 inline-flex h-11 items-center rounded-full bg-[#2F63FF] px-5 font-semibold text-white">{en ? "See open jobs" : "Ver vagas abertas"}</Link>
    </main>
  );
}
