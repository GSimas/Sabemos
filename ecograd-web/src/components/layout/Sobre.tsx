import type { ReactNode } from 'react';
import { BadgeCheck, Cog, Database, DatabaseZap, Dog, Download, Github, GraduationCap, HandHeart, ListFilter, Microscope, Network, Route, Scale, Telescope, type LucideIcon } from 'lucide-react';
import { ApiEMcp } from './ApiEMcp';
import { TituloSecao } from './Janela';

/** Os três passos do fluxo, mostrados no "Sobre". */
const PASSOS: [icone: LucideIcon, titulo: string, texto: string][] = [
  [ListFilter, '1. Defina o recorte', 'Busque documentos, pessoas, temas ou coleções inteiras na apresentação. Compare nomes completos, identificadores, períodos e tipos antes de carregar.'],
  [Network, '2. Explore as relações', 'Use o Motor de Busca, o Dashboard e as abas da Análise Avançada conforme seu objetivo. A barra inferior leva a cada tela; Panorama UFSC completo, Sobre, ajuda, configurações e exportações ficam no topo delas.'],
  [BadgeCheck, '3. Confira a evidência', 'Abra as fontes originais. Indicadores descrevem o recorte escolhido; sugestões por IA precisam de revisão.'],
];

/** Uma camada do "Como funciona": o ícone marca o assunto do parágrafo. */
function Camada({ icone: Icone, children }: { icone: LucideIcon; children: ReactNode }) {
  return <div className="flex gap-3">
    <Icone size={16} className="mt-0.5 shrink-0 text-eco-accent" aria-hidden />
    <p className="text-sm leading-relaxed text-slate-300">{children}</p>
  </div>;
}

