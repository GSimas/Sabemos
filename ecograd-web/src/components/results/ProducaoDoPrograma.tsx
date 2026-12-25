import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Library, Users } from 'lucide-react';
import { Card, Dica } from '@/components/ui/primitives';
import { useSessionField } from '@/hooks/useSessionField';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import { hashesPublicados, NOTA_AUTORES_NO_SABEMOS, resumoPorTipo, type Consulta, type TipoObra } from '@/lib/producao-tese';
import {
  buscarPaginaDasPessoas, buscarPaginaDoPrograma, faixaDaPagina, paginasDe,
  type PaginaDasPessoas, type PaginaDoPrograma, type ProgramaDasColecoes,
} from '@/lib/producao-programa';
import type { PessoaDoRecorte } from '@/lib/recorte';
import { FiltroTipo, Obra, TentarNovamente } from './ProducaoDaTese';

const n = (x: number) => x.toLocaleString('pt-BR');

/** O elemento que rola em volta de `el`: o corpo da janela, ou a página fora dela. */
function roladorDe(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return document.scrollingElement as HTMLElement | null;
}

/** "Ana", "Ana e Bia", "Ana, Bia e Caio". */
const listaDeNomes = (nomes: readonly string[]) =>
  nomes.length < 2 ? nomes.join('') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;

/**
 * Produção declarada à CAPES por um programa, na página das coleções ligadas a ele pelas teses (ADR 007,
 * etapa 4; docs/VINCULOS-CAPES.md). Diz como a ligação foi feita e que ela não é vínculo documentado.
 */
export function ProducaoDoPrograma({ config, programa, recortada }: { config: ConfigIndice; programa: ProgramaDasColecoes; recortada: boolean }) {
  const queryClient = useQueryClient();
  const chave = ['producao-do-programa', programa.codigo] as const;
  const nome = programa.nomeCapes ?? queryClient.getQueriesData<PaginaDoPrograma>({ queryKey: chave })
    .map(([, d]) => d?.nome).find(Boolean) ?? 'programa';

  return <Card className="space-y-4">
    <header className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-eco-accent/15 text-eco-accent"><Library size={20} aria-hidden="true" /></span>
      <div className="min-w-0">
        <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">{nome} ({programa.codigo})</h3>
          <Dica rotulo={`Como ler: produção declarada à CAPES por ${nome}`}><p>Artigos, trabalhos em anais, livros e capítulos que o programa declarou à CAPES de 2017 a 2024, como foram declarados. A coleção chega ao programa pelas teses: as dela que estão no catálogo de teses da CAPES foram registradas sob este código. Essa ligação foi conferida, mas não é um vínculo documentado: não traz nota nem ficha do programa. Não é ranking, e a lista não é toda a produção das pessoas do programa.</p><p>{NOTA_AUTORES_NO_SABEMOS}</p></Dica>
        </div>
        <p className="text-sm text-slate-400">Produção declarada à CAPES pelo programa</p>
      </div>
    </header>
    <ul className="space-y-1 text-sm text-slate-300">{programa.colecoes.map((c) => <li key={c.colecao}>
      Ligada pelas teses: {n(c.tesesLigadas)} dos {n(c.registros)} registros de <span className="text-slate-200">{c.colecao}</span> são
      teses do catálogo da CAPES{c.anos ? ` (anos-base ${c.anos[0]} a ${c.anos[1]})` : ''} registradas sob este programa.
    </li>)}</ul>
    {recortada && <p className="text-sm text-slate-300">É a produção do programa inteiro, não só a do recorte da análise.</p>}
    <ProducaoPaginada chave={chave} buscar={async (tipo, pagina, signal) =>
      buscarPaginaDoPrograma(config, programa.codigo, tipo, pagina, await hashesPublicados(signal), signal)}
      vazio="Nenhuma produção declarada à CAPES por este programa de 2017 a 2024."
      falha="Isso não quer dizer que o programa não tenha produção." />
  </Card>;
}

/** As pessoas do recorte que a ponte não achou (nenhum dos nomes delas voltou em `achadas`): ditas, e não sumidas. */
export function SemLigacao({ pessoas, achadas }: { pessoas: readonly PessoaDoRecorte[]; achadas: readonly string[] }) {
  const chaves = new Set(achadas.map((a) => a.trim().toLowerCase()));
  const fora = pessoas.filter((p) => !p.nomes.some((x) => chaves.has(x.trim().toLowerCase()))).map((p) => p.nome);
  return fora.length > 0 && <p className="text-sm text-slate-300">
    Sem ligação com a CAPES: {listaDeNomes(fora)}. Nem as teses e dissertações do RI nem o nome completo ligam {fora.length === 1 ? 'esta pessoa' : 'estas pessoas'} a um código da CAPES, então a produção {fora.length === 1 ? 'dela' : 'delas'} não aparece aqui.
  </p>;
}

/**
 * Produção declarada à CAPES das pessoas escolhidas no recorte (pedido do dono, 17/12/2026): só as obras em que
 * alguma delas é autora, declaradas por qualquer programa. A pessoa chega ao código da CAPES pela ponte das pessoas,
 * pelo nome dela no RI; quem não está na ponte aparece dito, e não some calado.
 */
