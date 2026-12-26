/**
 * Contadores anônimos de uso, lidos pelo dono em /admin: só somas por dia. O pedido leva o nome do evento e um
 * detalhe desta lista, e nada mais: nem pergunta, nem termo buscado, nem quem foi. O Worker (`worker/uso.ts`)
 * recusa o que não estiver aqui.
 */
export const USO = {
  tela: {
    inicio: 'Home', selecao: 'Seleção de coleções', dashboard: 'Dashboard', busca: 'Motor de Busca', dossie: 'Dossiê no Motor de Busca',
    avancada: 'Análise Avançada', ufscao: 'Painel do UFSCão', 'nao-encontrada': 'Página não encontrada',
  },
  pergunta: { cortesia: 'Cortesia', propria: 'Chave própria', aprofundada: 'Leitura aprofundada' },
  erro: { cortesia: 'Cortesia', propria: 'Chave própria', aprofundada: 'Leitura aprofundada' },
  exportacao: { csv: 'CSV', xlsx: 'Excel', json: 'JSON', pdf: 'PDF', png: 'PNG', jpg: 'JPG', gexf: 'GEXF', graphml: 'GraphML' },
} as const;
export type Evento = keyof typeof USO;
export type Detalhe<E extends Evento> = keyof typeof USO[E] & string;

export const usoValido = (evento: unknown, detalhe: unknown): boolean =>
  typeof evento === 'string' && typeof detalhe === 'string' && Object.hasOwn(USO, evento) && Object.hasOwn(USO[evento as Evento], detalhe);

/** O tipo é escrito aqui porque o Worker também compila este módulo, e lá não há `navigator` do navegador. */
type ComBeacon = { navigator?: { sendBeacon?: (url: string, corpo: string) => boolean } };

/** Nunca atrapalha quem usa: sem resposta, sem espera e sem erro. Fora do navegador (testes), não faz nada. */
export function contar<E extends Evento>(evento: E, detalhe: Detalhe<E>): void {
  try { (globalThis as ComBeacon).navigator?.sendBeacon?.('/api/uso', JSON.stringify({ evento, detalhe })); } catch { /* só uma contagem a menos */ }
}

/** Todo arquivo baixado passa por aqui: conta o formato, nunca o nome. */
export function contarArquivo(nome: string): void {
  const formato = nome.slice(nome.lastIndexOf('.') + 1).toLowerCase();
  if (usoValido('exportacao', formato)) contar('exportacao', formato as Detalhe<'exportacao'>);
}

/** Conta a pergunta e, se ela falhar sem ter sido interrompida por quem perguntou, o erro. */
export async function contandoPergunta<T>(tipo: Detalhe<'pergunta'>, signal: AbortSignal, responder: () => Promise<T>): Promise<T> {
  contar('pergunta', tipo);
  try { return await responder(); } catch (e) {
    if (!signal.aborted) contar<'erro'>('erro', tipo);
    throw e;
  }
}
