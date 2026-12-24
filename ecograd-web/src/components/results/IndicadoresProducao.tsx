import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, Dica, Kpi } from '@/components/ui/primitives';
import { barrasHorizontais, Grafico, LEGENDA_NO_TOPO, numeroDoEixo, TEMA_GRAFICO } from '@/components/ui/Chart';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import type { PessoaDoRecorte } from '@/lib/recorte';
import type { ProgramaDasColecoes } from '@/lib/producao-programa';
import { hashesPublicados, ROTULO_TIPO, TIPOS_OBRA } from '@/lib/producao-tese';
import {
  abertas, agruparIdiomas, buscarIndicadores, FAIXAS, lerIndicadores, parte, type AlvoDaProducao, type IndicadoresDaProducao,
} from '@/lib/producao-indicadores';
import { LinkExterno, TentarNovamente } from './ProducaoDaTese';
import { SemLigacao } from './ProducaoDoPrograma';

const n = (x: number) => x.toLocaleString('pt-BR');
const PAPEIS = [['docente', 'Docente'], ['discente', 'Discente'], ['egresso', 'Egresso'], ['externo', 'Participante externo'], ['posdoc', 'Pós-doc']] as const;
const COR_DO_TIPO = { artigo: 0, anais: 1, livro: 2, capitulo: 3 } as const;
const ACESSO = [['diamond', 'Aberto, sem taxa (diamante)'], ['gold', 'Aberto (dourado)'], ['hybrid', 'Aberto em revista paga (híbrido)'],
  ['bronze', 'Leitura livre, sem licença (bronze)'], ['green', 'Aberto em repositório (verde)'], ['closed', 'Fechado']] as const;

/**
 * Aba "Indicadores" da produção declarada à CAPES (pedido do dono, 17/12/2026): números, frases e gráficos de tudo que
 * os programas (ou as pessoas do recorte) declararam, cada obra uma vez. Com vários programas, os números são da união.
 */
export function IndicadoresProducao({ config, programas, pessoas, recortada = false }: {
  config: ConfigIndice; programas?: readonly ProgramaDasColecoes[]; pessoas?: readonly PessoaDoRecorte[]; recortada?: boolean;
}) {
  const alvo: AlvoDaProducao = pessoas ? { nomes: pessoas.flatMap((p) => p.nomes) } : { codigos: (programas ?? []).map((p) => p.codigo) };
  const consulta = useQuery({
    queryKey: ['producao-indicadores', alvo],
    queryFn: async ({ signal }) => {
      const r = await buscarIndicadores(config, alvo, await hashesPublicados(signal), signal);
      if (!r.ok) throw new Error(r.motivo);
      return r.valor;
    },
    staleTime: Infinity,
    retry: false,
  });
  const d = consulta.data;
  return <div className="space-y-5" aria-live="polite" aria-busy={consulta.isFetching}>
    {recortada && !pessoas && <p className="text-sm text-slate-300">É a produção {programas?.length === 1 ? 'do programa inteiro' : 'dos programas inteiros'}, não só a do recorte da análise.</p>}
    {consulta.isError ? <p className="text-sm text-slate-300">Não foi possível consultar os indicadores agora ({consulta.error.message}). Isso não quer dizer que não haja produção declarada.<TentarNovamente consulta={consulta} /></p>
      : !d ? <p className="text-sm text-slate-300">Calculando os indicadores da produção declarada à CAPES…</p>
      : <>
        {pessoas && <SemLigacao pessoas={pessoas} achadas={d.pessoas} />}
        {d.total ? <Painel d={d} /> : <p className="text-sm text-slate-300">Nenhuma produção declarada à CAPES de 2017 a 2024 ligada a esta seleção.</p>}
      </>}
  </div>;
}

