import { ChevronLeft, ChevronRight, FilterX } from 'lucide-react';
import { Select } from '@/components/ui/Select';
import { TextoDoAcervo } from '@/components/ui/primitives';
import { useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useSessionField } from '@/hooks/useSessionField';
import { filtrarComAdicionais, fonteSegura, SO_ADICIONAIS, SO_REPOSITORIO, type FiltroTrabalhos, type TrabalhoAdicional } from '@/lib/resultados';
import { VerPdf } from '@/components/results/VisualizadorPdf';
import { useSabemosStore } from '@/stores/useSabemosStore';
import type { Documento } from '@/types';
/**
 * Os dois caminhos para o documento: o PDF, quando o repositório o serve aberto,
 * e a página do registro, que sempre vale — é lá que estão os metadados
 * completos, e é para lá que se vai quando o texto é restrito.
 */
export function FonteTrabalho({ doc, compacto = false }: { doc: Documento; compacto?: boolean }) {
  const url = fonteSegura(doc.url);
  return <><VerPdf doc={doc} compacto={compacto} />{url
    ? <a className={`btn min-h-11 text-eco-accent${compacto ? ' flex-1 px-2.5' : ''}`} href={url} target="_blank" rel="noopener noreferrer">{compacto ? <span className="whitespace-nowrap">Fonte ↗</span> : 'Abrir fonte original ↗'}<span className="sr-only">{compacto ? ' original' : ''}: {doc.titulo} (nova aba)</span></a>
    : <p className="text-xs text-slate-400">Link de fonte não disponível neste registro.</p>}</>;
}
/**
 * `mostrarResumo`: o Dashboard lista só a ficha; o resumo fica a um clique, em "Ler resumo e detalhes".
 * `semCabecalho`: dentro de uma janela, o título dela já nomeia a lista.
 * `adicionais`: obras de fora do repositório que entram na mesma lista, cada uma com o próprio cartão, sinalizado.
 */
