/**
 * Ponte entre o catálogo de teses da CAPES e o RI (ADR 007, etapa 2).
 *
 *   npm run capes:ponte             # gera a ponte e atualiza a amostra de conferência
 *   npm run capes:ponte -- --medir  # só mostra as contagens, sem gravar
 *
 * Lê `capes/teses-*` e as bases do RI com os lotes da coleta aplicados, e liga obra a obra:
 *
 * - `exato`: mesmo título, pela `identidadeObra` do projeto ou, se ela falhar, ignorando pontuação e
 *   espaços (a CAPES publica "CA RTAS" e "NAFACILITAÇÃO").
 * - `provavel`: mesmo discente e mesmo ano; ou ano vizinho, se o nível for o mesmo e o orientador ou o
 *   título concordarem. O RI às vezes data a tese pelo depósito, e não pela defesa.
 *
 * Na dúvida não liga: mais de um candidato, ou tese do RI que outra já ocupa por título, fica sem par.
 * Nunca usa nome de programa nem de coleção (docs/VINCULOS-CAPES.md).
 *
 * Saída: a amostra para conferência humana em `docs/evidencias/ponte-capes/`. Rodar de novo não apaga
 * decisão nenhuma. A tabela `ponte_tese_ri` sai de `indice:producao`, que liga com este mesmo `ligar`.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import Papa from 'papaparse';
import { chave, identidadeObra } from './afericao-padroes.mjs';
import { aplicarColetas, lotesDoRepositorio } from './collection-batches.mjs';

export const DECISOES = ['mesma', 'outra', 'duvida'];
/** A porta do ADR 007 pede pelo menos 100 casamentos `provavel` conferidos à mão. */
export const MINIMO_CONFERIDO = 100;
const SORTEADOS = 100;
/** Abaixo disto os títulos não se parecem, e o caso entra inteiro na conferência. */
const TITULO_PARECIDO = 0.5;

// ------------------------------------------------------------------- regras

const palavras = (s) => chave(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);
const PARTICULAS = new Set(['de', 'da', 'do', 'das', 'dos', 'e']);

export const tituloColado = (titulo) => palavras(titulo).join('');

/** "Silva, Ana da" e "ANA DA SILVA" são o mesmo nome: a ordem e as partículas não contam. */
const partesDoNome = (nome) => palavras(nome).filter((p) => !PARTICULAS.has(p));
export const chaveNome = (nome) => partesDoNome(nome).sort().join(' ');

/** O nome na ordem em que se fala: "Silva, Ana da" e "ANA DA SILVA" dão "ana silva". "Souza Silva" e "Silva Souza" não se confundem. */
export const nomeCorrido = (nome) => {
  const [sobrenome, ...prenomes] = String(nome ?? '').split(',');
  return partesDoNome([...prenomes, sobrenome].join(' ')).join(' ');
};

/** Dois nomes concordam com duas partes em comum: cobre nome de casada e sobrenome omitido. */
export const nomesConcordam = (a, b) => {
  const deB = new Set(partesDoNome(b));
  return new Set(partesDoNome(a).filter((p) => deB.has(p))).size >= 2;
};

/** Coeficiente de Dice sobre as palavras de mais de três letras, de 0 a 1. */
export function semelhanca(a, b) {
  const [A, B] = [a, b].map((t) => new Set(palavras(t).filter((p) => p.length > 3)));
  if (!A.size || !B.size) return 0;
  return (2 * [...A].filter((p) => B.has(p)).length) / (A.size + B.size);
}

const NIVEL_RI = { 'Tese (Doutorado)': 'DOUTORADO', 'Dissertação (Mestrado)': 'MESTRADO' };
/** `MESTRADO PROFISSIONAL` é mestrado também no RI, que não separa os dois. */
const mesmoNivel = (grau, nivel) => Boolean(NIVEL_RI[nivel]) && String(grau).startsWith(NIVEL_RI[nivel]);

function indexar(teses, chavesDe) {
  const mapa = new Map();
  for (const t of teses) {
    for (const k of new Set(chavesDe(t))) if (k) (mapa.get(k) ?? mapa.set(k, []).get(k)).push(t);
  }
  return mapa;
}

