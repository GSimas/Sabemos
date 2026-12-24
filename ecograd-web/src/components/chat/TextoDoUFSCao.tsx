import { memo, Suspense, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ArrowDownWideNarrow, ChartArea, ChartBar, ChartColumn, ChartLine, ChartPie, ChartScatter, CircleDashed, Grid3x3, LayoutDashboard, Layers, Radar, type LucideIcon } from 'lucide-react';
import { Grafico } from '@/components/ui/Chart';
import { LimiteDeErro } from '@/components/ui/LimiteDeErro';
import { markdownParaHtml } from '@/lib/markdown';
import { semMarcas } from '@/lib/mencoes';
import { preguicoso } from '@/lib/preguicoso';
import { partesDaResposta } from '@/lib/ufscao-blocos';
import {
  alturaDoGrafico, lerGrafico, NOMES_DOS_TIPOS, opcaoDoGrafico, ordenarGrafico, podeEmpilhar, podeOrdenar, tabelaDoGrafico, tiposPossiveis,
  type GraficoDaResposta, type TipoDeGrafico,
} from '@/lib/ufscao-grafico';

// O Mermaid só é baixado por quem recebe um diagrama.
const MERMAID = preguicoso(() => import('./DiagramaMermaid').then((m) => m.DiagramaMermaid));

/** Enquanto escreve, as menções ainda não viram botão: só o texto, sem as marcas. */
const semMencoes = (markdown: string) => markdownParaHtml(semMarcas(markdown));

/**
 * A resposta do UFSCão na tela: texto em Markdown (com tabelas) e, no meio dele,
 * os gráficos e diagramas que o modelo pediu. `paraHtml` é como cada conversa
 * converte o texto corrido (citações e menções clicáveis) e precisa ser estável
 * entre renderizações: é ele que decide se um trecho é refeito.
 */
export function TextoDoUFSCao({ texto, paraHtml = semMencoes, escrevendo = false, aoClicar }: {
  texto: string;
  paraHtml?: (markdown: string) => string;
  escrevendo?: boolean;
  aoClicar?: (e: MouseEvent<HTMLDivElement>) => void;
}) {
  const partes = useMemo(() => {
    const p = partesDaResposta(texto);
    const ultima = p.at(-1);
    if (escrevendo && ultima?.tipo === 'texto') ultima.conteudo += '▌';
    return p;
  }, [texto, escrevendo]);
  // `presentation`: a caixa só recolhe o clique dos botões que nascem no HTML, já operáveis por teclado.
  return <div className="min-w-0 space-y-3" role="presentation" onClick={aoClicar}>
    {partes.map((p, i) => {
      if (p.tipo === 'texto') return <Trecho key={i} markdown={p.conteudo} paraHtml={paraHtml} />;
      if (p.aberta && escrevendo) return <p key={i} className="text-xs text-slate-400">{p.tipo === 'grafico' ? 'Montando o gráfico…' : 'Montando o diagrama…'}</p>;
      return p.tipo === 'grafico' ? <GraficoDoUFSCao key={i} json={p.conteudo} /> : <Diagrama key={i} codigo={p.conteudo} />;
    })}
  </div>;
}

// `memo` nos três: a cada pedaço que chega a conversa renderiza, e só o último trecho mudou.
const Trecho = memo(function Trecho({ markdown, paraHtml }: { markdown: string; paraHtml: (markdown: string) => string }) {
  const html = useMemo(() => paraHtml(markdown), [markdown, paraHtml]);
  // O HTML vem de `markdownParaHtml`, que escapa o texto do modelo antes de marcar.
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: html }} />;
});

const Diagrama = memo(function Diagrama({ codigo }: { codigo: string }) {
  return <LimiteDeErro rotulo="este diagrama" aoTentarDeNovo={MERMAID.renovar}>
    <Suspense fallback={<p role="status" className="text-xs text-slate-400">Desenhando o diagrama…</p>}><MERMAID.Componente codigo={codigo} /></Suspense>
  </LimiteDeErro>;
});

