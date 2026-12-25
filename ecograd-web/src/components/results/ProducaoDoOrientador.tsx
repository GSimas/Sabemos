import { useState } from 'react';
import { Info } from 'lucide-react';
import { CabecalhoBloco } from '@/components/ui/BlocoEmJanela';
import type { ConfigIndice } from '@/lib/recorte-remoto';
import { useProducaoDoOrientador } from '@/hooks/useProducaoDoOrientador';
import { contarPorTipo, filtrarPorTipo, NOTA_AUTORES_NO_SABEMOS, resumoPorTipo, rotuloMostrarMais, type TipoObra } from '@/lib/producao-tese';
import type { PessoaCapes } from '@/lib/producao-orientador';
import { FiltroTipo, Obra, TentarNovamente } from './ProducaoDaTese';

/** Obras por vez: um orientador chega a 377 declaradas. */
const POR_VEZ = 10;

/**
 * Produção declarada à CAPES na página do orientador (ADR 007, etapa 4). Só chega
 * pela cadeia da decisão 6 (tese do RI → ponte com o mesmo orientador → pessoa da
 * CAPES → autoria). Sem ranking; falha de consulta nunca aparece como "sem produção".
 */
export function ProducaoDoOrientador({ config, urls }: { config: ConfigIndice; urls: readonly string[] }) {
  const { consulta, enviadas } = useProducaoDoOrientador(config, urls);
  const pessoas = consulta.data;
  return <div className="space-y-4">
    <CabecalhoBloco titulo="Produção declarada à CAPES"><p>Artigos, trabalhos em anais, livros e capítulos de 2017 a 2024 em que a pessoa aparece como autora, como os programas de pós-graduação os declararam à CAPES. A pessoa é achada pelas teses: só entram as teses deste nome em que a CAPES registra um orientador com o mesmo nome. A lista não é toda a produção da pessoa, não é um ranking, e títulos e nomes reproduzem a declaração.</p><p>{NOTA_AUTORES_NO_SABEMOS}</p></CabecalhoBloco>
    <div aria-live="polite">
      {consulta.isError ? <p className="text-sm text-slate-300">Não foi possível consultar a produção declarada à CAPES agora ({consulta.error.message}). Isso não quer dizer que não haja produção.<TentarNovamente consulta={consulta} /></p>
        : !pessoas ? <p className="text-sm text-slate-300">Consultando a produção declarada à CAPES…</p>
        : !pessoas.length ? <p className="text-sm text-slate-300">Nenhuma das {enviadas.length.toLocaleString('pt-BR')} teses deste nome no recorte foi ligada, no catálogo da CAPES de 2017 a 2024, a um orientador com o mesmo nome. Sem essa ligação, a produção declarada não é atribuída a este nome.</p>
        : <div className="space-y-5">
          {pessoas.length > 1 && <p className="info flex items-start gap-2 text-sm">
            <Info size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>Pelas teses, este nome corresponde a {pessoas.length} pessoas no cadastro da CAPES. Podem ser homônimos ou a mesma pessoa com mais de um cadastro: a produção de cada uma aparece separada e não é somada.</span>
          </p>}
          {pessoas.map((p, i) => <Pessoa key={`${p.nome}:${i}`} pessoa={p} teses={enviadas.length} varias={pessoas.length > 1} />)}
        </div>}
    </div>
  </div>;
}

function Pessoa({ pessoa, teses, varias }: { pessoa: PessoaCapes; teses: number; varias: boolean }) {
  const [quantas, setQuantas] = useState(POR_VEZ);
  const [tipo, setTipo] = useState<TipoObra | null>(null);
  const { obras } = pessoa;
  const contagem = contarPorTipo(obras);
  const filtradas = filtrarPorTipo(obras, tipo);
  const anos = obras.map((o) => o.ano);
  const restantes = filtradas.length - quantas;
  return <section className="space-y-3" aria-label={`Produção declarada de ${pessoa.nome}`}>
    {varias && <h4 className="text-base font-semibold text-slate-100">{pessoa.nome}, na CAPES</h4>}
    <p className="text-sm text-slate-300">
      {varias ? '' : <>Na CAPES: {pessoa.nome}. </>}
      Ligada por {pessoa.teses.toLocaleString('pt-BR')} de {teses.toLocaleString('pt-BR')} {teses === 1 ? 'tese' : 'teses'} deste nome no recorte.
    </p>
    {!obras.length ? <p className="text-sm text-slate-300">Nenhuma produção declarada à CAPES tem esta pessoa como autora.</p> : <>
      <p className="text-sm text-slate-200">{obras.length.toLocaleString('pt-BR')} {obras.length === 1 ? 'obra declarada' : 'obras declaradas'}
        {anos.length > 1 && Math.min(...anos) !== Math.max(...anos) ? ` de ${Math.min(...anos)} a ${Math.max(...anos)}` : ` em ${anos[0]}`}: {resumoPorTipo(contagem)}.</p>
      <FiltroTipo contagem={contagem} total={obras.length} tipo={tipo} onTipo={(t) => { setTipo(t); setQuantas(POR_VEZ); }} />
      <ul key={tipo} className="eco-step-content space-y-3" aria-live="off">{filtradas.slice(0, quantas).map((o) => <Obra key={o.id} obra={o} alvo="esta pessoa" />)}</ul>
      {restantes > 0 && <button type="button" className="btn min-h-11" onClick={() => setQuantas((n) => n + POR_VEZ * 2)}>
        {rotuloMostrarMais(restantes, POR_VEZ * 2)}
      </button>}
    </>}
  </section>;
}
