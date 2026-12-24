import { NavigationHistory, UnknownPage } from '@/components/layout/NavigationHistory';
import { abaDaPagina, type Aba, type Page } from '@/lib/navigation';
import { useNavigation } from '@/services/navigation';
import { useNavigationPosition } from '@/hooks/useNavigationPosition';
import { SessionStatus } from '@/components/layout/SessionStatus';
import { memo, Suspense, useDeferredValue, useEffect, type ReactNode } from 'react';
import { BarraInferior } from '@/components/layout/BarraInferior';
import { GuiaDeLeitura, VLibras } from '@/components/layout/Acessibilidade';
import { CabecalhoDaPagina, ConviteColecao } from '@/components/layout/CabecalhoDaPagina';
import { TrilhoDeAbas } from '@/components/layout/TrilhoDeAbas';
import { OfertaDeExemplo, useTourGuiado } from '@/components/layout/TourGuiado';
import { Apresentacao } from '@/components/layout/Apresentacao';
import { FundoDinamico, VeuDoFundo } from '@/components/layout/FundoDinamico';
import { PapelDeParede } from '@/components/layout/PapelDeParede';
import { useAparencia } from '@/services/aparencia';
import { useSabemosStore } from '@/stores/useSabemosStore';
import { AtividadesIA } from '@/components/ui/AtividadesIA';
import { PainelAtividades } from '@/components/ui/Atividade';
import { LimiteDeErro } from '@/components/ui/LimiteDeErro';
import { calcularSna } from '@/services/calculos';
import { preguicoso } from '@/lib/preguicoso';
import type { Rota } from '@/types';

// Cada página de análise é um pedaço próprio do bundle: quem abre o Sabemos e
// só busca na apresentação não baixa nem avalia o código das telas de análise.
const PAGINAS: Record<Rota, ReturnType<typeof preguicoso<object>>> = {
  dashboard: preguicoso(() => import('@/components/dashboard/Dashboard').then((m) => m.Dashboard)),
  busca: preguicoso(() => import('@/components/search-engine/MotorBusca').then((m) => m.MotorBusca)),
  avancada: preguicoso(() => import('@/components/advanced/AnaliseAvancada').then((m) => m.AnaliseAvancada)),
};
const CONSULTOR = preguicoso(() => import('@/components/chat/ConsultorIA').then((m) => m.ConsultorFlutuante));
const NOMES_PAGINA: Record<Rota, string> = { dashboard: 'o Dashboard', busca: 'o Motor de Busca', avancada: 'a Análise Avançada' };

/**
 * As páginas ficam montadas no trilho, e o App renderiza a cada navegação (duas vezes: no
 * clique e quando a página adiada chega). Sem memo, cada troca redesenhava no clique, numa
 * tarefa só, todas as páginas já visitadas: voltar ao Dashboard com as três de análise
 * montadas custava 340 ms de React a CPU 4× (2026-12-17). Com as props iguais, o React
 * pula a página inteira. Os elementos abaixo são constantes pelo mesmo motivo.
 */
const Cabecalho = memo(CabecalhoDaPagina);
const TOPO = <><PainelAtividades /><AtividadesIA /></>;
const ConteudoDaAba = memo(function ConteudoDaAba({ aba, naoEncontrada, comDados, tour }: {
  aba: Aba; naoEncontrada: boolean; comDados: boolean; tour: ReturnType<typeof useTourGuiado>;
}) {
  if (aba === 'inicio') return naoEncontrada
    ? <Moldura><UnknownPage /></Moldura>
    : <LimiteDeErro rotulo="a apresentação"><Apresentacao tour={tour} /></LimiteDeErro>;
  return <Moldura>
    {!comDados ? <ConviteColecao rota={aba} /> : <PaginaDeAnalise rota={aba} />}
  </Moldura>;
});

