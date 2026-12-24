import { create } from 'zustand';

export type Tema = 'escuro' | 'claro' | 'sistema';
export type Fonte = 'sem-serifa' | 'serifada' | 'dislexica';
export type Tamanho = 'pequeno' | 'medio' | 'grande';
export type Movimento = 'sistema' | 'reduzido';
export type Contraste = 'padrao' | 'alto';
/**
 * Estilo visual: Cristal (o de partida, moldura de vidro translúcido, `data-look="glass"`)
 * ou Verde Luminoso (o visual original, painéis opacos sobre a malha). O antigo valor
 * gravado `padrao` cai no Cristal, como qualquer valor desconhecido.
 */
export type Estilo = 'cristal' | 'verde';
/**
 * Efeitos visuais (Configurações), do mais leve ao mais rico. `data-efeitos` na raiz;
 * regras em `src/estilos/efeitos.css`.
 *   minimo  sem desfoque nem transparência, fundo parado e sem animações (o mesmo
 *           `reduzir` do movimento reduzido): o mais rápido e o que gasta menos bateria.
 *   medio   vidro e transições, mas o fundo fica parado e o vidro sem ondulação.
 *   maximo  tudo: papel de parede (ou rede do Verde Luminoso) em movimento e ondulação.
 */
export type Efeitos = 'minimo' | 'medio' | 'maximo';
/**
 * Interruptores de acessibilidade (Configurações): cada um liga um atributo na raiz
 * (`data-espaco-texto`, `data-sublinhar-links`, `data-foco-reforcado`, `data-cursor-grande`,
 * tratados no index.css) ou um componente global (guia de leitura e VLibras, em
 * `components/layout/Acessibilidade.tsx`).
 */
