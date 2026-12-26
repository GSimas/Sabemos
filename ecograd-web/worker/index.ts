/**
 * O Sabemos no Cloudflare Workers.
 *
 * Os arquivos estáticos são servidos pelo próprio Cloudflare (wrangler.jsonc,
 * `assets`); este código só recebe /mcp (o servidor MCP, em mcp.ts), /admin (o painel
 * do dono, em admin.ts, atrás do Cloudflare Access) e /api/* e
 * /.netlify/functions/*, os caminhos das funções. As funções continuam em
 * netlify/functions/, no formato que já era o do padrão web (Request → Response),
 * e funcionam nos dois lugares enquanto o Netlify não for desligado. O que muda aqui:
 *   - o IP vem de `cf-connecting-ip` (no Netlify era `context.ip`);
 *   - a cota da cortesia fica num Durable Object (no Netlify, em Blobs).
 */
import capesProxy from '../netlify/functions/capes-proxy';
import embeddingConsulta from '../netlify/functions/embedding-consulta';
import geminiOntology from '../netlify/functions/gemini-ontology';
import geminiSynthesize from '../netlify/functions/gemini-synthesize';
import iaCortesia from '../netlify/functions/ia-cortesia';
import neo4jQuery from '../netlify/functions/neo4j-query';
import pdfDownload from '../netlify/functions/pdf-download';
import { usarLojaDaCortesia } from '../netlify/functions/lib/cota-cortesia';
import { atenderAdmin, type EnvAdmin } from './admin';
import type { CotaCortesia } from './cota';
import { atenderMcp } from './mcp';
import { atenderUso } from './uso';

export { CotaCortesia } from './cota';

interface Env extends EnvAdmin {
  ASSETS: { fetch(req: Request): Promise<Response> };
  COTA_CORTESIA: DurableObjectNamespace<CotaCortesia>;
  LIMITE_MCP: RateLimit;
}

type Funcao = (req: Request, contexto: { ip?: string }) => Promise<Response>;

const FUNCOES: Record<string, Funcao> = {
  'capes-proxy': capesProxy,
  'embedding-consulta': embeddingConsulta as unknown as Funcao,
  'gemini-ontology': geminiOntology,
  'gemini-synthesize': geminiSynthesize,
  'ia-cortesia': iaCortesia as unknown as Funcao,
  'neo4j-query': neo4jQuery,
  'pdf-download': pdfDownload,
};

const ROTA = /^\/(?:api|\.netlify\/functions)\/([a-z0-9-]+)\/?$/;

// Os mesmos cabeçalhos de segurança que public/_headers põe nos estáticos.
const SEGURANCA: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

/** Respostas de fetch() têm cabeçalhos imutáveis: copia antes de acrescentar. */
function comSeguranca(resposta: Response): Response {
  const saida = new Response(resposta.body, resposta);
  for (const [nome, valor] of Object.entries(SEGURANCA)) {
    if (!saida.headers.has(nome)) saida.headers.set(nome, valor);
  }
  return saida;
}

/**
 * O Worker só recebe o que não está em dist/. Arquivo que falta (um JS de uma
 * versão anterior, um .json.gz substituído) responde 404: devolver o index.html
 * ali faria o navegador guardar HTML com cache imutável no lugar do arquivo.
 * Qualquer outro caminho é rota do app e recebe o index.html.
 */
async function foraDosArquivos(req: Request, url: URL, env: Env): Promise<Response> {
  if (/^\/(assets|data)\//.test(url.pathname) || /\.[a-z0-9]{1,8}$/i.test(url.pathname)) {
    return new Response('Arquivo não encontrado.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...SEGURANCA },
    });
  }
  return env.ASSETS.fetch(new Request(new URL('/', url), req));
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const uso = env.COTA_CORTESIA.get(env.COTA_CORTESIA.idFromName('uso'));
    // Contar nunca atrasa nem derruba a resposta.
    const somar = (chave: string) => ctx.waitUntil(uso.contar(chave).catch((falha: unknown) => console.warn('uso:', falha)));
    if (/^\/mcp\/?$/.test(url.pathname)) return comSeguranca(await atenderMcp(req, env.LIMITE_MCP, (nome) => somar(`mcp:${nome}`)));
    const cota = env.COTA_CORTESIA.get(env.COTA_CORTESIA.idFromName('cortesia'));
    if (/^\/admin\/?$/.test(url.pathname)) return comSeguranca(await atenderAdmin(req, env, cota, uso));
    if (url.pathname === '/api/uso') return comSeguranca(await atenderUso(req, env.LIMITE_MCP, somar));
    const rota = ROTA.exec(url.pathname);
    if (!rota) return foraDosArquivos(req, url, env);
    const funcao = FUNCOES[rota[1]];
    if (!funcao) return new Response('Função não encontrada.', { status: 404 });

    usarLojaDaCortesia({
      get: (chave) => cota.ler(chave),
      setJSON: (chave, valor) => cota.gravar(chave, valor),
    });

    return comSeguranca(await funcao(req, { ip: req.headers.get('cf-connecting-ip') ?? undefined }));
  },
} satisfies ExportedHandler<Env>;
