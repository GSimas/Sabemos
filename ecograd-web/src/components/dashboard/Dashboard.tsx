import { Suspense, useMemo } from 'react';
import { BookOpenText, Layers, Library, Trophy } from 'lucide-react';
import { BlocoEmJanela } from '@/components/ui/BlocoEmJanela';
import { Tabs } from '@/components/ui/Tabs';
import { AnalisesOcultas, Card, Kpi, Expander } from '@/components/ui/primitives';
import type { AnaliseOculta } from '@/lib/relevancia';
import { Destaques } from './Destaques';
import { FichaTecnica } from './FichaTecnica';
import { PanoramaRecorte } from './PanoramaRecorte';
import { ProducaoPorAno } from './ProducaoPorAno';
import { useDadosDerivados } from '@/hooks/useDadosDerivados';
import { rotuloAnaliseAtiva, useSabemosStore } from '@/stores/useSabemosStore';
import { Trabalhos } from '@/components/results/Trabalhos';
import { CoberturaAnalise } from '@/components/results/CoberturaAnalise';
import { CoberturaTemporal } from '@/components/results/CoberturaTemporal';
import { PainelRelacionados } from '@/components/results/Relacoes';
import { relacionados } from '@/lib/resultados';
import { ComparacaoColecoes, TiposFontePorColecao } from './ComparacaoColecoes';
import { resumoRegistros, periodoTexto } from '@/lib/resultados';
import { ehColecaoExtra, ehNivelExtra } from '@/lib/entities';
import { RecorteAtivo } from '@/components/layout/RecorteAtivo';
import { configProducaoCapes } from '@/lib/config-indice';
import { programasDasColecoes } from '@/lib/programas-capes';
import { pessoasDoRecorte } from '@/lib/recorte';
import { preguicoso } from '@/lib/preguicoso';
import { cn } from '@/lib/utils';

// A produção declarada à CAPES (consulta, validação e lista de obras) só é baixada quando a janela abre:
// o Dashboard precisa apenas da lista de programas ligados, para saber se mostra o botão.
const { Componente: ProducaoDoPrograma } = preguicoso(
  () => import('@/components/results/ProducaoDoPrograma').then((m) => m.ProducaoDoPrograma));
// A primeira aba da janela: é ela que o botão adianta, e ela já traz o módulo da lista.
const { Componente: IndicadoresProducao, precarregar: precarregarProducao } = preguicoso(
  () => import('@/components/results/IndicadoresProducao').then((m) => m.IndicadoresProducao));
const { Componente: ProducaoDasPessoas } = preguicoso(
  () => import('@/components/results/ProducaoDoPrograma').then((m) => m.ProducaoDasPessoas));