export const ACESSOS = ['espacoTexto', 'sublinharLinks', 'focoReforcado', 'cursorGrande', 'guiaLeitura', 'vlibras'] as const;
export type Acesso = typeof ACESSOS[number];
type Preferencias = { tema: Tema; fonte: Fonte; tamanho: Tamanho; movimento: Movimento; contraste: Contraste; estilo: Estilo; efeitos: Efeitos } & Record<Acesso, boolean>;
/** Atributo da raiz de cada interruptor que muda só o CSS. */
const ATRIBUTOS: Partial<Record<Acesso, string>> = {
  espacoTexto: 'espacoTexto', sublinharLinks: 'sublinharLinks', focoReforcado: 'focoReforcado', cursorGrande: 'cursorGrande',
};
// Prefixo `ecograd` do nome anterior da plataforma: mantido de propósito, para não perder o que já está salvo nos navegadores.
const CHAVE = 'ecograd.aparencia.v1';
// No celular (< 640 px, a largura do `max-sm` do Tailwind) a fonte de partida é a pequena. Só vale para
// quem não tem tamanho salvo; o `index.html` repete a regra antes da primeira pintura.
const celular = typeof matchMedia !== 'undefined' && matchMedia('(max-width: 639.98px)').matches;
const padrao: Preferencias = {
  tema: 'escuro', fonte: 'sem-serifa', tamanho: celular ? 'pequeno' : 'medio', movimento: 'sistema', contraste: 'padrao', estilo: 'cristal', efeitos: 'maximo',
  espacoTexto: false, sublinharLinks: false, focoReforcado: false, cursorGrande: false, guiaLeitura: false, vlibras: false,
};
const umDe = <T extends string>(valores: readonly T[], v: unknown, alternativa: T): T => (valores as readonly unknown[]).includes(v) ? v as T : alternativa;
export function validarAparencia(valor: unknown): Preferencias {
  const v = (valor && typeof valor === 'object' ? valor : {}) as Partial<Preferencias>;
  return {
    tema: umDe(['escuro', 'claro', 'sistema'], v.tema, padrao.tema),
    fonte: umDe(['sem-serifa', 'serifada', 'dislexica'], v.fonte, padrao.fonte),
    tamanho: umDe(['pequeno', 'medio', 'grande'], v.tamanho, padrao.tamanho),
    movimento: v.movimento === 'reduzido' ? 'reduzido' : padrao.movimento,
    contraste: v.contraste === 'alto' ? 'alto' : padrao.contraste,
    estilo: v.estilo === 'verde' ? 'verde' : padrao.estilo,
    efeitos: umDe(['minimo', 'medio', 'maximo'], v.efeitos, padrao.efeitos),
    ...Object.fromEntries(ACESSOS.map((a) => [a, v[a] === true])) as Record<Acesso, boolean>,
  };
}
function ler(): Preferencias {
  try { return validarAparencia(JSON.parse(localStorage.getItem(CHAVE) ?? 'null')); } catch { return padrao; }
}
const sistemaClaro = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-color-scheme: light)') : null;
const sistemaReduzido = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const useAparencia = create<Preferencias & { claro: boolean; reduzir: boolean; erro: boolean; definir: (p: Partial<Preferencias>) => void }>((set, get) => ({
  ...ler(), claro: false, reduzir: false, erro: false,
  definir(p) {
    const prefs = validarAparencia({ ...get(), ...p });
    let erro = false;
    try { localStorage.setItem(CHAVE, JSON.stringify(prefs)); } catch { erro = true; }
    set({ ...prefs, erro }); aplicar();
  },
}));
/** Efeitos mínimos também param o movimento: animação e transição custam quadro e bateria. */
export function resolverAparencia(s: Preferencias, sistemaClaro: boolean, sistemaReduzido: boolean) {
  return {
    claro: s.tema === 'claro' || (s.tema === 'sistema' && sistemaClaro),
    reduzir: s.movimento === 'reduzido' || sistemaReduzido || s.efeitos === 'minimo',
  };
}
/** O ícone da aba segue o estilo: `favicon.svg` é o do Cristal, e `favicon-verde.svg`, o do Verde Luminoso (o PNG também). */
export const faviconDoEstilo = (href: string, estilo: Estilo) => href.replace(/(-verde)?(\.\w+)$/, estilo === 'verde' ? '-verde$2' : '$2');
function aplicar() {
  const s = useAparencia.getState();
  const { claro, reduzir } = resolverAparencia(s, !!sistemaClaro?.matches, !!sistemaReduzido?.matches);
  useAparencia.setState({ claro, reduzir });
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.tema = claro ? 'claro' : 'escuro';
    document.documentElement.dataset.fonte = s.fonte;
    document.documentElement.dataset.tamanho = s.tamanho;
    document.documentElement.dataset.contraste = s.contraste;
    document.documentElement.dataset.movimento = reduzir ? 'reduzido' : 'padrao';
    document.documentElement.dataset.efeitos = s.efeitos;
    // Ondulação do vidro: só nos efeitos máximos e só no Chromium (`userAgentData` existe só lá).
    if (s.efeitos === 'maximo' && 'userAgentData' in navigator) document.documentElement.setAttribute('data-glass-ripple', '');
    else document.documentElement.removeAttribute('data-glass-ripple');
    for (const [acesso, atributo] of Object.entries(ATRIBUTOS) as [Acesso, string][]) {
      if (s[acesso]) document.documentElement.dataset[atributo] = '';
      else delete document.documentElement.dataset[atributo];
    }
    // O script do <head> (index.html) já pôs estes atributos antes da primeira pintura; aqui eles seguem a escolha.
    if (s.estilo === 'cristal') document.documentElement.dataset.look = 'glass';
    else delete document.documentElement.dataset.look;
    for (const l of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
      const href = faviconDoEstilo(l.href, s.estilo);
      if (l.href !== href) l.href = href;
    }
  }
}
// Presentation preferences are independent of analysis/history: changing them never restarts work.
aplicar();
sistemaClaro?.addEventListener('change', aplicar);
sistemaReduzido?.addEventListener('change', aplicar);
