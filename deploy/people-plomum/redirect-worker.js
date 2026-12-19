// Redirect 301 dos domínios secundários para o portal principal.
// vagas.plomum.com.br/*    -> https://people.plomum.com/*
// pessoas.plomum.com.br/*  -> https://people.plomum.com/*
// Preserva caminho e query string (links de vaga compartilhados continuam
// funcionando). Alternativa sem Worker: Bulk Redirects / Redirect Rules
// no painel da Cloudflare, nas zonas plomum.com.br.
export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.hostname = "people.plomum.com";
    url.port = "";
    return Response.redirect(url.toString(), 301);
  },
};