function Painel({ d }: { d: IndicadoresDaProducao }) {
  const x = d.openalex;
  const em = x.em ? x.em.split('-').reverse().join('/') : '';
  const fonte = `Segundo o OpenAlex, em ${em}, só para as ${n(x.obras)} obras achadas lá (${parte(x.obras, d.total)} do total).`;
  const frases = useMemo(() => lerIndicadores(d), [d]);
  const idiomas = useMemo(() => agruparIdiomas(d.idiomas), [d]);
  const formacao = d.anos.reduce((t, a) => t + a.formacao, 0);
  const total = (a: IndicadoresDaProducao['anos'][number]) => TIPOS_OBRA.reduce((t, k) => t + a[k], 0);
  const tipos = TIPOS_OBRA.filter((t) => d.anos.some((a) => a[t]));
  const anos = d.anos.map((a) => String(a.ano));
  const eixos = (formato?: string) => ({
    grid: { left: 8, right: 16, top: 52, bottom: 8, containLabel: true },
    legend: LEGENDA_NO_TOPO,
    xAxis: { type: 'category' as const, data: anos, axisLine: { lineStyle: { color: TEMA_GRAFICO.eixo } }, axisLabel: { color: TEMA_GRAFICO.texto, fontSize: 11 } },
    yAxis: { type: 'value' as const, minInterval: 1, splitLine: { lineStyle: { color: TEMA_GRAFICO.grade } }, axisLabel: { color: TEMA_GRAFICO.texto, formatter: formato ?? numeroDoEixo }, ...(formato ? { max: 100 } : {}) },
  });
  const quantos = (a: number, b: number) => Math.round((a / b) * 100);
  const papeis = PAPEIS.map(([k, r]) => [r, d.papeis[k]] as [string, number]).filter(([, v]) => v);
  const acesso = ACESSO.map(([k, r]) => [r, x.acesso[k] ?? 0] as [string, number]).filter(([, v]) => v);

  return <>
    <section aria-label="Números da produção declarada" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {[
        { rotulo: 'Obras', valor: d.total, ajuda: 'Obras diferentes declaradas à CAPES de 2017 a 2024. A mesma obra declarada várias vezes conta uma.' },
        { rotulo: 'Autores por obra', valor: d.autores === null ? '-' : n(d.autores), ajuda: 'Média de nomes na autoria, como foram declarados.' },
        { rotulo: 'Com discente ou egresso', valor: parte(formacao, d.total), ajuda: `${n(formacao)} obras têm ao menos um discente ou egresso na autoria. Os papéis são os que o programa declarou.` },
        { rotulo: 'Com autor externo', valor: parte(d.papeis.externo, d.total), ajuda: `${n(d.papeis.externo)} obras têm ao menos um participante externo ao programa.` },
        { rotulo: 'Ligadas a uma tese', valor: d.ligadas_tese, ajuda: 'Obras que o programa ligou a uma tese ou dissertação do catálogo da CAPES.' },
        { rotulo: 'Em mais de um programa', valor: d.varios_programas, ajuda: 'Obras que também foram declaradas por outro programa da UFSC.' },
        { rotulo: 'Com DOI', valor: parte(d.com_doi, d.total), ajuda: `${n(d.com_doi)} obras têm DOI, declarado à CAPES ou achado no OpenAlex. Livros, capítulos e anais costumam não ter.` },
        { rotulo: 'Glosadas', valor: d.glosadas, ajuda: 'Obras que a CAPES desconsiderou na avaliação em todas as declarações. Continuam na conta.' },
        { rotulo: 'Em acesso aberto', valor: x.obras ? parte(abertas(d), x.obras) : '-', ajuda: x.obras ? fonte : 'Nenhuma destas obras foi achada no OpenAlex.' },
        { rotulo: 'Citações', valor: x.obras ? x.citacoes : '-', ajuda: x.obras ? `${fonte} Citação não mede qualidade, e obra recente teve menos tempo para ser citada.` : 'Nenhuma destas obras foi achada no OpenAlex.' },
      ].map((k) => <Kpi key={k.rotulo} className="!gap-0 !p-3 [&_.kpi-rotulo]:text-[.68rem] [&_.kpi-rotulo]:tracking-normal [&_.kpi-valor]:text-xl" {...k} />)}
    </section>

    <Card className="space-y-2">
      <div className="flex items-center gap-2"><h3 className="text-base font-semibold">O que os números mostram</h3>
        <Dica rotulo="Como ler: o que os números mostram"><p>As frases são montadas por contagem, sem IA. Cada obra entra no primeiro ano-base em que foi declarada nesta seleção, então uma obra declarada em 2018 e em 2022 conta em 2018.</p><p>Só descrevem o que foi declarado à CAPES: não medem qualidade, não comparam programas e não são ranking.</p></Dica></div>
      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-200">{frases.map((f) => <li key={f}>{f}</li>)}</ul>
    </Card>

    <div className="grid gap-4 [&>*]:min-w-0 lg:grid-cols-2">
      {anos.length > 1 && <Card><Grafico mesmaAltura altura={300} leitura={{
        titulo: 'Obras declaradas por ano', descricao: 'Barras: obras por ano-base, empilhadas por tipo. Cada obra conta uma vez, no primeiro ano em que foi declarada.',
        linhas: d.anos.map((a) => ({ ...a, total: total(a) })),
        colunas: [{ chave: 'ano', rotulo: 'Ano-base', render: (l) => String(l.ano) }, { chave: 'total', rotulo: 'Obras (n)' }, ...tipos.map((t) => ({ chave: t, rotulo: ROTULO_TIPO[t][1] }))],
      }} option={{ ...eixos(), tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        series: tipos.map((t) => ({ name: ROTULO_TIPO[t][1], type: 'bar', stack: 'total', barMaxWidth: 40, itemStyle: { color: TEMA_GRAFICO.paleta[COR_DO_TIPO[t]] }, data: d.anos.map((a) => a[t]) })) }} /></Card>}
      {anos.length > 1 && <Card><Grafico mesmaAltura altura={300} leitura={{
        titulo: 'Quem participa, ano a ano', descricao: 'Linhas: parte das obras de cada ano (%) com ao menos um discente ou egresso na autoria, e com ao menos um participante externo. As duas podem valer para a mesma obra.',
        linhas: d.anos.map((a) => ({ ano: a.ano, formacao: quantos(a.formacao, total(a)), externo: quantos(a.externo, total(a)), total: total(a) })),
        colunas: [{ chave: 'ano', rotulo: 'Ano-base', render: (l) => String(l.ano) }, { chave: 'formacao', rotulo: 'Com discente ou egresso (%)' }, { chave: 'externo', rotulo: 'Com autor externo (%)' }, { chave: 'total', rotulo: 'Obras (n)' }],
      }} option={{ ...eixos('{value}%'), tooltip: { trigger: 'axis' },
        series: ([['formacao', 'Com discente ou egresso', 0], ['externo', 'Com autor externo', 2]] as const).map(([k, r, cor]) => ({ name: r, type: 'line', lineStyle: { width: 2.5 }, symbolSize: 7, itemStyle: { color: TEMA_GRAFICO.paleta[cor] }, data: d.anos.map((a) => quantos(a[k], total(a))) })) }} /></Card>}
      <Barras titulo="Quem assina as obras" descricao="Barras: obras com ao menos um autor de cada papel, como o programa declarou. Uma obra pode entrar em mais de um papel." rotulo="Papel" dados={papeis} cor={1} />
      <Barras titulo="Idioma das obras" descricao="Barras: obras por idioma. A CAPES publica o idioma em mais de uma grafia, e às vezes só como nacional ou estrangeiro: nacional foi contado como português." rotulo="Idioma" dados={idiomas} cor={3} />
      <Barras titulo="Periódicos mais frequentes" descricao="Barras: artigos por periódico, os 10 primeiros. O nome vai sem ISSN nem suporte (impresso, online). Frequência não mede a qualidade da revista." rotulo="Periódico" dados={d.periodicos_top.map((p) => [p.nome, p.obras])} cor={2} largo />
      {d.programas > 1 && <Barras titulo="Programas que declararam estas obras" descricao="Barras: obras desta seleção declaradas por cada programa, os 10 primeiros. Uma obra declarada por dois programas conta nos dois." rotulo="Programa" dados={d.programas_top.map((p) => [`${p.nome ?? 'programa'} (${p.codigo})`, p.obras])} cor={6} largo />}
      <Barras titulo="Acesso às obras" descricao={`Barras: obras por tipo de acesso. ${fonte}`} rotulo="Acesso" dados={acesso} cor={5} largo />
      {x.obras > 0 && <Barras titulo="Citações por obra" descricao={`Barras: obras por faixa de citações recebidas. ${fonte} Citação não mede qualidade, e obra recente teve menos tempo para ser citada.`} rotulo="Citações" dados={FAIXAS.map((f, i) => [f, x.faixas[i]])} cor={4} emOrdem />}
    </div>

    {d.citadas.length > 0 && <Card className="space-y-3">
      <div className="flex items-center gap-2"><h3 className="text-base font-semibold">Obras mais citadas</h3><Dica rotulo="Como ler: obras mais citadas"><p>{fonte}</p><p>A lista é de obras, não de pessoas. Citação não mede qualidade, e áreas diferentes citam em ritmos diferentes.</p></Dica></div>
      <ol className="space-y-3 text-sm">{d.citadas.map((o) => <li key={o.id} className="flex gap-3">
        <span className="w-14 shrink-0 text-right tabular-nums"><span className="text-base font-semibold text-slate-100">{n(o.citacoes)}</span><span className="block text-xs text-slate-400">{o.citacoes === 1 ? 'citação' : 'citações'}</span></span>
        <div className="min-w-0"><p className="break-words text-slate-200">{o.titulo}</p>
          <p className="flex flex-wrap items-center gap-x-3 text-xs text-slate-400">{ROTULO_TIPO[o.tipo][0]}, {o.ano}{o.doi && <LinkExterno href={`https://doi.org/${o.doi}`}>DOI {o.doi}</LinkExterno>}</p></div>
      </li>)}</ol>
    </Card>}
  </>;
}

/** Um ranking em barras, com a tabela dos mesmos dados. `emOrdem`: as categorias já têm ordem própria (faixas). */
function Barras({ titulo, descricao, rotulo, dados, cor, largo = false, emOrdem = false }: {
  titulo: string; descricao: string; rotulo: string; dados: Array<[string, number]>; cor: number; largo?: boolean; emOrdem?: boolean;
}) {
  if (!dados.length) return null;
  const option = barrasHorizontais(dados, titulo, TEMA_GRAFICO.paleta[cor], 'Obras (n)', largo ? 190 : 150);
  if (emOrdem) {
    const deBaixo = [...dados].reverse();
    (option.yAxis as { data: string[] }).data = deBaixo.map(([r]) => r);
    (option.series as Array<{ data: number[] }>)[0].data = deBaixo.map(([, v]) => v);
  }
  return <Card><Grafico mesmaAltura altura={300} option={{ ...option, title: { show: false }, grid: { left: 8, right: 48, top: 8, bottom: 28, containLabel: true } }}
    leitura={{ titulo, descricao, linhas: dados.map(([nome, obras]) => ({ nome, obras })), colunas: [{ chave: 'nome', rotulo }, { chave: 'obras', rotulo: 'Obras (n)' }] }} /></Card>;
}