/** Registros com o mesmo handle são a mesma tese, em coleções diferentes. */
const distintas = (teses) => [...new Map((teses ?? []).map((t) => [t.url, t])).values()];

/** Uma linha por tese da CAPES: o par no RI com a regra que o achou, ou o motivo de não haver par. */
export function ligar(tesesCapes, tesesRi) {
  const noRi = tesesRi.filter((t) => t.url);
  const porTitulo = indexar(noRi, (t) => [identidadeObra(t.titulo)]);
  const porTituloColado = indexar(noRi, (t) => [tituloColado(t.titulo)]);
  const porAutor = indexar(noRi, (t) => (t.autores ?? []).map(chaveNome));

  const montar = (c, confianca, regra, ri) => ({
    capes: c, confianca, regra, ri,
    ...(ri && {
      semelhanca: semelhanca(c.titulo, ri.titulo),
      autorConfere: (ri.autores ?? []).some((a) => nomesConcordam(a, c.discente)),
      orientadorConfere: [ri.orientador, ...(ri.co_orientadores ?? [])].some((o) => nomesConcordam(o, c.orientador)),
      // Só o orientador do RI, sem os coorientadores: é o que leva produção à página do orientador.
      orientadorPrincipalConfere: Boolean(ri.orientador && c.orientador && nomesConcordam(ri.orientador, c.orientador)),
      nivelConfere: mesmoNivel(c.grau, ri.nivel_academico),
    }),
  });

  const exato = (c) => {
    for (const [regra, candidatas] of [
      ['titulo', porTitulo.get(identidadeObra(c.titulo))],
      ['titulo_sem_pontuacao', porTituloColado.get(tituloColado(c.titulo))],
    ]) {
      let teses = distintas(candidatas);
      // Título genérico repetido no RI: só o autor desempata.
      if (teses.length > 1) teses = teses.filter((t) => (t.autores ?? []).some((a) => nomesConcordam(a, c.discente)));
      if (teses.length === 1) return montar(c, 'exato', regra, teses[0]);
    }
    return null;
  };

  const provavel = (c, ocupadas) => {
    const doAutor = distintas(porAutor.get(chaveNome(c.discente)));
    if (!doAutor.length) return montar(c, null, 'discente_ausente');
    const livres = doAutor.filter((t) => !ocupadas.has(t.url));
    const mesmoAno = livres.filter((t) => Number(t.ano) === c.ano);
    const anoVizinho = livres.filter((t) => Math.abs(Number(t.ano) - c.ano) === 1).map((t) => montar(c, 'provavel', 'discente_ano_vizinho', t))
      .filter((p) => p.nivelConfere && (p.orientadorConfere || p.semelhanca >= TITULO_PARECIDO));
    const pares = mesmoAno.length ? mesmoAno.map((t) => montar(c, 'provavel', 'discente_ano', t)) : anoVizinho;
    if (pares.length === 1) return pares[0];
    return montar(c, null, pares.length ? 'ambiguo' : 'sem_tese_no_ano');
  };

  const exatos = tesesCapes.map(exato);
  const ocupadas = new Set(exatos.filter(Boolean).map((p) => p.ri.url));
  return tesesCapes.map((c, i) => exatos[i] ?? provavel(c, ocupadas));
}

// --------------------------------------------------------------- conferência

const sorteio = (id) => createHash('sha256').update(`ponte-capes:${id}`).digest('hex');

/** Todos os casos sem apoio de título, nível ou orientador, e mais um sorteio fixo dos demais. */
export function amostrar(pares) {
  const provaveis = pares.filter((p) => p.confianca === 'provavel');
  const fraco = (p) => p.semelhanca < TITULO_PARECIDO || !p.nivelConfere || !p.orientadorConfere;
  const ordem = (a, b) => (sorteio(a.capes.id) < sorteio(b.capes.id) ? -1 : 1);
  return [
    ...provaveis.filter(fraco).sort((a, b) => a.semelhanca - b.semelhanca).map((p) => ({ ...p, grupo: 'suspeito' })),
    ...provaveis.filter((p) => !fraco(p)).sort(ordem).slice(0, SORTEADOS).map((p) => ({ ...p, grupo: 'sorteado' })),
  ];
}

