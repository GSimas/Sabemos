/**
 * A cota da cortesia do UFSCão, guardada num Durable Object.
 *
 * Um objeto só ("cortesia") guarda todas as chaves: a contagem global e a de
 * cada IP (com hash e sal, ver netlify/functions/lib/cota-cortesia.ts). Um
 * Durable Object tem um único dono por vez, então a leitura e a gravação
 * enxergam sempre o último valor, como o `consistency: 'strong'` do Netlify Blobs.
 *
 * Um segundo objeto da mesma classe ("uso") guarda os contadores anônimos do painel /admin, um registro por dia.
 */
import { DurableObject } from 'cloudflare:workers';
import { CHAVE_GLOBAL, type Cota } from '../netlify/functions/lib/cota-cortesia';

export class CotaCortesia extends DurableObject {
  async ler(chave: string): Promise<Cota | null> {
    return (await this.ctx.storage.get<Cota>(chave)) ?? null;
  }

  async gravar(chave: string, valor: Cota): Promise<void> {
    await this.ctx.storage.put(chave, valor);
  }

  /** O consumo somado, para o painel /admin: quantos usaram, nunca quem. `limite` é a cota de cada endereço. */
  async resumo(limite: number): Promise<{ perguntas: number; enderecos: number; esgotados: number }> {
    const cotas = [...(await this.ctx.storage.list<Cota>({ prefix: 'ip-' })).values()];
    return {
      perguntas: (await this.ler(CHAVE_GLOBAL))?.p ?? 0,
      enderecos: cotas.filter((c) => c.p > 0).length,
      esgotados: cotas.filter((c) => c.p >= limite).length,
    };
  }

  /** Soma 1 a `evento:detalhe` no dia corrente (UTC, como as visitas do Cloudflare). */
  async contar(chave: string): Promise<void> {
    const dia = `uso-${new Date().toISOString().slice(0, 10)}`;
    const soma = (await this.ctx.storage.get<Record<string, number>>(dia)) ?? {};
    soma[chave] = (soma[chave] ?? 0) + 1;
    await this.ctx.storage.put(dia, soma);
  }

  /** O uso somado desde um dia (AAAA-MM-DD). `primeiro` é o dia em que a contagem começou. */
  async uso(desde: string): Promise<{ primeiro: string | null; soma: Record<string, number> }> {
    const [primeiro] = (await this.ctx.storage.list({ prefix: 'uso-', limit: 1 })).keys();
    const soma: Record<string, number> = {};
    for (const dia of (await this.ctx.storage.list<Record<string, number>>({ prefix: 'uso-', start: `uso-${desde}` })).values()) {
      for (const [chave, v] of Object.entries(dia)) soma[chave] = (soma[chave] ?? 0) + v;
    }
    return { primeiro: primeiro?.slice(4) ?? null, soma };
  }
}