/** Série no tempo, indicadores e panorama em texto à vista; destaques, trabalhos e fontes abrem em janelas a partir de três botões. */
export function Dashboard() {
  const { docs, conjuntos, contagens, niveis } = useDadosDerivados();
  const snaGlobal = useSabemosStore((s) => s.snaGlobal);
  const statusSNA = useSabemosStore((s) => s.statusSNA);
  const rotulo = useSabemosStore(rotuloAnaliseAtiva);

  const recortada = useSabemosStore((s) => s.recorte.some((i) => i.tipo !== 'Coleção'));
  const ppg = useSabemosStore((s) => s.programasSelecionados);
  const tcc = useSabemosStore((s) => s.cursosTccSelecionados);
  // `cursosTccSelecionados` guarda também as coleções de iniciação científica e de eventos.
  const soTcc = tcc.filter((n) => !ehColecaoExtra(n));
  const nomes = useMemo(() => [...new Set([...ppg, ...tcc, ...docs.map((d) => d.programa_origem)])].sort(), [docs, ppg, tcc]);
  const cobertura = useMemo(() => resumoRegistros(docs), [docs]);
  const extras = useMemo(() => docs.filter((d) => ehNivelExtra(d.nivel_academico)).length, [docs]);
  const docsPpg = useMemo(() => docs.filter((d) => ppg.includes(d.programa_origem) && !tcc.includes(d.programa_origem)), [docs, ppg, tcc]);
  // Produção declarada à CAPES dos programas ligados pelas teses às coleções de pós selecionadas.
  const producaoCapes = configProducaoCapes();
  const programasCapes = useMemo(() => (producaoCapes ? programasDasColecoes(ppg.filter((n) => !tcc.includes(n))) : []), [producaoCapes, ppg, tcc]);
  // Com pessoas escolhidas no recorte, a produção é só a delas, e não a do programa inteiro (pedido do dono).
  const recorte = useSabemosStore((s) => s.recorte);
  const pessoasCapes = useMemo(() => (producaoCapes ? pessoasDoRecorte(recorte) : []), [producaoCapes, recorte]);

  /**
   * Colunas que o mapa de cobertura teria. Com uma só, o heatmap vira uma
   * tira e o gráfico de volume, uma barra: os números já estão na cobertura
   * em texto, logo acima. Um único ano não permite intervalo contínuo, então
   * `resumoRegistros` basta para decidir sem refazer o cálculo do mapa.
   */
  const colunasCobertura = cobertura.anos + (cobertura.semAno > 0 ? 1 : 0);
  const ocultas: AnaliseOculta[] = [
    ...(colunasCobertura > 1 ? [] : [{
      nome: 'Cobertura de metadados por ano',
      motivo: colunasCobertura === 0 ? 'não há registros a mapear' : 'os registros cabem em uma única coluna do mapa',
    }]),
    ...(nomes.length > 1 ? [] : [{
      nome: 'Comparar coleções',
      motivo: 'há uma só coleção no recorte, sem par a comparar',
    }]),
  ];

  const indicadores = [
    { rotulo: 'Registros', valor: docs.length, ajuda: 'Registros carregados: não necessariamente trabalhos únicos.' },
    { rotulo: 'Trabalhos únicos', valor: cobertura.trabalhosUnicos, ajuda: `Links distintos do repositório somados aos registros sem link, que não são deduplicáveis e contam um cada; ${(cobertura.comFonte - cobertura.fontesDistintas).toLocaleString('pt-BR')} registros repetem um link. Nada é fundido por semelhança de título; não é deduplicação científica.` },
    { rotulo: recortada ? 'Coleções de origem' : 'Coleções', valor: nomes.length, ajuda: recortada ? 'Coleções em que os itens escolhidos aparecem.' : 'Coleções selecionadas e carregadas por inteiro.' },
    { rotulo: 'Período', valor: periodoTexto(cobertura), ajuda: `Do primeiro ao último ano com registro; ${cobertura.semAno.toLocaleString('pt-BR')} registros sem ano.` },
    { rotulo: 'Com resumo', valor: cobertura.comResumo, ajuda: `Registros que trazem resumo, de ${docs.length.toLocaleString('pt-BR')} carregados.` },
    { rotulo: 'Autores', valor: conjuntos.autores.size, ajuda: 'Nomes distintos na autoria. São nomes, não pessoas: homônimos colapsam num nome só e grafias diferentes da mesma pessoa contam separado.' },
    { rotulo: 'Orientadores', valor: conjuntos.orientadores.size, ajuda: 'Nomes distintos na orientação, não pessoas. Quem também coorienta aparece nos dois blocos.' },
    { rotulo: 'Coorientadores', valor: conjuntos.coorientadores.size, ajuda: 'Nomes distintos na coorientação, não pessoas. Quem também orienta aparece nos dois blocos.' },
    { rotulo: 'Palavras-chave', valor: conjuntos.keywords.size, ajuda: 'Termos distintos como vieram da base, sem unificação de sinônimos, plural ou grafia.' },
    { rotulo: 'Macrotemas', valor: contagens.macrotemas.size, ajuda: 'Classes atribuídas pelo processamento da base (`pipeline_ufsc.py`, NMF + Gemini), não declaradas pelos autores.' },
  ];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold">{recortada ? 'Explore o recorte selecionado' : 'Explore a produção das coleções'}</h1>
        <p className="text-sm text-slate-400">Base: {rotulo}</p>
      </header>

      <RecorteAtivo />

      {extras > 0 && extras < docs.length && <p role="note" className="text-sm leading-relaxed text-amber-200">
        Esta análise mistura {extras.toLocaleString('pt-BR')} {extras === 1 ? 'registro' : 'registros'} de iniciação científica ou de eventos com {(docs.length - extras).toLocaleString('pt-BR')} de
        teses, dissertações e TCCs. Os indicadores somam todos; o gráfico por ano separa os tipos.
      </p>}

      {/* A série no tempo e, ao lado, todos os indicadores de uma vez (pedido do dono, 17/12/2026: sem faixa rolando). */}
      <div className={cn('grid gap-4', cobertura.anos > 1 && 'lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
        {cobertura.anos > 1 && <Card><ProducaoPorAno docs={docs} /></Card>}
        <section aria-label="Indicadores do recorte" className="flex min-w-0 flex-col gap-2">
          <div className="flex items-center gap-2"><h2 className="text-sm font-medium">Indicadores do recorte</h2><CoberturaAnalise docs={docs} emDica /></div>
          <div className={cn('grid flex-1 grid-cols-2 gap-2', cobertura.anos > 1 ? 'sm:max-lg:grid-cols-5' : 'sm:grid-cols-5')}>
            {indicadores.map((i) => <Kpi key={i.rotulo} vidro className="justify-center !gap-0 !p-3 [&_.kpi-rotulo]:text-[.68rem] [&_.kpi-rotulo]:tracking-normal [&_.kpi-valor]:text-xl" {...i} />)}
          </div>
        </section>
      </div>

      <PanoramaRecorte docs={docs} colecoes={nomes} />

      {/* Os blocos longos viram botões: a página mostra o essencial e cada
          leitura detalhada abre numa janela, sem empurrar o resto para baixo. */}
      <div role="group" aria-label="Aprofundar a análise" className="grid gap-3 md:grid-cols-3">
        <BlocoEmJanela titulo="Destaques do Ecossistema" elemento={rotulo} icone={<Trophy size={20} aria-hidden="true" />}
          descricao="Rankings por volume, genealogia acadêmica, intermediação e diagrama radial.">
          <Destaques
            docs={docs}
            snaGlobal={snaGlobal}
            contagens={contagens}
            conjuntos={conjuntos}
            niveis={niveis}
            statusSNA={statusSNA}
            semCabecalho
          />
        </BlocoEmJanela>
        {/* Uma janela, três abas (pedido do dono): a lista de trabalhos, os temas e os orientadores. */}
        <BlocoEmJanela titulo="Trabalhos, temas e orientadores" elemento={rotulo} icone={<BookOpenText size={20} aria-hidden="true" />}
          descricao={`${docs.length.toLocaleString('pt-BR')} registros para ler, ${relacionados(docs, 'Palavra-chave').length.toLocaleString('pt-BR')} temas e ${relacionados(docs, 'Orientador').length.toLocaleString('pt-BR')} orientadores do recorte.`}>
          <Tabs chaveSessao="dashboard.leituras" abas={[
            { valor: 'trabalhos', rotulo: 'Trabalhos', conteudo: <Trabalhos docs={docs} sessionKey="dashboard.trabalhos" mostrarResumo={false} semCabecalho /> },
            { valor: 'temas', rotulo: 'Temas', conteudo: <PainelRelacionados docs={docs} tipo="Palavra-chave" titulo="Temas do recorte" porColecao /> },
            { valor: 'orientadores', rotulo: 'Orientadores', conteudo: <PainelRelacionados docs={docs} tipo="Orientador" titulo="Orientadores do recorte" porColecao /> },
          ]} />
        </BlocoEmJanela>
        {producaoCapes && pessoasCapes.length > 0 ? <BlocoEmJanela titulo="Produção declarada à CAPES" elemento={rotulo} icone={<Library size={20} aria-hidden="true" />} precarregar={precarregarProducao}
          descricao={`Artigos, anais, livros e capítulos declarados à CAPES de 2017 a 2024 com ${pessoasCapes.length === 1 ? pessoasCapes[0].nome : `alguma das ${pessoasCapes.length} pessoas do recorte`} na autoria.`}>
          <Suspense fallback={<p className="text-sm text-slate-300">Abrindo a produção declarada à CAPES…</p>}>
            <Tabs chaveSessao="dashboard.producaoCapes" abas={[
              { valor: 'indicadores', rotulo: 'Indicadores', conteudo: <IndicadoresProducao config={producaoCapes} pessoas={pessoasCapes} /> },
              { valor: 'trabalhos', rotulo: 'Trabalhos', conteudo: <ProducaoDasPessoas config={producaoCapes} pessoas={pessoasCapes} /> },
            ]} />
          </Suspense>
        </BlocoEmJanela>
        : producaoCapes && programasCapes.length > 0 && <BlocoEmJanela titulo="Produção declarada à CAPES" elemento={rotulo} icone={<Library size={20} aria-hidden="true" />} precarregar={precarregarProducao}
          descricao={`Artigos, anais, livros e capítulos que ${programasCapes.length === 1 ? `${programasCapes[0].nomeCapes ?? 'o programa'} declarou` : `os ${programasCapes.length} programas declararam`} à CAPES de 2017 a 2024, pela ligação das teses.`}>
          <Suspense fallback={<p className="text-sm text-slate-300">Abrindo a produção declarada à CAPES…</p>}>
            <Tabs chaveSessao="dashboard.producaoCapes" abas={[
              { valor: 'indicadores', rotulo: 'Indicadores', conteudo: <IndicadoresProducao config={producaoCapes} programas={programasCapes} recortada={recortada} /> },
              { valor: 'trabalhos', rotulo: 'Trabalhos', conteudo: <div className="space-y-6">{programasCapes.map((p) => <ProducaoDoPrograma key={p.codigo} config={producaoCapes} programa={p} recortada={recortada} />)}</div> },
            ]} />
          </Suspense>
        </BlocoEmJanela>}
        <BlocoEmJanela titulo="Fontes, cobertura e comparação das coleções" elemento={rotulo} icone={<Layers size={20} aria-hidden="true" />}
          descricao="Contexto institucional, tipos de fonte, cobertura de metadados por ano e comparação entre coleções.">
          <div className="space-y-6">
            <section className="space-y-3">
              <h2 className="text-lg font-semibold">Fontes e contexto institucional</h2>
              {soTcc.length > 0 && <p className="text-sm text-slate-300">O catálogo de TCCs inclui graduação ou especialização; há {soTcc.length} {soTcc.length === 1 ? 'coleção selecionada' : 'coleções selecionadas'}. Essas coleções não recebem nota de programa CAPES. Tipos inconsistentes ou “Outros” são mantidos como registrados na base.</p>}
              {soTcc.length < tcc.length && <p className="text-sm text-slate-300">A iniciação científica e os trabalhos de evento têm catálogo próprio, fora dos números do acervo, e não recebem nota de programa CAPES.</p>}
              {ppg.length > 0 ? <section aria-labelledby="fontes-capes" className="space-y-2"><h3 id="fontes-capes" className="text-base font-semibold">Vínculos CAPES e síntese por IA</h3><FichaTecnica docs={docsPpg} programas={ppg.filter((n) => !tcc.includes(n))} /></section> : <p className="text-sm text-slate-300">Não há coleção de pós-graduação selecionada para a ficha institucional. O Panorama UFSC completo continua disponível no menu.</p>}
            </section>
            {/* Abertos, sem recolher (pedido do dono): a janela já é o lugar do detalhe. */}
            <section aria-labelledby="fontes-tipos" className="space-y-2">
              <h3 id="fontes-tipos" className="text-base font-semibold">Tipos e repetições de fonte por coleção</h3>
              <TiposFontePorColecao docs={docs} nomes={nomes} />
            </section>
            {colunasCobertura > 1 && <section aria-labelledby="fontes-cobertura" className="space-y-2">
              <h3 id="fontes-cobertura" className="text-base font-semibold">Cobertura de metadados por ano</h3>
              <CoberturaTemporal docs={docs} />
            </section>}
            <div className="space-y-2">
              {nomes.length > 1 && <Expander titulo="Comparar coleções" lazy>
                <ComparacaoColecoes docs={docs} nomes={nomes} tcc={tcc} ppg={ppg} />
              </Expander>}
            </div>
            <AnalisesOcultas itens={ocultas} />
          </div>
        </BlocoEmJanela>
      </div>
    </div>
  );
}
