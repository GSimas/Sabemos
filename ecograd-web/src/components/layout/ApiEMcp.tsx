import { useEffect, useState } from 'react';
import { Check, Copy, Plug } from 'lucide-react';
import { CHAVE_INDICE, URL_INDICE, indiceConfigurado } from '@/lib/config-indice';
import { TituloSecao } from './Janela';

const URL_MCP = 'https://sabemos.gustavosimas.com/mcp';
const COMANDO_CLAUDE = `claude mcp add --transport http sabemos ${URL_MCP}`;
const COMANDO_LOCAL = 'claude mcp add sabemos -- npx -y sabemos-mcp';
const CONFIG_MCP = `{
  "mcpServers": {
    "sabemos": { "url": "${URL_MCP}" }
  }
}`;
/** A chave é a publicável (`anon`), a mesma que já vai no JavaScript do site: pode aparecer na tela. */
const EXEMPLO_API = `CHAVE='${CHAVE_INDICE}'
curl -s -X POST '${URL_INDICE}/rest/v1/rpc/panorama_tematico' \\
  -H "apikey: $CHAVE" \\
  -H "authorization: Bearer $CHAVE" \\
  -H 'content-type: application/json' \\
  -d '{"grupos":[["gestão do conhecimento"]],"amostra":5}'`;

const LINK = 'text-eco-accent underline';

/** Trecho para copiar e colar. Quebra linha em vez de rolar de lado, para caber no celular. */
function Trecho({ rotulo, children }: { rotulo: string; children: string }) {
  const [aviso, setAviso] = useState('');
  const copiado = aviso === 'Copiado';
  useEffect(() => {
    if (!copiado) return;
    const t = window.setTimeout(() => setAviso(''), 2000);
    return () => window.clearTimeout(t);
  }, [copiado]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(children);
      setAviso('Copiado');
    } catch { setAviso('O navegador não deixou copiar. Selecione o texto e copie.'); }
  };
  return <div className="rounded-lg border border-eco-border bg-eco-bg/45 p-3">
    <div className="flex items-center justify-between gap-3">
      <p className="text-xs font-semibold text-slate-300">{rotulo}</p>
      <button type="button" className="btn min-h-10 shrink-0 text-xs" aria-label={`Copiar: ${rotulo}`} onClick={() => void copiar()}>
        {copiado ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}{copiado ? 'Copiado' : 'Copiar'}
      </button>
    </div>
    <pre className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-200 [overflow-wrap:anywhere]"><code>{children}</code></pre>
    <p role="status" className={copiado || !aviso ? 'sr-only' : 'mt-2 text-xs text-slate-300'}>{aviso}</p>
  </div>;
}

/** Como usar o acervo fora do site: num assistente de IA (MCP) ou num programa (API). */
export function ApiEMcp() {
  return <section className="space-y-3 border-t border-eco-border pt-5">
    <TituloSecao icone={Plug}>Use o acervo em outros lugares: MCP e API</TituloSecao>
    <p className="text-sm leading-relaxed text-slate-300">
      O acervo indexado também pode ser consultado fora do site, sem conta e sem custo. Os dois caminhos são somente leitura, e cada trabalho vem com o link para o Repositório Institucional.
    </p>

    <h4 className="pt-1 text-sm font-semibold text-slate-100">No seu assistente de IA, pelo MCP</h4>
    <p className="text-sm leading-relaxed text-slate-300">
      O MCP é o padrão que liga assistentes de IA a fontes externas. Com ele, o Claude, o Cursor e outros programas compatíveis buscam temas, pessoas, resumos e séries por ano direto no acervo. Basta o endereço abaixo: não há nada para instalar.
    </p>
    <Trecho rotulo="No Claude, em Configurações → Conectores, adicione um conector personalizado com este endereço">{URL_MCP}</Trecho>
    <Trecho rotulo="No Claude Code, rode no terminal">{COMANDO_CLAUDE}</Trecho>
    <Trecho rotulo="No Cursor e em outros, cole no arquivo de configuração de MCP">{CONFIG_MCP}</Trecho>
    <p className="text-sm leading-relaxed text-slate-300">
      Se o arquivo já tiver outros servidores, acrescente só o item <code>sabemos</code> dentro de <code>mcpServers</code>. Depois, reinicie o programa e peça, por exemplo: “Use o Sabemos e mostre o que a UFSC já pesquisou sobre gestão do conhecimento”.
    </p>
    <p className="text-sm leading-relaxed text-slate-300">
      Se o seu programa só aceita servidor local, use o pacote do npm. É preciso ter o <a href="https://nodejs.org/" target="_blank" rel="noopener noreferrer" className={LINK}>Node.js</a> 18 ou mais novo no computador.
    </p>
    <Trecho rotulo="Alternativa local, no terminal">{COMANDO_LOCAL}</Trecho>

    <h4 className="pt-1 text-sm font-semibold text-slate-100">No seu programa, pela API</h4>
    <p className="text-sm leading-relaxed text-slate-300">
      A API responde em JSON, por HTTP, e a chave é pública, igual para todos. O acervo muda uma vez por semana: guarde as respostas em vez de repetir a mesma consulta.
    </p>
    {indiceConfigurado() && <Trecho rotulo="Panorama de um tema, com total, anos, coleções e orientadores">{EXEMPLO_API}</Trecho>}
    <p className="text-sm leading-relaxed text-slate-300">
      Todas as consultas, os parâmetros e os limites estão na <a href="https://github.com/GSimas/Sabemos/blob/main/docs/API.md" target="_blank" rel="noopener noreferrer" className={LINK}>documentação da API</a>. As ferramentas do MCP estão na <a href="https://www.npmjs.com/package/sabemos-mcp" target="_blank" rel="noopener noreferrer" className={LINK}>página do pacote sabemos-mcp</a>.
    </p>
  </section>;
}