const normalizarDecisao = (v) => chave(v).trim();

/** Decisões já gravadas, pelo par de ids (aqui, tese da CAPES e tese do RI): se o par mudar, a decisão antiga não vale. */
export function lerDecisoes(texto, [a, b] = ['id_capes', 'url_ri']) {
  const { data } = Papa.parse(texto.replace(/^﻿/, ''), { header: true, skipEmptyLines: true });
  const decisoes = new Map();
  for (const l of data) {
    const decisao = normalizarDecisao(l.decisao);
    if (!decisao && !String(l.observacao ?? '').trim()) continue;
    if (decisao && !DECISOES.includes(decisao)) throw new Error(`Decisão inválida em ${l[a]}: "${l.decisao}". Use ${DECISOES.join(', ')}.`);
    decisoes.set(`${l[a]}|${l[b]}`, { decisao, observacao: l.observacao ?? '' });
  }
  return decisoes;
}

const sim = (v) => (v ? 'sim' : 'NÃO');

export function planilha(amostra, decisoes = new Map()) {
  const linhas = amostra.map((p) => {
    const d = decisoes.get(`${p.capes.id}|${p.ri.url}`);
    return {
      decisao: d?.decisao ?? '', observacao: d?.observacao ?? '', grupo: p.grupo,
      titulo_capes: p.capes.titulo, titulo_ri: p.ri.titulo,
      discente_capes: p.capes.discente, autor_ri: (p.ri.autores ?? []).join('; '),
      ano_capes: p.capes.ano, ano_ri: p.ri.ano, grau_capes: p.capes.grau, nivel_ri: p.ri.nivel_academico,
      orientador_capes: p.capes.orientador, orientador_ri: p.ri.orientador ?? '',
      semelhanca_titulo: p.semelhanca.toFixed(2).replace('.', ','),
      nivel_confere: sim(p.nivelConfere), orientador_confere: sim(p.orientadorConfere),
      url_ri: p.ri.url, id_capes: p.capes.id,
    };
  });
  // BOM e ponto e vírgula: é o que o Excel em português abre direto em colunas.
  return `﻿${Papa.unparse(linhas, { delimiter: ';', newline: '\n' })}\n`;
}

/** Placar da conferência, por grupo: o sorteado estima o erro dos casos comuns; o suspeito é contado inteiro. */
export function placar(amostra, decisoes) {
  const r = {};
  for (const p of amostra) {
    const g = (r[p.grupo] ??= { total: 0, pendente: 0, mesma: 0, outra: 0, duvida: 0 });
    g.total += 1;
    g[decisoes.get(`${p.capes.id}|${p.ri.url}`)?.decisao || 'pendente'] += 1;
  }
  return r;
}

// ------------------------------------------------------------------ programa

const raizApp = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raizRepo = resolve(raizApp, '..');
const lerGz = (caminho) => JSON.parse(gunzipSync(readFileSync(caminho)).toString('utf8'));

