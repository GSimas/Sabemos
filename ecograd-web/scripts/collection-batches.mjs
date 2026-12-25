import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

export const BATCH_SCHEMA = 1;
/** Semanal: `coletas/2026-09-14T060000Z.json.gz`; a ordem do nome é a ordem de aplicação. */
export const BATCH_FILE = /^\d{4}-\d{2}-\d{2}T\d{6}Z\.json\.gz$/;

const handle = (record) => String(record?.url ?? '').match(/handle\/(\d+\/\d+)/)?.[1];

/**
 * Aplica os lotes da coleta semanal (coleta/coletar_ufsc.py, mesma regra em `aplicar_coletas`):
 * um handle presente no lote, incluído, atualizado ou removido, substitui todos os registros anteriores com ele.
 * Registros sem handle na URL nunca são tocados.
 */
export function aplicarColetas(bases, lotes) {
  let { ppg, tcc } = bases;
  for (const lote of lotes) {
    if (lote?.schema !== BATCH_SCHEMA || ![lote.ppg, lote.tcc, lote.removidos].every(Array.isArray)) {
      throw new Error('Lote de coleta inválido. Build interrompido.');
    }
    const trocados = new Set([...lote.removidos, ...[...lote.ppg, ...lote.tcc].map(handle).filter(Boolean)]);
    const manter = (record) => !trocados.has(handle(record));
    ppg = [...ppg.filter(manter), ...lote.ppg];
    tcc = [...tcc.filter(manter), ...lote.tcc];
  }
  return { ppg, tcc };
}

/** Os lotes de `<raizRepo>/coletas`, na ordem de aplicação, prontos para `aplicarColetas`. */
export function lotesDoRepositorio(raizRepo) {
  const pasta = join(raizRepo, 'coletas');
  if (!existsSync(pasta)) return [];
  return readdirSync(pasta).filter((n) => BATCH_FILE.test(n)).sort()
    .map((n) => JSON.parse(gunzipSync(readFileSync(join(pasta, n))).toString('utf8')));
}

/**
 * Lotes do catálogo extra (coleta/coletar_extras.py): iniciação científica e trabalhos de evento. Ficam em
 * `coletas/extra`, fora das bases de teses e TCCs, para não entrar nos números do acervo nem no índice (ADR 008).
 * Vale a regra dos lotes semanais: o handle presente num lote substitui os registros anteriores com ele.
 */
export function aplicarExtras(lotes) {
  let registros = [];
  const colecoes = new Map();
  for (const lote of lotes) {
    if (lote?.schema !== BATCH_SCHEMA || !Array.isArray(lote.registros) || !Array.isArray(lote.removidos) || !lote.colecoes) {
      throw new Error('Lote do catálogo extra inválido. Build interrompido.');
    }
    const trocados = new Set([...lote.removidos, ...lote.registros.map(handle).filter(Boolean)]);
    registros = [...registros.filter((r) => !trocados.has(handle(r))), ...lote.registros];
    for (const [nome, specs] of Object.entries(lote.colecoes)) colecoes.set(nome, [...new Set([...(colecoes.get(nome) ?? []), ...specs])]);
  }
  const comRegistro = new Set(registros.map((r) => r.programa_origem));
  const entradas = [...colecoes].filter(([nome]) => comRegistro.has(nome)).map(([nome, setSpecs]) => ({ nome, tipo: 'extra', setSpecs }));
  const semColecao = [...comRegistro].find((nome) => !colecoes.has(nome));
  if (semColecao !== undefined) throw new Error(`Coleção extra sem identificador: ${semColecao}. Build interrompido.`);
  return { registros, entradas };
}