const ICONES: Record<TipoDeGrafico, LucideIcon> = {
  barras: ChartColumn, barras_horizontais: ChartBar, linha: ChartLine, area: ChartArea, pizza: ChartPie, rosca: CircleDashed,
  blocos: LayoutDashboard, radar: Radar, mapa_calor: Grid3x3, dispersao: ChartScatter,
};

const GraficoDoUFSCao = memo(function GraficoDoUFSCao({ json }: { json: string }) {
  const g = useMemo(() => lerGrafico(json), [json]);
  if (!g) {
    return <div className="eco-bloco-ufscao">
      <p className="aviso text-xs">O gráfico veio com dados que não fecham e não foi desenhado, para não mostrar um valor no lugar de outro. Peça ao UFSCão para refazer.</p>
      <details className="text-xs"><summary className="cursor-pointer text-slate-300">O que ele enviou</summary><pre><code>{json.trim()}</code></pre></details>
    </div>;
  }
  return <GraficoInterativo original={g} />;
});

/** O gráfico com os controles de quem lê: outro tipo com os mesmos dados, ordem por valor e empilhamento. */
function GraficoInterativo({ original }: { original: GraficoDaResposta }) {
  const [tipo, setTipo] = useState(original.tipo);
  const [ordenado, setOrdenado] = useState(false);
  const [empilhado, setEmpilhado] = useState(original.empilhado);
  const g = useMemo(() => {
    const novo = { ...original, tipo, empilhado };
    return ordenado ? ordenarGrafico(novo) : novo;
  }, [original, tipo, ordenado, empilhado]);
  // O que a pessoa desligou na legenda continua desligado ao trocar de tipo ou de ordem: o ECharts refaz o desenho e esqueceria.
  const naLegenda = useRef<Record<string, boolean>>({});
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const option = useMemo(() => { const o = opcaoDoGrafico(g); return { ...o, legend: { ...o.legend, selected } }; }, [g, selected]);
  const eventos = useMemo(() => ({ legendselectchanged: (e: unknown) => { naLegenda.current = { ...naLegenda.current, ...(e as { selected: Record<string, boolean> }).selected }; } }), []);
  const tipos = useMemo(() => tiposPossiveis(original), [original]);
  const botao = (nome: string, Icone: LucideIcon, ligado: boolean, acao: () => void) => <button key={nome} type="button" className="btn px-2.5 text-xs" aria-pressed={ligado} onClick={() => { setSelected(naLegenda.current); acao(); }}>
    <Icone size={14} className="shrink-0" aria-hidden /> {nome}</button>;
  const ordenavel = podeOrdenar(original) && tipo !== 'blocos';
  const empilhavel = podeEmpilhar(original, tipo);
  return <div className="eco-bloco-ufscao">
    <Grafico altura={alturaDoGrafico(g)} option={option} onEvents={eventos} leitura={{
      titulo: g.titulo,
      descricao: `${g.descricao ? `${g.descricao} ` : ''}Gráfico montado pelo UFSCão com os dados da resposta: confira os números antes de usar.`,
      ...tabelaDoGrafico(g),
    }} rodape={<>
      {tipos.length > 1 && <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de gráfico">
        {tipos.map((t) => botao(NOMES_DOS_TIPOS[t], ICONES[t], t === tipo, () => setTipo(t)))}</div>}
      {(ordenavel || empilhavel) && <div className="flex flex-wrap gap-2" role="group" aria-label="Como mostrar os dados">
        {ordenavel && botao('Maior primeiro', ArrowDownWideNarrow, ordenado, () => setOrdenado(!ordenado))}
        {empilhavel && botao('Empilhar', Layers, empilhado, () => setEmpilhado(!empilhado))}</div>}
    </>} />
  </div>;
}