export function lerTesesCapes() {
  const teses = [];
  const raiz = join(raizRepo, 'capes');
  for (const pasta of readdirSync(raiz).filter((n) => n.startsWith('teses-')).sort()) {
    for (const nome of readdirSync(join(raiz, pasta)).filter((n) => n.endsWith('.json.gz')).sort()) {
      const { schema, colunas, linhas } = lerGz(join(raiz, pasta, nome));
      const col = (c) => {
        const i = colunas.indexOf(c);
        if (schema !== 1 || i < 0) throw new Error(`${nome}: esquema ${schema}, coluna ${c} ausente.`);
        return i;
      };
      const campos = Object.entries({
        id: 'ID_ADD_PRODUCAO_INTELECTUAL', titulo: 'NM_PRODUCAO', discente: 'NM_DISCENTE', ano: 'AN_BASE',
        grau: 'NM_GRAU_ACADEMICO', orientador: 'NM_ORIENTADOR', orientadorId: 'ID_PESSOA_ORIENTADOR', programa: 'CD_PROGRAMA',
        // Mesmo espaço de códigos dos autores da produção: liga a pessoa ao nome dela no RI (`pessoasDoSabemos`).
        discenteId: 'ID_PESSOA_DISCENTE',
      }).map(([k, c]) => [k, col(c)]);
      for (const l of linhas) {
        const t = Object.fromEntries(campos.map(([k, i]) => [k, l[i]]));
        teses.push({ ...t, ano: Number(t.ano) });
      }
    }
  }
  const ids = new Set(teses.map((t) => t.id));
  if (ids.size !== teses.length) throw new Error(`${teses.length - ids.size} identificador(es) da CAPES repetido(s).`);
  return teses;
}

function imprimir(pares) {
  const anos = [...new Set(pares.map((p) => p.capes.ano))].sort();
  const contar = (f) => [...anos.map((a) => pares.filter((p) => p.capes.ano === a && f(p)).length), pares.filter(f).length];
  const linha = (rotulo, ns) => console.log(rotulo.padEnd(34) + ns.map((n) => String(n).padStart(8)).join(''));
  linha('', [...anos, 'total']);
  linha('teses no catálogo da CAPES', contar(() => true));
  for (const c of ['exato', 'provavel', null]) {
    linha(c ?? 'sem par', contar((p) => p.confianca === c));
    for (const regra of [...new Set(pares.filter((p) => p.confianca === c).map((p) => p.regra))].sort()) linha(`  ${regra}`, contar((p) => p.confianca === c && p.regra === regra));
  }
  linha('orientador difere do RI', contar((p) => p.ri && !p.orientadorConfere));
  linha('autor difere do RI', contar((p) => p.ri && !p.autorConfere));
}

function principal() {
  const bases = aplicarColetas({ ppg: lerGz(join(raizRepo, 'base_consolidada_ufsc.json.gz')), tcc: [] }, lotesDoRepositorio(raizRepo));
  const pares = ligar(lerTesesCapes(), bases.ppg);
  imprimir(pares);

  const pastaAmostra = join(raizRepo, 'docs', 'evidencias', 'ponte-capes');
  const caminhoAmostra = join(pastaAmostra, 'conferencia-provaveis.csv');
  const decisoes = existsSync(caminhoAmostra) ? lerDecisoes(readFileSync(caminhoAmostra, 'utf8')) : new Map();
  const amostra = amostrar(pares);
  // Um par já conferido continua na planilha mesmo que saia do sorteio.
  const naAmostra = new Set(amostra.map((p) => `${p.capes.id}|${p.ri.url}`));
  for (const p of pares) {
    const k = p.ri && `${p.capes.id}|${p.ri.url}`;
    if (p.confianca === 'provavel' && decisoes.has(k) && !naAmostra.has(k)) { amostra.push({ ...p, grupo: 'anterior' }); naAmostra.add(k); }
  }
  const perdidas = [...decisoes.keys()].filter((k) => !naAmostra.has(k));

  console.log('\nConferência dos prováveis');
  console.table(placar(amostra, decisoes));
  const conferidos = amostra.filter((p) => decisoes.get(`${p.capes.id}|${p.ri.url}`)?.decisao).length;
  console.log(`${conferidos} conferidos; a porta da etapa 2 pede ${MINIMO_CONFERIDO}.`);
  if (process.argv.includes('--medir')) return;

  // Sobrescrever a planilha apagaria estas decisões: melhor parar e mostrar quais são.
  if (perdidas.length) throw new Error(`${perdidas.length} decisão(ões) sobre pares que não existem mais; nada foi gravado:\n${perdidas.join('\n')}`);
  mkdirSync(pastaAmostra, { recursive: true });
  writeFileSync(caminhoAmostra, planilha(amostra, decisoes));
  console.log(`\n${amostra.length} casos para conferir em docs/evidencias/ponte-capes/conferencia-provaveis.csv`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
