import { Calculator, Cpu, Dog, FileText, MapPin, ScanSearch, Send, Sparkles, Tags, TriangleAlert, Waypoints, type LucideIcon } from 'lucide-react';
import { Janela, TituloSecao } from './Janela';

/** Onde há IA: [ícone, recurso, onde aparece, o que o modelo faz, qual modelo e com que chave]. */
const USOS: [icone: LucideIcon, recurso: string, onde: string, oQue: string, modelo: string][] = [
  [Dog, 'UFSCão, o consultor', 'Conversar, na tela inicial, e o botão UFSCão no canto inferior direito da análise.',
    'Escreve a resposta em texto a partir de trechos do acervo já selecionados pelo índice ou pelo aplicativo, citando a obra de cada afirmação.',
    'O modelo do provedor que você configurar (OpenAI, Anthropic, Google, DeepSeek e outros), com a sua chave de API. Sem chave, as 10 primeiras perguntas usam a cortesia do Sabemos (DeepSeek, chave do projeto).'],
  [ScanSearch, 'Busca por significado', 'Nas respostas do UFSCão sobre o acervo inteiro.',
    'Transforma a pergunta num vetor numérico para achar trabalhos de sentido parecido, mesmo sem as mesmas palavras. O modelo não escreve nada.',
    'Google Gemini (embedding), chave do projeto. Os vetores dos trabalhos foram calculados uma vez, na montagem do índice.'],
  [FileText, 'Síntese da Ficha Técnica', 'Dashboard › Fontes, cobertura e comparação › Vínculos CAPES e síntese por IA.',
    'Redige uma leitura epistemológica do perfil do programa a partir de uma amostra dos títulos e resumos do recorte.',
    'DeepSeek, pelo servidor do Sabemos. Só roda quando você pede.'],
  [Waypoints, 'Extração ontológica', 'Análise Avançada › Propagação de termos e ontologia.',
    'Lê o título e o resumo de cada trabalho do recorte e aponta teorias, métodos e ferramentas citados, com o trecho que sustenta cada um.',
    'DeepSeek, pelo servidor do Sabemos. Só roda quando você pede.'],
  [Tags, 'Nomes dos macrotemas', 'Em toda parte onde aparece “macrotema”.',
    'Os grupos de temas são formados por um método matemático (NMF) sobre as palavras-chave; a IA só dá nome a cada grupo, uma vez, quando a base é preparada.',
    'Google Gemini, na preparação da base, fora do seu navegador.'],
];

/**
 * Aviso de uso de IA no rodapé da apresentação.
 *
 * O "Sobre" conta como o Sabemos funciona; esta janela responde só à pergunta
 * "onde entra IA aqui?", recurso por recurso, para quem quer saber antes de usar.
 */
export function AvisoIA({ className }: { className?: string }) {
  return (
    <Janela titulo="Como o Sabemos usa inteligência artificial" descricao="Onde entra IA, o que ela faz em cada lugar e o que nunca passa por ela." larga
      trigger={<button type="button" className={className}><Sparkles size={13} className="shrink-0" aria-hidden /> O Sabemos usa inteligência artificial · saiba onde e como</button>}>
      <div className="space-y-6">
        <section className="space-y-3">
          <TituloSecao icone={Sparkles}>Onde há IA</TituloSecao>
          <ul className="grid gap-3 md:grid-cols-2">{USOS.map(([Icone, recurso, onde, oQue, modelo]) => (
            <li key={recurso} className="card space-y-2">
              <h4 className="flex items-center gap-2 font-semibold text-slate-100"><Icone size={16} className="shrink-0 text-eco-accent" aria-hidden />{recurso}</h4>
              <p className="flex gap-1.5 text-xs text-slate-400"><MapPin size={12} className="mt-0.5 shrink-0" aria-hidden /><span>{onde}</span></p>
              <p className="text-sm leading-relaxed text-slate-300">{oQue}</p>
              <p className="flex gap-1.5 text-sm leading-relaxed text-slate-300"><Cpu size={14} className="mt-1 shrink-0 text-slate-400" aria-hidden /><span><strong className="text-slate-200">Modelo:</strong> {modelo}</span></p>
            </li>
          ))}</ul>
        </section>
        <section className="space-y-3 border-t border-eco-border pt-5">
          <TituloSecao icone={Calculator}>Onde não há IA</TituloSecao>
          <p className="text-sm leading-relaxed text-slate-300">
            Os dados vêm do Repositório Institucional da UFSC, sem nada gerado por IA. Contagens, séries por ano, rankings, métricas de rede, prospecção e especialização são calculados no seu navegador, sobre o recorte que você escolheu. A busca da tela inicial e o Motor de Busca comparam texto, sem modelo de linguagem. Nenhum número da tela é estimativa de IA.
          </p>
        </section>
        <section className="space-y-3 border-t border-eco-border pt-5">
          <TituloSecao icone={Send}>O que sai do seu navegador</TituloSecao>
          <p className="text-sm leading-relaxed text-slate-300">
            Com chave própria, a pergunta e os trechos do acervo usados como contexto vão direto do seu navegador ao provedor escolhido; a chave fica só no seu navegador e não passa pelos servidores do Sabemos. Na cortesia, na síntese, na extração e na busca por significado, o pedido passa pelo servidor do Sabemos até o provedor indicado acima. Cada provedor trata os dados segundo a própria política.
          </p>
          <p className="text-sm leading-relaxed text-slate-300">
            O Sabemos também conta, em somas por dia, quantas telas são abertas, quantas perguntas são feitas, quantas falham e quantos arquivos são exportados. A contagem não guarda o texto das perguntas, os termos buscados, o endereço IP nem nada que identifique você.
          </p>
        </section>
        <section className="space-y-3 border-t border-eco-border pt-5">
          <TituloSecao icone={TriangleAlert}>Limites</TituloSecao>
          <p className="text-sm leading-relaxed text-slate-300">
            Texto gerado por IA pode errar, inclusive inventar trabalhos, nomes e relações. Trate-o como ponto de partida: abra as citações e confira na fonte original antes de usar.
          </p>
        </section>
      </div>
    </Janela>
  );
}
