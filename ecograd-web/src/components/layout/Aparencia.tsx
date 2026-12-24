import { useId, useState } from 'react';
import { AArrowDown, AArrowUp, ALargeSmall, Contrast, Focus, Gem, Hand, Leaf, Monitor, Moon, MousePointer2, Pause, ScanText, Space, Sparkle, Sparkles, Sun, Type, Underline, Zap, type LucideIcon } from 'lucide-react';
import { ConfiguracaoIA } from '@/components/chat/ConfiguracaoIA';
import { Expander } from '@/components/ui/primitives';
import { cn } from '@/lib/utils';
import { lerConfigIA, provedorPorId, validarConfigIA } from '@/lib/provedores-ia';
import { useAparencia, type Efeitos, type Estilo, type Tamanho, type Tema } from '@/services/aparencia';

/** `nome`: nome acessível quando o rótulo curto não diz o que a opção faz. */
interface Opcao<T> { valor: T; rotulo: string; icone: LucideIcon; nome?: string }

const TEMAS: Opcao<Tema>[] = [
  { valor: 'escuro', rotulo: 'Escuro', icone: Moon },
  { valor: 'claro', rotulo: 'Claro', icone: Sun },
  { valor: 'sistema', rotulo: 'Sistema', icone: Monitor },
];
const TAMANHOS: Opcao<Tamanho>[] = [
  { valor: 'pequeno', rotulo: 'Pequena', icone: AArrowDown },
  { valor: 'medio', rotulo: 'Média', icone: ALargeSmall },
  { valor: 'grande', rotulo: 'Grande', icone: AArrowUp },
];
const ESTILOS: Opcao<Estilo>[] = [
  { valor: 'cristal', rotulo: 'Cristal', icone: Gem, nome: 'Cristal: moldura de vidro translúcido' },
  { valor: 'verde', rotulo: 'Verde Luminoso', icone: Leaf, nome: 'Verde Luminoso: painéis opacos sobre a malha' },
];
const EFEITOS: Opcao<Efeitos>[] = [
  { valor: 'minimo', rotulo: 'Mínimo', icone: Zap, nome: 'Mínimo: mais rápido e economiza bateria' },
  { valor: 'medio', rotulo: 'Médio', icone: Sparkle, nome: 'Médio: vidro e transições, fundo parado' },
  { valor: 'maximo', rotulo: 'Máximo', icone: Sparkles, nome: 'Máximo: todos os efeitos' },
];
const SOBRE_EFEITOS: Record<Efeitos, string> = {
  minimo: 'Sem desfoque, transparência nem animações, e o fundo parado: o mais rápido e o que menos gasta bateria.',
  medio: 'Vidro e transições, com o fundo parado e o vidro sem ondulação.',
  maximo: 'Tudo ligado: fundo em movimento e ondulação no vidro. É o que mais pesa.',
};

/** Grupo de botões exclusivos — o papel `radiogroup` mantém a semântica da escolha única. */
function Grupo<T extends string>({ titulo, opcoes, valor, onChange, descricao }: {
  titulo: string; opcoes: Opcao<T>[]; valor: T; onChange: (v: T) => void; descricao?: string;
}) {
  const id = useId();
  return <fieldset className="space-y-1.5">
    <legend id={id} className="text-xs font-medium uppercase tracking-wide text-slate-400">{titulo}</legend>
    <div role="radiogroup" aria-labelledby={id} aria-describedby={descricao ? `${id}d` : undefined} className="flex flex-wrap gap-1.5">
      {opcoes.map(({ valor: v, rotulo, icone: Icone, nome }) => {
        const ativo = v === valor;
        return <button
          key={v}
          type="button"
          role="radio"
          aria-checked={ativo}
          aria-label={nome}
          onClick={() => onChange(v)}
          className={cn('btn min-h-9 flex-1 basis-20 justify-center gap-1.5 px-2 py-1.5 text-xs', ativo && 'border-eco-accent bg-eco-accent/15 text-eco-accent')}
        >
          <Icone size={15} className="shrink-0" />
          <span className="leading-tight">{rotulo}</span>
        </button>;
      })}
    </div>
    {descricao && <p id={`${id}d`} className="text-[.7rem] leading-snug text-slate-400">{descricao}</p>}
  </fieldset>;
}

/**
 * Uma linha de acessibilidade: a linha inteira é o interruptor (`role="switch"`), com o
 * nome e a explicação ligados a ele; o trilho à direita só desenha o estado.
 */
function Interruptor({ icone: Icone, titulo, descricao, ativo, onChange }: {
  icone: LucideIcon; titulo: string; descricao: string; ativo: boolean; onChange: (v: boolean) => void;
}) {
  const id = useId();
  return <button type="button" role="switch" aria-checked={ativo} aria-labelledby={`${id}t`} aria-describedby={`${id}d`}
    onClick={() => onChange(!ativo)}
    className="flex min-h-11 w-full items-start gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/5">
    <Icone size={18} className={cn('mt-0.5 shrink-0', ativo ? 'text-eco-accent' : 'text-slate-400')} aria-hidden />
    <span className="min-w-0 flex-1">
      <span id={`${id}t`} className="block text-sm font-semibold text-slate-100">{titulo}</span>
      <span id={`${id}d`} className="block text-xs leading-snug text-slate-400">{descricao}</span>
    </span>
    <span aria-hidden className="eco-interruptor mt-0.5" />
  </button>;
}

/**
 * Acessibilidade: tudo liga e desliga com um toque. Alto contraste, fonte legível e
 * pausar animações são atalhos das mesmas preferências (contraste, fonte disléxica e
 * movimento reduzido); as outras moram em `ACESSOS` (services/aparencia).
 */