export interface CartaoAdicional extends TrabalhoAdicional { cartao: ReactNode }
const SEM_ADICIONAIS: readonly CartaoAdicional[] = [];
export function Trabalhos({ docs, sessionKey, titulo = 'Trabalhos para ler', mostrarResumo = true, semCabecalho = false, adicionais = SEM_ADICIONAIS }: { docs: readonly Documento[]; sessionKey: string; titulo?: string; mostrarResumo?: boolean; semCabecalho?: boolean; adicionais?: readonly CartaoAdicional[] }) {
  const id = useId();
  const [salvo, setFiltro] = useSessionField<FiltroTrabalhos>(sessionKey + '.filtro', { busca: '', colecao: '', comResumo: false });
  const [pagina, setPagina] = useSessionField(sessionKey + '.pagina', 0);
  // O filtro vale entre dossiês: escolher a origem não se aplica a uma lista que só tem o repositório.
  const filtro = useMemo(() => !adicionais.length && (salvo.colecao === SO_REPOSITORIO || salvo.colecao === SO_ADICIONAIS) ? { ...salvo, colecao: '' } : salvo, [salvo, adicionais]);
  const result = useMemo(() => filtrarComAdicionais(docs, adicionais, filtro), [docs, adicionais, filtro]);
  const nomes = useMemo(() => [...new Set(docs.map((d) => d.programa_origem))].sort(), [docs]);
  const paginaAtual = Math.max(0, Math.min(Number.isInteger(pagina) ? pagina : 0, Math.ceil(result.length / 6) - 1));
  // Sentido da última troca de página: os cartões entram pelo lado da seta clicada.
  // Nulo no primeiro desenho e ao filtrar, que não são passos de página: sem animação.
  const [sentido, setSentido] = useState<'proximo' | 'anterior' | null>(null);
  const secao = useRef<HTMLElement>(null);
  const irPara = (nova: number) => {
    setSentido(nova > paginaAtual ? 'proximo' : 'anterior');
    setPagina(nova);
    // As setas ficam embaixo da lista: no celular a página nova começaria fora da tela.
    // Volta ao primeiro cartão (não aos filtros, que ficam acima dele).
    const lista = secao.current?.querySelector<HTMLElement>('.eco-pagina');
    if (lista && lista.getBoundingClientRect().top < 0) lista.scrollIntoView({ block: 'start', behavior: document.documentElement.dataset.movimento === 'reduzido' ? 'auto' : 'smooth' });
  };
  const alterar = (v: Partial<FiltroTrabalhos>) => { setFiltro({ ...filtro, ...v }); setPagina(0); setSentido(null); };
  const abrir = (d: Documento) => { const s = useSabemosStore.getState(); s.navegarDocumento(s.docs.indexOf(d)); };
  return <section ref={secao} className="space-y-4" aria-label={titulo}>
    {!semCabecalho && <h2 className="text-xl font-semibold">{titulo}</h2>}
    <div role="group" aria-label="Filtros dos trabalhos" className="space-y-4">
    <div className="grid gap-3 md:grid-cols-2">
      <label htmlFor={id} className="space-y-1 text-sm"><span>Buscar nestes trabalhos</span><input id={id} type="search" className="input" value={filtro.busca} onChange={(e) => alterar({ busca: e.target.value })} placeholder="Título, pessoa, palavra-chave ou resumo" /></label>
      <div className="space-y-1 text-sm"><label htmlFor={id + '-colecao'}>{adicionais.length ? 'Origem ou coleção dos trabalhos' : 'Coleção dos trabalhos'}</label><Select id={id + '-colecao'} valor={filtro.colecao} onChange={(v) => alterar({ colecao: v })} opcoes={[{ valor: '', rotulo: adicionais.length ? 'Tudo: repositório da UFSC e CAPES' : 'Todas as coleções deste conjunto' }, ...(adicionais.length ? [{ valor: SO_REPOSITORIO, rotulo: 'Só o repositório da UFSC' }, { valor: SO_ADICIONAIS, rotulo: 'Só a produção adicional (CAPES)' }] : []), ...(filtro.colecao && filtro.colecao !== SO_REPOSITORIO && filtro.colecao !== SO_ADICIONAIS && !nomes.includes(filtro.colecao) ? [{ valor: filtro.colecao, rotulo: `${filtro.colecao} (fora deste conjunto)` }] : []), ...nomes.filter(Boolean).map((n) => ({ valor: n, rotulo: n }))]} /></div>
    </div>
    <div className="flex flex-wrap items-center gap-3"><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={filtro.comResumo} onChange={(e) => alterar({ comResumo: e.target.checked })} /> Somente com resumo</label><button type="button" className="btn" onClick={() => alterar({ busca: '', colecao: '', comResumo: false })}><FilterX size={14} className="shrink-0" aria-hidden /> Limpar filtros dos trabalhos</button></div>
    </div>
    <p className="text-xs text-slate-400" role="status">{result.length} de {docs.length + adicionais.length} {adicionais.length ? `trabalhos (${docs.length} do repositório da UFSC e ${adicionais.length} ${adicionais.length === 1 ? 'adicional' : 'adicionais'} da CAPES)` : 'registros'} · anos mais recentes primeiro; sem ano ao final. Os filtros desta lista não alteram os cálculos.</p>
    {!result.length ? <p className="rounded-lg border border-eco-border p-4 text-sm">Nenhum trabalho neste filtro. Limpe os filtros para voltar ao conjunto disponível.</p> : <ol key={paginaAtual} data-sentido={sentido ?? undefined} className="eco-pagina grid scroll-mt-4 gap-3 md:grid-cols-2 lg:grid-cols-3" start={paginaAtual * 6 + 1}>{result.slice(paginaAtual * 6, paginaAtual * 6 + 6).map((d, i) => <li key={paginaAtual * 6 + i} style={{ '--i': i } as CSSProperties} className={`card flex h-full flex-col gap-2${'cartao' in d ? ' border-dashed border-eco-accent/50' : ''}`}>
      {'cartao' in d ? d.cartao : <><button type="button" className="line-clamp-3 min-h-11 text-left text-sm font-semibold leading-snug text-eco-accent underline-offset-4 hover:underline" onClick={() => abrir(d)}>{d.titulo || 'Trabalho sem título'}</button>
      <p className="text-[11px] leading-relaxed text-slate-300">{d.ano ?? 'Ano não informado'} · {d.nivel_academico || 'Tipo não informado'} · {d.programa_origem || 'Origem não informada'}</p>
      <p className="line-clamp-2 text-xs text-slate-300">{d.autores.join('; ') || 'Autoria não informada'}</p>
      {mostrarResumo && <TextoDoAcervo texto={d.resumo} className="line-clamp-4 text-xs leading-relaxed text-slate-400" vazio="Resumo não disponível no recorte local." />}
      {/* Rótulos curtos e largura repartida: por extenso, os três botões empilhavam no cartão. */}
      <div className="mt-auto flex flex-wrap gap-2 pt-1"><button type="button" className="btn flex-1 px-2.5" onClick={() => abrir(d)} aria-label={`Ler resumo e detalhes: ${d.titulo}`} title="Ler resumo e detalhes"><span className="whitespace-nowrap">Detalhes</span></button><FonteTrabalho doc={d} compacto /></div></>}
    </li>)}</ol>}
    {result.length > 6 && <nav className="flex items-center justify-center gap-3" aria-label={`Páginas de ${titulo}`}>
      {/* Só setas, numa linha: com o texto, os dois botões e a contagem empilhavam no celular. */}
      <button className="btn h-11 w-11 px-0" type="button" disabled={paginaAtual === 0} onClick={() => irPara(paginaAtual - 1)} aria-label="Trabalhos anteriores" title="Trabalhos anteriores"><ChevronLeft size={18} aria-hidden /></button>
      <span className="text-sm tabular-nums">Página {paginaAtual + 1} de {Math.ceil(result.length / 6)}</span>
      <button className="btn h-11 w-11 px-0" type="button" disabled={(paginaAtual + 1) * 6 >= result.length} onClick={() => irPara(paginaAtual + 1)} aria-label="Próximos trabalhos" title="Próximos trabalhos"><ChevronRight size={18} aria-hidden /></button>
    </nav>}
  </section>;
}
