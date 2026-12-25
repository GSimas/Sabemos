import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

export const BUSCA_SCHEMA = 1;
/** Ordem fixa: o índice de tipo gravado em cada item aponta para esta lista. */
export const TIPOS_BUSCA = ['Documento', 'Autor', 'Orientador', 'Co-orientador', 'Palavra-chave', 'Macrotema'];

const lista = (v) => (Array.isArray(v) ? v : []);
// Nome bruto, como `normalizarDocumentos` e os índices do Motor de Busca o guardam:
// com trim, o dossiê não acharia nomes com espaços sobrando.
const bruto = (v) => (v === null || v === undefined ? '' : String(v));
const ordem = new Intl.Collator('pt-BR').compare;

/**
 * Catálogo leve para a busca da apresentação: só nomes, sem resumos, de todas as
 * coleções. Permite achar um item antes de carregar qualquer coleção.
 *
 * `colecoes[i] = [nome, 'ppg' | 'tcc' | 'extra']`
 * `itens[i] = [nome, índice em tipos, registros, [coleções, da com mais registros à com menos]]`
 */
export function indiceBusca(bases, catalogos = ['ppg', 'tcc']) {
  const colecoes = [];
  const indiceColecao = new Map();
  const porItem = new Map(); // `${tipo}\u0000${nome}` → Map<coleção, registros>
  for (const catalogo of catalogos) {
    for (const r of lista(bases?.[catalogo])) {
      if (!r || typeof r !== 'object') continue;
      const nomeColecao = bruto(r.programa_origem);
      // O mesmo nome pode existir nos dois catálogos, que são acervos diferentes.
      const chaveColecao = `${catalogo}\u0000${nomeColecao}`;
      if (!indiceColecao.has(chaveColecao)) {
        indiceColecao.set(chaveColecao, colecoes.length);
        colecoes.push([nomeColecao, catalogo]);
      }
      const colecao = indiceColecao.get(chaveColecao);
      const entidades = [[r.titulo], lista(r.autores), [r.orientador], lista(r.co_orientadores), lista(r.palavras_chave), [r.macrotema]];
      entidades.forEach((nomes, tipo) => {
        for (const nome of new Set(nomes.map(bruto).filter((n) => n.trim()))) {
          const chave = `${tipo}\u0000${nome}`;
          let contagem = porItem.get(chave);
          if (!contagem) {
            contagem = new Map();
            porItem.set(chave, contagem);
          }
          contagem.set(colecao, (contagem.get(colecao) ?? 0) + 1);
        }
      });
    }
  }
  const itens = [...porItem].map(([chave, contagem]) => {
    const sep = chave.indexOf('\u0000');
    const cols = [...contagem].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    return [chave.slice(sep + 1), Number(chave.slice(0, sep)), cols.reduce((soma, [, n]) => soma + n, 0), cols.map(([c]) => c)];
  });
  itens.sort((a, b) => ordem(a[0], b[0]) || a[1] - b[1]);
  return { schema: BUSCA_SCHEMA, tipos: TIPOS_BUSCA, colecoes, itens };
}

/** Posição de 'Documento' em `TIPOS_BUSCA`: os títulos são a parte que chega depois. */
const TITULO = TIPOS_BUSCA.indexOf('Documento');

/**
 * O catálogo em duas partes, cada uma um catálogo válido por si, com os mesmos
 * `tipos` e `colecoes`: `nomes` (pessoas, palavras-chave e macrotemas, ~2 MB
 * comprimidos) e `titulos` (os títulos de documento, ~60% do catálogo). A busca
 * responde com a primeira enquanto a segunda chega.
 *
 * **A numeração do catálogo inteiro é `nomes` seguido de `titulos`.** É ela que
 * desempata a ordem dos resultados, e o espelho no Supabase (`indice:busca`)
 * usa a mesma: a busca no servidor e a local devolvem a mesma lista.
 */
export function partesBusca(bases) {
  const { itens, ...resto } = indiceBusca(bases);
  return {
    nomes: { ...resto, itens: itens.filter((i) => i[1] !== TITULO) },
    titulos: { ...resto, itens: itens.filter((i) => i[1] === TITULO) },
  };
}

/** Endereçado pelo conteúdo, como os shards de coleção: pode ser cacheado para sempre. */
function shard(prefixo, catalogo) {
  const raw = Buffer.from(JSON.stringify(catalogo));
  const sha256 = createHash('sha256').update(raw).digest('hex');
  const compressed = gzipSync(raw);
  return { descriptor: { path: `/data/${prefixo}-${sha256}.json.gz`, sha256, bytes: compressed.length }, compressed };
}

/** As duas partes publicadas: `busca-<sha>` (nomes) e `busca-titulos-<sha>`. */
export function buscaShards(bases) {
  const { nomes, titulos } = partesBusca(bases);
  return { nomes: shard('busca', nomes), titulos: shard('busca-titulos', titulos) };
}

/**
 * O catálogo extra num arquivo só dele: iniciação científica e eventos não somam aos registros de ninguém na busca
 * principal, nem mudam a numeração que o espelho no Supabase reproduz (ADR 008).
 */
export const buscaExtraShard = (registros) => shard('busca-extra', indiceBusca({ extra: registros }, ['extra']));