/** O que é o Sabemos, de onde vem o acervo, como funciona e os limites do que os dados mostram. */
export function ConteudoSobre() {
  return (
    <div className="space-y-6">
      {/* Primeiro o quê, depois o de onde e o como (2026-12-17). */}
      <section className="space-y-3">
        <TituloSecao icone={Telescope}>O que é o Sabemos</TituloSecao>
        <p className="text-sm leading-relaxed text-slate-300">
          O Sabemos é uma plataforma para explorar a produção acadêmica da UFSC — teses, dissertações e trabalhos de conclusão de curso — como um ecossistema de conhecimento. Em vez de uma lista de documentos, ele mostra as relações entre eles: quem orientou quem, que temas aparecem juntos, como um assunto cresce ao longo dos anos e em que programas e cursos ele circula.
        </p>
        <p className="text-sm leading-relaxed text-slate-300">
          Você escolhe um recorte — um tema, uma pessoa, um trabalho ou coleções inteiras — e o Sabemos monta o dossiê, os gráficos e as redes desse recorte, sempre com o caminho de volta ao trabalho original. O UFSCão, consultor de IA, ajuda a perguntar ao acervo em linguagem natural.
        </p>
      </section>
      <section className="space-y-3 border-t border-eco-border pt-5">
        <TituloSecao icone={Database}>De onde vêm os dados</TituloSecao>
        <p className="text-sm leading-relaxed text-slate-300">
          Tudo o que o Sabemos mostra vem do <a href="http://repositorio.ufsc.br/" target="_blank" rel="noopener noreferrer" className="text-eco-accent underline">Repositório Institucional da UFSC</a>, o acervo público onde teses, dissertações e TCCs da universidade são depositados. A iniciação científica e os trabalhos de evento também estão aqui, em coleções próprias que não entram nos números do acervo. O Sabemos não produz dado novo: ele reorganiza o que já está lá, e cada trabalho mantém o link para a página original, que é sempre a fonte a conferir.
        </p>
      </section>
      <section className="space-y-3 border-t border-eco-border pt-5">
        <TituloSecao icone={Cog}>Como funciona, por baixo</TituloSecao>
        <Camada icone={Download}>
          <strong className="text-slate-200">Coleta.</strong> O repositório roda <strong>DSpace</strong>, que expõe os metadados de cada depósito por uma interface de coleta padronizada. Uma rotina semanal percorre as coleções, traz os registros novos e normaliza o que chega — nomes grafados de formas diferentes, anos, níveis e palavras-chave.
        </Camada>
        <Camada icone={DatabaseZap}>
          <strong className="text-slate-200">Dados.</strong> O acervo consolidado é publicado como arquivos compactados que o seu navegador baixa só quando você escolhe uma coleção — nada é carregado antes de você confirmar. Em paralelo, um índice <strong>Postgres</strong> guarda o acervo inteiro com o texto dos resumos indexado, o que permite responder panorama de um tema sem baixar coleção nenhuma. Esse índice é derivado e reconstruível: os arquivos publicados continuam sendo a fonte.
        </Camada>
        <Camada icone={Microscope}>
          <strong className="text-slate-200">Análise.</strong> Contagens, séries por ano e métricas de rede entre pessoas e temas são calculadas no seu navegador, sobre o recorte que você escolheu. Nenhum número da tela vem de estimativa de IA.
        </Camada>
        <Camada icone={Dog}>
          <strong className="text-slate-200">UFSCão.</strong> O consultor usa um <strong>modelo de linguagem (LLM)</strong> do provedor que você configurar, com a sua chave de API — ela fica apenas no seu navegador e vai direto ao provedor, sem passar pelos servidores do Sabemos. O modelo só escreve o texto: o recorte e os números são apurados antes, pelo índice ou pelo aplicativo, e toda afirmação sobre um trabalho leva a citação da obra que a sustenta.
        </Camada>
      </section>
      <section className="space-y-3 border-t border-eco-border pt-5">
        <TituloSecao icone={Route}>Da pergunta à fonte</TituloSecao>
        <ol className="grid gap-4 md:grid-cols-3">{PASSOS.map(([Icone, titulo, texto]) => <li key={titulo} className="card"><h3 className="flex items-center gap-2 font-semibold"><Icone size={16} className="shrink-0 text-eco-accent" aria-hidden />{titulo}</h3><p className="mt-2 text-sm leading-relaxed text-slate-300">{texto}</p></li>)}</ol>
      </section>
      <section className="space-y-3 border-t border-eco-border pt-5">
        <TituloSecao icone={Scale}>O que os dados permitem saber</TituloSecao>
        <p className="text-sm leading-relaxed text-slate-300">O Sabemos analisa um recorte local do repositório, com lacunas de metadados e possíveis sobreposições. Ele não representa toda a produção atual da UFSC. O Panorama UFSC completo traz o acervo inteiro em números e uma consulta institucional independente à CAPES; dados de um programa só são atribuídos a uma coleção quando há vínculo documentado por código.</p>
        <p className="text-sm leading-relaxed text-slate-300">O UFSCão, consultor de IA, responde sobre o acervo inteiro em Conversar, na tela inicial, e sobre as coleções carregadas no botão do canto inferior direito. Nos dois casos usa a chave de API do provedor que você escolher. Ele é uma inteligência artificial generativa: recebe contexto limitado da análise e pode errar, inclusive inventando trabalhos e nomes. Explore as fontes para confirmar suas respostas. Textos e resultados permanecem na sessão, salva automaticamente neste navegador.</p>
      </section>
      <ApiEMcp />
      <section className="space-y-3 border-t border-eco-border pt-5">
        <TituloSecao icone={GraduationCap}>Pesquisa</TituloSecao>
        <p className="text-sm leading-relaxed text-slate-300">O Sabemos faz parte da tese de doutorado em andamento de Gustavo Simas da Silva.</p>
        <p className="text-sm leading-relaxed text-slate-300">A plataforma já foi apresentada na CIKI–ICKM–GFIC Triple Conference (2026, Santiago), quando ainda se chamava EcoGrad, o nome anterior do Sabemos. O artigo mantém o título com que foi publicado:</p>
        <p className="border-l-2 border-eco-accent pl-3 text-sm leading-relaxed text-slate-300">
          SILVA, Gustavo Simas da; ULBRICHT, Vânia Ribas. EcoGrad: an AI-augmented network framework for the mapping of academic knowledge ecosystems. In: CIKI–ICKM–GFIC TRIPLE CONFERENCE, 2026, Santiago. <strong className="text-slate-200">Proceedings [...]</strong>. Santiago: Universidad de Santiago de Chile, 2026. No prelo.
        </p>
      </section>
      <section className="space-y-2 border-t border-eco-border pt-5">
        <TituloSecao icone={HandHeart}>Créditos</TituloSecao>
        <p className="text-sm leading-relaxed text-slate-300">
          Desenvolvido por <a href="https://gustavosimas.com" target="_blank" rel="noopener noreferrer" className="text-eco-accent underline">Gustavo Simas</a>.
        </p>
        <a href="https://github.com/GSimas/Sabemos/tree/main" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-eco-accent underline">
          <Github size={14} className="shrink-0" aria-hidden /> github.com/GSimas/Sabemos
        </a>
      </section>
    </div>
  );
}