export default function App() {
  const paginaPedida = useNavigation((s) => s.page);
  const dadosCarregados = useSabemosStore((s) => s.dadosCarregados);
  /**
   * Trocar de página (ou sair da apresentação para a análise) monta árvores
   * pesadas: o Dashboard de uma coleção grande levava quase um segundo numa
   * tarefa só, com a tela congelada. A página da tela é adiada: a atual segue
   * viva e animada enquanto a próxima é montada em fatias, e a troca acontece de
   * uma vez quando ela está pronta. Nada muda no que aparece, só deixa de travar.
   */
  const page = useDeferredValue(paginaPedida);
  const dadosNaTela = useDeferredValue(dadosCarregados);
  const docs = useSabemosStore((s) => s.docs);
  const statusSNA = useSabemosStore((s) => s.statusSNA);
  const carregando = useSabemosStore((s) => s.carregando);
  useEffect(() => {
    if (docs.length && statusSNA === 'ocioso') calcularSna(docs);
  }, [docs, statusSNA]);
  // Enquanto a coleção baixa vêm os destinos prováveis e leves — o Dashboard, o
  // Motor de Busca (onde abre o dossiê de um item) e o botão do UFSCão —, para a
  // página montar sem espera quando o download terminar. A Análise Avançada,
  // bem maior, espera a página ficar ociosa: avaliar o código dela no meio do
  // carregamento disputaria a main thread com a montagem da análise.
  useEffect(() => {
    if (carregando || dadosCarregados) { PAGINAS.dashboard.precarregar(); PAGINAS.busca.precarregar(); CONSULTOR.precarregar(); }
    if (!dadosCarregados) return;
    // Com a análise na tela: o código da Análise Avançada e o catálogo padrão do
    // Motor de Busca, montado em fatias, para o primeiro clique não pagar por ele.
    const depoisDaCarga = () => {
      PAGINAS.avancada.precarregar();
      void Promise.all([import('@/hooks/useDadosDerivados'), import('@/lib/busca-categorias')])
        .then(([{ derivadosDe }, { aquecerCatalogo }]) => aquecerCatalogo(derivadosDe(useSabemosStore.getState().docs).indices))
        .catch(() => { /* o Motor de Busca monta o catálogo quando abrir */ });
    };
    if (typeof window.requestIdleCallback !== 'function') {
      const t = window.setTimeout(depoisDaCarga, 1500);
      return () => window.clearTimeout(t);
    }
    const id = window.requestIdleCallback(depoisDaCarga, { timeout: 1500 });
    return () => window.cancelIdleCallback(id);
  }, [carregando, dadosCarregados]);
  const conteudoRef = useNavigationPosition(page);
  // O tour vive aqui, montado o tempo todo: ele navega entre as abas, e um tour
  // preso a uma página morreria quando ela saísse da tela.
  const tour = useTourGuiado();

  // Um desenho só, na mesma posição da árvore em todas as abas: o React o mantém
  // montado ao trocar de aba, e o fundo segue em movimento em vez de sumir e
  // recomeçar com outro sorteio de pontos e outro worker.
  // No estilo Cristal o desenho é o papel de parede (sem worker nem canvas); fora
  // da Home, onde as páginas de análise escrevem direto no fundo, fica em repouso.
  // Com efeitos mínimos o Verde Luminoso fica sem a rede (nem worker nem canvas); o papel
  // do Cristal continua, só com o céu (src/estilos/efeitos.css).
  const cristal = useAparencia((s) => s.estilo === 'cristal');
  const semRede = useAparencia((s) => s.efeitos === 'minimo');
  const aba = abaDaPagina(paginaPedida);
  const papel = cristal ? <PapelDeParede repouso={aba !== 'inicio'} /> : null;
  const fundo = cristal || semRede ? null : <FundoDinamico className="fixed inset-0" veu={false} />;
  const analysisId = useSabemosStore((s) => s.analysisId);

  const naoEncontrada = page === 'nao-encontrada';
  const conteudo = (a: Aba) => <ConteudoDaAba aba={a} naoEncontrada={naoEncontrada} comDados={dadosNaTela} tour={tour} />;

  // `.eco-fundo ~ *` torna relativos os irmãos do fundo e do véu (para ficarem por
  // cima deles). Por isso tudo vai num contêiner, e o véu num seu: a barra inferior
  // e o botão do UFSCão, irmãos do véu, deixariam de ser `fixed`.
  return <>{papel}{fundo}
    <div className="relative h-dvh">
    {/* `fixed`: o conteúdo rola dentro das abas, e um véu absoluto rolaria junto. */}
    <div aria-hidden="true" className="fixed inset-0"><VeuDoFundo className="absolute inset-0" /></div>
    {/* O trilho anda no clique (`paginaPedida`); a página nova monta adiada (`page`). */}
    <TrilhoDeAbas atual={aba} montar={abaDaPagina(page)} geracao={analysisId} refAtual={conteudoRef}
      comCabecalho={aba !== 'inicio' || paginaPedida === 'nao-encontrada'}
      cabecalho={<div className="mx-auto w-full max-w-[1400px] px-3 pt-4 sm:px-6 lg:px-8 lg:pt-6">
        {/* Na Home o cabeçalho fica invisível, já com o do Dashboard: é o que aparece ao sair dela. */}
        <Cabecalho page={aba !== 'inicio' ? aba : paginaPedida === 'nao-encontrada' ? paginaPedida : 'dashboard'} aoFazerTour={tour.comecar} />
      </div>}
      topo={TOPO} conteudo={conteudo} />
    <BarraInferior />
    <GuiaDeLeitura />
    <VLibras />
    <OfertaDeExemplo tour={tour} />
    {/* Sem coleção, o UFSCão conversa sobre o acervo inteiro; com coleção, sobre a análise. */}
    <LimiteDeErro rotulo="o UFSCão" aoTentarDeNovo={CONSULTOR.renovar}>
      {/* Sem fallback: o botão flutuante aparece quando o pedaço chega (em geral já chegou). */}
      <Suspense fallback={null}><CONSULTOR.Componente acervo={!dadosCarregados} /></Suspense>
    </LimiteDeErro>
    </div>
  </>;
}

/**
 * Tudo que não é a Home: avisos da sessão e do histórico, e a página (o cabeçalho fica acima do trilho).
 * `shrink-0`: numa coluna flex o item encolheria até o `min-h-full`, e o conteúdo que
 * transborda escaparia da caixa sem rolagem completa.
 */
function Moldura({ children }: { children: ReactNode }) {
  return <div className="mx-auto min-h-full w-full min-w-0 max-w-[1400px] shrink-0 px-3 sm:px-6 lg:px-8">
    <SessionStatus />
    <NavigationHistory />
    {children}
  </div>;
}

/**
 * A página de análise da rota, isolada num limite de erro: se ela quebrar (ou
 * o pedaço dela não baixar), a lateral, o histórico e a sessão continuam de pé.
 */
function PaginaDeAnalise({ rota }: { rota: Page }) {
  if (rota !== 'dashboard' && rota !== 'busca' && rota !== 'avancada') return null;
  const pagina = PAGINAS[rota];
  return <LimiteDeErro rotulo={NOMES_PAGINA[rota]} aoTentarDeNovo={pagina.renovar}>
    <Suspense fallback={<p role="status" className="text-sm text-slate-400">Abrindo {NOMES_PAGINA[rota]}…</p>}>
      <pagina.Componente />
    </Suspense>
  </LimiteDeErro>;
}
