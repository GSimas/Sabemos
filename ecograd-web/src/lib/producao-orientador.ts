/**
 * Produção declarada à CAPES na página do orientador (ADR 007, etapa 4).
 *
 * Só pela cadeia da decisão 6: as teses que a página atribui ao orientador vão à
 * ponte, que diz quem a CAPES registrou como orientador de cada uma; só conta quando
 * esse nome concorda com o orientador do RI (um coorientador do RI não serve). A
 * produção é a das declarações em que essa pessoa da CAPES aparece como autora.
 *
 * Um nome do RI pode corresponder a mais de uma pessoa da CAPES: cada uma vem
 * separada, com quantas teses a ligam, e nunca é somada às outras.
 */
import { chamarProducao, obraValida, type Consulta, type ObraDaTese } from './producao-tese';
import type { ConfigIndice } from './recorte-remoto';

/** O mesmo teto da função no banco. */
export const MAXIMO_TESES = 2000;

/** Uma pessoa do cadastro da CAPES ligada ao nome do orientador. O código dela não sai do banco. */
export interface PessoaCapes { teses: number; nome: string; obras: ObraDaTese[] }
export interface ProducaoDoOrientador { pessoas: PessoaCapes[] }

/** Uma obra na lista do dossiê, com o nome das pessoas da CAPES que a trouxeram. */
export type ObraAdicional = ObraDaTese & { pessoas: string[] };

/** As obras de todas as pessoas, cada uma uma vez: dois homônimos podem assinar a mesma. */
export function obrasAdicionais(pessoas: readonly PessoaCapes[]): ObraAdicional[] {
  const porId = new Map<string, ObraAdicional>();
  for (const p of pessoas) for (const o of p.obras) {
    const vista = porId.get(o.id);
    if (vista) vista.pessoas.push(p.nome); else porId.set(o.id, { ...o, pessoas: [p.nome] });
  }
  return [...porId.values()];
}

/** As URLs que vão ao banco: sem repetição, em ordem (a chave do cache não muda com a ordem dos docs) e no teto. */
export const urlsDasTeses = (urls: readonly string[]) => [...new Set(urls.filter(Boolean))].sort().slice(0, MAXIMO_TESES);

export function producaoDoOrientadorValida(corpo: unknown): ProducaoDoOrientador | null {
  const c = corpo as Partial<ProducaoDoOrientador> | null;
  if (!c || !Array.isArray(c.pessoas)) return null;
  for (const p of c.pessoas) {
    if (!p || !Number.isSafeInteger(p.teses) || p.teses < 1 || typeof p.nome !== 'string' || !p.nome.trim() || !Array.isArray(p.obras)) return null;
    if (!p.obras.every(obraValida)) return null;
  }
  return { pessoas: c.pessoas };
}

/** A produção das pessoas da CAPES que orientaram estas teses do RI. Nunca lança, a não ser que `signal` aborte. */
export function buscarProducaoDoOrientador(
  config: ConfigIndice, urls: readonly string[], files: Record<string, string> | undefined, signal?: AbortSignal,
): Promise<Consulta<ProducaoDoOrientador>> {
  return chamarProducao(config, 'producao_do_orientador', { tese_urls: urlsDasTeses(urls) }, files, producaoDoOrientadorValida, signal);
}