export function ProducaoDasPessoas({ config, pessoas }: { config: ConfigIndice; pessoas: readonly PessoaDoRecorte[] }) {
  const nomes = pessoas.flatMap((p) => p.nomes);
  const chave = ['producao-das-pessoas', nomes.join('\u0001')] as const;
  const quem = listaDeNomes(pessoas.map((p) => p.nome));

  return <Card className="space-y-4">
    <header className="flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-eco-accent/15 text-eco-accent"><Users size={20} aria-hidden="true" /></span>
      <div className="min-w-0">
        <div className="flex items-center gap-2"><h3 className="text-lg font-semibold">{quem}</h3>
          <Dica rotulo="Como ler: produção declarada à CAPES das pessoas do recorte"><p>Artigos, trabalhos em anais, livros e capítulos declarados à CAPES de 2017 a 2024 por qualquer programa, com {pessoas.length === 1 ? 'a pessoa escolhida' : 'alguma das pessoas escolhidas'} na autoria. A pessoa chega ao código dela na CAPES pelas teses e dissertações do RI ligadas a ela ou, sem tese ligada, pelo nome completo, se ele for igual e de uma pessoa só nos dois lados. Quem não se encaixa em nenhum dos dois casos fica sem produção aqui, mesmo que tenha declarado. Não é ranking, e a lista não é toda a produção da pessoa.</p><p>{NOTA_AUTORES_NO_SABEMOS}</p></Dica>
        </div>
        <p className="text-sm text-slate-400">Produção declarada à CAPES {pessoas.length === 1 ? 'da pessoa do recorte' : `das ${pessoas.length} pessoas do recorte`}</p>
      </div>
    </header>
    <ProducaoPaginada chave={chave} antes={(base: PaginaDasPessoas) => <SemLigacao pessoas={pessoas} achadas={base.pessoas} />} buscar={async (tipo, pagina, signal) =>
      buscarPaginaDasPessoas(config, nomes, tipo, pagina, await hashesPublicados(signal), signal)}
      vazio={`Nenhuma produção declarada à CAPES de 2017 a 2024 ligada a ${pessoas.length === 1 ? 'esta pessoa' : 'estas pessoas'}.`}
      falha={`Isso não quer dizer que ${pessoas.length === 1 ? 'a pessoa não tenha' : 'as pessoas não tenham'} produção.`} />
  </Card>;
}

/**
 * A lista paginada da produção: totais, filtro de tipo e uma página de 20 por vez, com setas de anterior e
 * próxima, e filtro de tipo no banco: a lista nunca passa de 20 obras na tela. Falha de consulta nunca aparece
 * como "sem produção".
 */
