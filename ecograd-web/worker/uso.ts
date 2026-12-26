/** POST /api/uso: soma 1 a um contador do dia. O IP só serve ao limite de pedidos; não é guardado. */
import { origemAceita } from '../netlify/functions/lib/origem';
import { usoValido } from '../src/lib/uso';

const CORPO_MAXIMO = 200;

export async function atenderUso(req: Request, limite: { limit(pedido: { key: string }): Promise<{ success: boolean }> }, somar: (chave: string) => void): Promise<Response> {
  if (req.method !== 'POST') return new Response('Use POST.', { status: 405, headers: { allow: 'POST' } });
  if (!origemAceita(req)) return new Response('Origem não aceita.', { status: 403 });
  if (Number(req.headers.get('content-length') ?? Infinity) > CORPO_MAXIMO) return new Response('Pedido grande demais.', { status: 413 });
  const corpo = await req.json().catch(() => null) as { evento?: unknown; detalhe?: unknown } | null;
  if (!usoValido(corpo?.evento, corpo?.detalhe)) return new Response('Evento desconhecido.', { status: 400 });
  const { success } = await limite.limit({ key: `uso:${req.headers.get('cf-connecting-ip') ?? 'sem-ip'}` });
  if (success) somar(`${corpo!.evento}:${corpo!.detalhe}`);
  return new Response(null, { status: success ? 204 : 429 });
}