function Acessibilidade() {
  const a = useAparencia();
  const { definir } = a;
  return <fieldset className="space-y-1.5">
    <legend className="text-xs font-medium uppercase tracking-wide text-slate-400">Acessibilidade</legend>
    <div className="grid gap-x-4 sm:grid-cols-2">
      <Interruptor icone={Contrast} titulo="Alto contraste" descricao="Fundo preto, texto branco e destaques mais fortes."
        ativo={a.contraste === 'alto'} onChange={(v) => definir({ contraste: v ? 'alto' : 'padrao' })} />
      <Interruptor icone={Type} titulo="Fonte mais legível" descricao="Letras mais abertas, para baixa visão e dislexia."
        ativo={a.fonte === 'dislexica'} onChange={(v) => definir({ fonte: v ? 'dislexica' : 'sem-serifa' })} />
      <Interruptor icone={Space} titulo="Mais espaço no texto" descricao="Entre linhas, letras, palavras e parágrafos."
        ativo={a.espacoTexto} onChange={(v) => definir({ espacoTexto: v })} />
      <Interruptor icone={Underline} titulo="Sublinhar links" descricao="Links não dependem só da cor."
        ativo={a.sublinharLinks} onChange={(v) => definir({ sublinharLinks: v })} />
      <Interruptor icone={Focus} titulo="Foco reforçado" descricao="Moldura grossa no item com o foco do teclado."
        ativo={a.focoReforcado} onChange={(v) => definir({ focoReforcado: v })} />
      <Interruptor icone={MousePointer2} titulo="Cursor grande" descricao="Ponteiro do mouse maior."
        ativo={a.cursorGrande} onChange={(v) => definir({ cursorGrande: v })} />
      <Interruptor icone={ScanText} titulo="Guia de leitura" descricao="Faixa que acompanha o mouse na linha lida."
        ativo={a.guiaLeitura} onChange={(v) => definir({ guiaLeitura: v })} />
      <Interruptor icone={Pause} titulo="Pausar animações" descricao="Sem movimentos e transições."
        ativo={a.movimento === 'reduzido'} onChange={(v) => definir({ movimento: v ? 'reduzido' : 'sistema' })} />
      <Interruptor icone={Hand} titulo="VLibras" descricao="Tradutor de Libras do governo federal. Carrega o widget de vlibras.gov.br."
        ativo={a.vlibras} onChange={(v) => definir({ vlibras: v })} />
    </div>
  </fieldset>;
}

/**
 * Provedor de IA do UFSCão, aqui dentro das Configurações.
 *
 * É a mesma chave das duas superfícies — a conversa da tela inicial e o botão
 * flutuante leem `lerConfigIA()`, e não há duas configurações a manter. Quem
 * chegou por uma tela e quer trocar de modelo já está procurando em
 * Configurações; antes disso, o único caminho era abrir o chat.
 */
function ProvedorDeIA() {
  const [config, setConfig] = useState(lerConfigIA);
  const configurado = !!config && !validarConfigIA(config);
  const resumo = configurado && config
    ? `${provedorPorId(config.provedor).nome} · ${config.modelo}`
    : 'nenhum provedor configurado';
  return <fieldset className="space-y-1.5">
    <legend className="text-xs font-medium uppercase tracking-wide text-slate-400">UFSCão · provedor de IA</legend>
    <Expander titulo={configurado ? `Provedor: ${resumo}` : 'Configurar provedor e chave de API'} persistir={false}>
      <ConfiguracaoIA inicial={config} onSalvo={setConfig} onEsquecer={() => setConfig(lerConfigIA())} />
    </Expander>
    <p className="text-[.7rem] leading-snug text-slate-400">
      Vale para as duas conversas: a da tela inicial, sobre o acervo inteiro, e a do botão flutuante, sobre as coleções carregadas.
      A chave fica neste navegador e vai direto ao provedor; o Sabemos não a recebe.
    </p>
  </fieldset>;
}

/** As preferências de aparência, o provedor de IA e o convite do tour (aba Configurações). */
export function Aparencia() {
  const { tema, tamanho, contraste, estilo, efeitos, reduzir, claro, erro, definir } = useAparencia();
  return (
    <div className="space-y-4">
      <Grupo titulo="Tema" opcoes={TEMAS} valor={tema} onChange={(v) => definir({ tema: v })} />
      <Grupo titulo="Estilo" opcoes={ESTILOS} valor={estilo} onChange={(v) => definir({ estilo: v })} />
      <Grupo titulo="Tamanho da fonte" opcoes={TAMANHOS} valor={tamanho} onChange={(v) => definir({ tamanho: v })} />
      <Grupo titulo="Efeitos visuais" opcoes={EFEITOS} valor={efeitos} onChange={(v) => definir({ efeitos: v })} descricao={SOBRE_EFEITOS[efeitos]} />
      <Acessibilidade />
      <p role="status" className="info">Tema {claro ? 'claro' : 'escuro'} · estilo {estilo === 'cristal' ? 'Cristal' : 'Verde Luminoso'} · {contraste === 'alto' ? 'alto contraste' : 'contraste padrão'} · efeitos {efeitos === 'minimo' ? 'mínimos' : efeitos === 'medio' ? 'médios' : 'máximos'} · {reduzir ? 'movimento reduzido' : 'movimento conforme os controles'}. {erro ? 'Ajustes ativos nesta página.' : 'Preferências salvas neste navegador.'}</p>
      {erro && <p role="alert" className="aviso">O navegador não permitiu salvar as preferências. Os ajustes continuam ativos até recarregar.</p>}
      <ProvedorDeIA />
    </div>
  );
}