function ProducaoPaginada<P extends PaginaDoPrograma>({ chave, buscar, vazio, falha, antes }: {
  chave: readonly unknown[];
  /** O que vai acima dos totais quando a resposta chega (as pessoas sem ligação, por exemplo). */
  antes?: (base: P) => ReactNode;
  buscar: (tipo: TipoObra | null, pagina: number, signal: AbortSignal) => Promise<Consulta<P>>;
  vazio: string;
  falha: string;
}): ReactNode {
  // Na sessão, para ir à aba dos indicadores e voltar à mesma página da lista.
  const [tipo, setTipo] = useSessionField<TipoObra | null>(`${chave.join('.')}.tipo`, null);
  const [pagina, setPagina] = useSessionField(`${chave.join('.')}.pagina`, 0);
  // O que mudou por último: a página troca só com esmaecimento, sem rolar nem deslizar; o tipo, como antes.
  const [mudanca, setMudanca] = useState<'tipo' | 'pagina'>('tipo');
  // Na troca de página a rolagem fica presa ao fundo: guarda a distância até o fim do rolador no clique e a
  // devolve quando a página nova chega, para as setas não saírem do lugar com uma página mais longa ou curta.
  const setas = useRef<HTMLDivElement>(null);
  const ancora = useRef<{ rolador: HTMLElement; ateOFim: number } | null>(null);
  const queryClient = useQueryClient();
  const consulta = useQuery({
    queryKey: [...chave, tipo, pagina],
    queryFn: async ({ signal }) => {
      const r = await buscar(tipo, pagina, signal);
      if (!r.ok) throw new Error(r.motivo);
      return { ...r.valor, tipo, pagina };
    },
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: false,
  });
  const atual = consulta.data;
  useLayoutEffect(() => {
    if (!ancora.current || !atual || consulta.isPlaceholderData) return;
    const { rolador, ateOFim } = ancora.current;
    rolador.scrollTop = rolador.scrollHeight - ateOFim;
    ancora.current = null;
  }, [atual, consulta.isPlaceholderData]);
  // Totais e contagem por tipo não dependem do filtro nem da página: vindos de qualquer consulta já feita,
  // deixam o filtro na tela mesmo se a de um tipo falhar, e dá para voltar a "Todas".
  const base = atual ?? queryClient.getQueriesData<P>({ queryKey: chave }).map(([, d]) => d).find((p) => p !== undefined) ?? null;
  const tentar = <TentarNovamente consulta={consulta} />;

  // Quantas obras o filtro tem, mesmo se a página pedida falhou: com a falha, as setas ficam, e dá para voltar.
  const filtradas = atual?.filtradas ?? queryClient.getQueriesData<P>({ queryKey: [...chave, tipo] })
    .map(([, d]) => d?.filtradas).find((f) => f !== undefined);
  const total = filtradas === undefined ? 1 : paginasDe(filtradas);
  const irPara = (destino: number) => {
    if (destino < 0 || destino >= total || destino === pagina) return;
    const rolador = roladorDe(setas.current);
    ancora.current = rolador ? { rolador, ateOFim: rolador.scrollHeight - rolador.scrollTop } : null;
    setPagina(destino);
    setMudanca('pagina');
  };
  const mudarTipo = (t: TipoObra | null) => { ancora.current = null; setTipo(t); setPagina(0); setMudanca('tipo'); };
  const porPagina = mudanca === 'pagina';

  return <div aria-live="polite" aria-busy={consulta.isFetching}>
    {consulta.isError && !base ? <p className="text-sm text-slate-300">Não foi possível consultar a produção declarada à CAPES agora ({consulta.error.message}). {falha}{tentar}</p>
      : !base ? <p className="text-sm text-slate-300">Consultando a produção declarada à CAPES…</p>
      : !base.total ? <div className="space-y-4">{antes?.(base)}<p className="text-sm text-slate-300">{vazio}</p></div>
      : <div className="space-y-4">
        {antes?.(base)}
        <p className="text-sm text-slate-200">{n(base.total)} {base.total === 1 ? 'obra declarada' : 'obras declaradas'}
          {base.anos && base.anos[0] !== base.anos[1] ? ` de ${base.anos[0]} a ${base.anos[1]}` : base.anos ? ` em ${base.anos[0]}` : ''}: {resumoPorTipo(base.porTipo)}.</p>
        <FiltroTipo contagem={base.porTipo} total={base.total} tipo={tipo} onTipo={mudarTipo} />
        {/* A lista não fala; o filtro e a paginação anunciam o que ela mostra. Enquanto a nova chega, a antiga
            fica: esmaecida na troca de tipo, apagada na troca de página (fade out), e a nova entra por
            `eco-fade-in`, com a rolagem presa ao fundo (pedido do dono). A `key` é o tipo e a página das obras que
            chegaram, e não as dos botões, para a entrada animar a lista certa. */}
        <div>
          {atual ? <div className={`transition-opacity duration-200 ${consulta.isPlaceholderData ? (porPagina ? 'opacity-0' : 'opacity-50') : ''}`}>
            <ul key={`${atual.tipo}:${atual.pagina}`} className={`${porPagina ? 'animate-[eco-fade-in_var(--motion-base)_var(--ease-standard)_both]' : 'eco-step-content'} space-y-3`} aria-live="off">{atual.obras.map((o) => <Obra key={o.id} obra={o} alvo={null} />)}</ul>
          </div>
            : consulta.isError ? <p className="text-sm text-slate-300">Não foi possível trazer estas obras agora ({consulta.error.message}).{tentar}</p>
            : <p className="text-sm text-slate-300">Consultando…</p>}
        </div>
        {filtradas !== undefined && total > 1 && <div ref={setas}><Paginacao pagina={pagina} total={total} faixa={faixaDaPagina(pagina, filtradas)}
          carregando={consulta.isPlaceholderData} onIr={irPara} /></div>}
      </div>}
  </div>;
}

/**
 * Setas de página anterior e próxima, com a faixa no meio. Nas pontas a seta fica `aria-disabled`, e não
 * `disabled`: quem chegou à última página pelo teclado não perde o foco do botão.
 */
function Paginacao({ pagina, total, faixa, carregando, onIr }: {
  pagina: number; total: number; faixa: string; carregando: boolean; onIr: (destino: number) => void;
}) {
  const seta = 'btn min-h-11 min-w-11 shrink-0 gap-1 aria-disabled:cursor-not-allowed aria-disabled:opacity-40';
  const primeira = pagina === 0;
  const ultima = pagina >= total - 1;
  return <nav aria-label="Páginas da produção declarada" className="flex items-center gap-2">
    <button type="button" className={seta} aria-label="Página anterior" aria-disabled={primeira} onClick={() => onIr(pagina - 1)}>
      <ChevronLeft size={18} aria-hidden="true" /><span className="hidden sm:inline">Anterior</span>
    </button>
    <p className="min-w-0 flex-1 text-center text-sm text-slate-300">{carregando ? `Trazendo a página ${n(pagina + 1)}…` : faixa}</p>
    <button type="button" className={seta} aria-label="Próxima página" aria-disabled={ultima} onClick={() => onIr(pagina + 1)}>
      <span className="hidden sm:inline">Próxima</span><ChevronRight size={18} aria-hidden="true" />
    </button>
  </nav>;
}
