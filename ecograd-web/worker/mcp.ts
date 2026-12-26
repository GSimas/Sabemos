/**
 * O servidor MCP do Sabemos por URL: https://sabemos.gustavosimas.com/mcp
 *
 * As ferramentas são as do pacote npm (`sabemos-mcp/ferramentas.mjs`); aqui só
 * entram o transporte e os limites. Streamable HTTP sem estado: cada POST cria
 * um servidor, responde em JSON e termina, sem sessão nem Durable Object. Não
 * há login porque o acervo é público e nenhuma ferramenta grava.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { readRequestBody } from '@modelcontextprotocol/sdk/server/requestBody.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { z } from 'zod';
import { criarServidor } from '../../sabemos-mcp/ferramentas.mjs';

/** Cem ids ou um SELECT longo cabem com folga. */
const CORPO_MAXIMO = 64 * 1024;

/**
 * Quanto cada chamada gasta do limite por IP (LIMITE_MCP, no wrangler.jsonc).
 * Chamar ferramenta vai ao banco; conectar e listar, não.
 */
const PESO_FERRAMENTA = 5;

/** Qualquer página pode usar: a resposta é pública e não depende de cookie nem de login. */
const CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
  'Access-Control-Max-Age': '86400',
};

function recusar(status: number, codigo: number, mensagem: string, cabecalhos: Record<string, string> = {}): Response {
  return Response.json(
    { jsonrpc: '2.0', error: { code: codigo, message: mensagem }, id: null },
    { status, headers: cabecalhos },
  );
}

async function responder(req: Request, limite: Pick<RateLimit, 'limit'>, aoUsar?: (ferramenta: string) => void): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  // Sem estado, não há fluxo para abrir por GET nem sessão para encerrar por DELETE.
  if (req.method !== 'POST') {
    return recusar(405, -32000, 'Este é o servidor MCP do Sabemos. Cole este endereço num cliente MCP, como o Claude.', { Allow: 'POST, OPTIONS' });
  }

  const corpo = await readRequestBody(req, CORPO_MAXIMO);
  if (corpo.tooLarge) return recusar(413, -32000, `O pedido passa de ${CORPO_MAXIMO / 1024} KB.`);
  let mensagem: unknown;
  try {
    mensagem = JSON.parse(corpo.text);
  } catch {
    return recusar(400, -32700, 'O corpo não é JSON válido.');
  }
  // O lote saiu do protocolo em 2025-06-18, e aqui furaria o limite: cem chamadas num pedido só.
  if (Array.isArray(mensagem)) return recusar(400, -32600, 'Envie uma mensagem por pedido; lotes não são aceitos.');

  const ferramenta = (mensagem as { method?: unknown } | null)?.method === 'tools/call';
  const { success } = await limite.limit({
    key: req.headers.get('cf-connecting-ip') ?? 'sem-ip',
    delta: ferramenta ? PESO_FERRAMENTA : 1,
  });
  if (!success) return recusar(429, -32000, 'Pedidos demais deste endereço. Tente de novo em um minuto.', { 'Retry-After': '60' });

  const servidor = criarServidor({ McpServer, z, aoUsar });
  const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await servidor.connect(transporte);
  try {
    return await transporte.handleRequest(req, { parsedBody: mensagem });
  } finally {
    await servidor.close();
  }
}

/** `aoUsar` recebe só o nome da ferramenta chamada, para o contador anônimo do painel. */
export async function atenderMcp(req: Request, limite: Pick<RateLimit, 'limit'>, aoUsar?: (ferramenta: string) => void): Promise<Response> {
  const resposta = await responder(req, limite, aoUsar);
  for (const [nome, valor] of Object.entries(CORS)) resposta.headers.set(nome, valor);
  resposta.headers.set('Cache-Control', 'no-store');
  return resposta;
}
