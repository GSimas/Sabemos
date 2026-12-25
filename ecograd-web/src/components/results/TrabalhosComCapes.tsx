import { useMemo } from 'react';
import { AlertTriangle, Library } from 'lucide-react';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import { useProducaoDoOrientador } from '@/hooks/useProducaoDoOrientador';
import { openAlexDaObra } from '@/lib/obra-openalex';
import { obrasAdicionais, type ObraAdicional } from '@/lib/producao-orientador';
import { procedencia, ROTULO_TIPO } from '@/lib/producao-tese';
import type { Documento } from '@/types';
import { LinkExterno, TentarNovamente } from './ProducaoDaTese';
import { Trabalhos, type CartaoAdicional } from './Trabalhos';

/**
 * Os trabalhos do repositório e, na mesma lista, a produção declarada à CAPES da pessoa que os orientou, cada
 * obra com o selo "Adicional · CAPES". A ligação é a da janela "Produção declarada à CAPES" (ADR 007, decisão 6).
 */
export function TrabalhosComCapes({ docs, sessionKey, titulo, config, urls }: { docs: readonly Documento[]; sessionKey: string; titulo: string; config: ConfigIndice; urls: readonly string[] }) {
  const { consulta } = useProducaoDoOrientador(config, urls);
  const pessoas = consulta.data;
  const varias = (pessoas?.length ?? 0) > 1;
  const adicionais = useMemo(() => pessoas && obrasAdicionais(pessoas).map((o): CartaoAdicional => ({
    ano: o.ano, titulo: o.titulo,
    texto: [o.titulo, o.veiculo ?? '', ...o.autores.map((a) => a.nome)].join(' '),
    cartao: <CartaoCapes obra={o} varias={varias} />,
  })), [pessoas, varias]);
  const aviso = consulta.isError
    ? <>Não foi possível consultar a produção declarada à CAPES agora ({consulta.error.message}); a lista mostra só o repositório da UFSC.<TentarNovamente consulta={consulta} /></>
    : !adicionais ? 'Consultando a produção declarada à CAPES…'
      : !adicionais.length ? 'Nenhuma produção declarada à CAPES foi ligada a este nome; a lista mostra só o repositório da UFSC.'
        : <><SeloCapes /> marca {adicionais.length === 1 ? 'a obra declarada' : `as ${adicionais.length.toLocaleString('pt-BR')} obras declaradas`} à CAPES de 2017 a 2024 com esta pessoa na autoria: é produção além do que há no repositório da UFSC. Os indicadores e as outras abas consideram só o repositório.
          {varias && ` Este nome corresponde a ${pessoas!.length} pessoas no cadastro da CAPES, talvez homônimas; cada obra diz de quem é.`}</>;
  return <div className="space-y-4">
    <div aria-live="polite" className="text-xs leading-6 text-slate-300">{aviso}</div>
    <Trabalhos docs={docs} sessionKey={sessionKey} titulo={titulo} mostrarResumo={false} semCabecalho adicionais={adicionais} />
  </div>;
}

function SeloCapes() {
  return <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-eco-accent/50 bg-eco-accent/10 px-2 py-0.5 text-[11px] font-semibold leading-4 text-eco-accent" title="Produção declarada à CAPES, além do repositório da UFSC">
    <Library size={12} aria-hidden="true" />Adicional · CAPES
  </span>;
}

function CartaoCapes({ obra, varias }: { obra: ObraAdicional; varias: boolean }) {
  const openalex = openAlexDaObra(obra);
  const doi = obra.doi ?? openalex?.doi;
  return <>
    <p><SeloCapes /></p>
    <p className="line-clamp-3 break-words text-sm font-semibold leading-snug text-slate-100" title={obra.titulo}>{obra.titulo}</p>
    <p className="break-words text-[11px] leading-relaxed text-slate-300">{obra.ano} · {ROTULO_TIPO[obra.tipo][0]}{obra.veiculo && ` · ${obra.veiculo}`}</p>
    <p className="line-clamp-2 text-xs text-slate-300">{obra.autores.map((a) => a.nome).join('; ') || 'Autoria não informada'}</p>
    <p className="text-[11px] leading-relaxed text-slate-400">Declarado por {obra.declarada_por.map(procedencia).join('; ')}.
      {varias && ` Na CAPES, de ${obra.pessoas.join(' e ')}.`}
      {obra.glosada && ' A CAPES desconsiderou esta declaração na avaliação (glosa).'}</p>
    {openalex?.retratado && <p className="flex items-start gap-1.5 text-xs text-amber-200"><AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />O OpenAlex marca esta obra como retratada.</p>}
    <div className="mt-auto flex flex-wrap items-center gap-x-4">
      {doi && <LinkExterno href={`https://doi.org/${doi}`}>DOI<span className="sr-only"> de {obra.titulo}</span></LinkExterno>}
      {openalex?.url && <LinkExterno href={openalex.url}>Acesso aberto<span className="sr-only">: {obra.titulo}</span></LinkExterno>}
      {openalex && <LinkExterno href={`https://openalex.org/${openalex.id}`}>OpenAlex<span className="sr-only">: {obra.titulo}</span></LinkExterno>}
      {!doi && !openalex && <p className="text-xs text-slate-400">Sem link na declaração.</p>}
    </div>
  </>;
}
