"""Produção intelectual da UFSC nos dados abertos da CAPES (ADR 007, etapa 1).

Lê do portal de dados abertos da CAPES (CKAN) os conjuntos de 2017–2020 e 2021–2024: produção
bibliográfica (artigos em periódico, trabalhos em anais, livros), seus detalhes (DOI, ISSN, idioma), seus
autores e o catálogo de teses e dissertações, que é a ponte com o RI.

Cada CSV tem centenas de MB e o país inteiro. É baixado em fluxo, e só as linhas da UFSC são guardadas,
sem nenhuma transformação: os valores ficam como a CAPES os publicou, em texto. Cada recurso vira um
arquivo em `capes/<conjunto>/`, com o SHA-256 e o tamanho do CSV de origem.

A coleta é por versão, não por data. Um recurso só é baixado de novo quando a URL ou a data de
modificação no CKAN muda; o que some do portal sai de `capes/` (o histórico fica no Git). O
`datastore_search` do CKAN não serve: ele tem só parte das linhas (aprendizados.md, 2026-12-15).

Os conjuntos são fixos (`CONJUNTOS`), porque o nome do pacote muda a cada ciclo. A coleta completa procura no
portal um ciclo mais novo que os daqui e, se achar, termina com erro até ele entrar em `CONJUNTOS`.

Uso:
  python coleta/coletar_capes.py                      # baixa o que mudou desde capes/estado.json
  python coleta/coletar_capes.py --listar             # só mostra o que seria baixado
  python coleta/coletar_capes.py --somente teses-2021a2024 --forcar
  python coleta/coletar_capes.py --prazo 210          # nenhum download novo começa depois de 210 min
"""
import argparse
import csv
import datetime as dt
import gzip
import hashlib
import io
import json
import re
import sys
import time
import unicodedata
from pathlib import Path
from urllib.parse import unquote, urlsplit

RAIZ = Path(__file__).resolve().parent.parent
PASTA_CAPES = RAIZ / 'capes'
ARQ_ESTADO = PASTA_CAPES / 'estado.json'

CKAN = 'https://dadosabertos.capes.gov.br/api/3/action/'
AGENTE = {'User-Agent': 'Sabemos-coleta-capes/1.0 (+https://github.com/GSimas/Sabemos)'}

SIGLA_UFSC = 'UFSC'
# Os oito primeiros dígitos do código de um programa identificam a instituição (41001010 = UFSC).
PREFIXO_UFSC = '41001010'

# `artpe_parte1`, `artpe-p1` e `artpe-2021` casam; `artjr` (artigo em jornal) não.
BIBLIOGRAFICA = r'bibliografica.*-(artpe|anais|livro)(?![a-z])'
TESES = r'btd-\d{4}'

# chave do conjunto → (pacote no CKAN, padrão sobre o nome do arquivo da URL)
CONJUNTOS = {
    'producao-2017a2020': ('2017-a-2020-producao-intelectual-de-pos-graduacao-stricto-sensu-no-brasil', BIBLIOGRAFICA),
    'producao-2021a2024': ('2021-a-2024-producao-intelectual-de-pos-graduacao-stricto-sensu-no-brasil', BIBLIOGRAFICA),
    'detalhe-2017a2020': ('2017-a-2020-detalhes-da-producao-intelectual-bibliografica-de-programas-de-pos-graduacao', BIBLIOGRAFICA),
    'detalhe-2021a2024': ('2021-a-2024-detalhes-da-producao-intelectual-bibliografica-de-programas-de-pos-graduacao', BIBLIOGRAFICA),
    'autor-2017a2020': ('2017-a-2020-autor-da-producao-intelectual-de-programas-de-pos-graduacao-stricto-sensu', BIBLIOGRAFICA),
    'autor-2021a2024': ('2021-a-2024-autor-da-producao-intelectual-de-programas-de-pos-graduacao-stricto-sensu-no-brasil', BIBLIOGRAFICA),
    'teses-2017a2020': ('2017-2020-catalogo-de-teses-e-dissertacoes-da-capes', TESES),
    'teses-2021a2024': ('2021-a-2024-catalogo-de-teses-e-dissertacoes-brasil', TESES),
}

# Prefixo da chave em CONJUNTOS → como o portal chama o conjunto, sem acento. Cada um sai em sua data, então
# o ciclo novo é procurado em cada família. Os detalhes de produção técnica e artística não são coletados.
FAMILIAS = {
    'producao': r'^(?!.*\b(detalhes|autor) da ).*producao intelectual',
    'detalhe': r'detalhes da producao intelectual bibliografica',
    'autor': r'autor da producao intelectual',
    'teses': r'teses e dissertacoes',
}

TAMANHO_AMOSTRA = 1 << 16
# O portal cai em rajadas de alguns minutos (aprendizados.md, 2026-12-16): as esperas entre tentativas
# crescem até 5 min, e o que ainda falhar tem uma segunda passada no fim da coleta.
ESPERAS = (30, 60, 180, 300)
TENTATIVAS = len(ESPERAS) + 1
PAUSA_SEGUNDA_PASSADA = 300
# Resumos do catálogo de teses passam do limite padrão de 128 KiB por campo.
csv.field_size_limit(2**31 - 1)


# --- Seleção de recursos -----------------------------------------------------------------------

def arquivo_da_url(url):
    return unquote(urlsplit(url or '').path.rsplit('/', 1)[-1])


def recursos_do_pacote(pacote, padrao):
    """Recursos CSV do pacote cujo nome de arquivo casa com o padrão, na ordem do portal."""
    escolhidos = []
    for r in pacote.get('resources', []):
        arquivo = arquivo_da_url(r.get('url'))
        if not arquivo.lower().endswith('.csv') or not re.search(padrao, arquivo, re.I):
            continue
        escolhidos.append({
            'id': r['id'], 'nome': r.get('name') or arquivo, 'url': r['url'], 'arquivo_origem': arquivo,
            'modificado': r.get('last_modified') or r.get('metadata_modified') or r.get('created'),
        })
    return escolhidos


def nome_de_saida(conjunto, recurso):
    """Caminho relativo a `capes/`: o nome do CSV, sem extensão, em minúsculas."""
    base = re.sub(r'\.csv$', '', recurso['arquivo_origem'], flags=re.I).lower()
    return f'{conjunto}/{re.sub(r"[^a-z0-9._-]+", "-", base)}.json.gz'


def precisa_baixar(estado, recurso, forcar=False):
    """Baixa se nunca baixou, se a URL ou a data de modificação mudou, ou se o arquivo sumiu."""
    if forcar:
        return True
    anterior = estado.get('recursos', {}).get(recurso['id'])
    if not anterior or anterior.get('url') != recurso['url'] or anterior.get('modificado') != recurso['modificado']:
        return True
    return not (PASTA_CAPES / anterior['arquivo']).exists()


def ausentes(estado, conjunto, ids_atuais):
    """Recursos do conjunto que estavam no estado e não estão mais no portal."""
    return [rid for rid, r in estado.get('recursos', {}).items() if r.get('conjunto') == conjunto and rid not in ids_atuais]


# --- Leitura do CSV ------------------------------------------------------------------------------

class FormatoInesperado(Exception):
    """O arquivo chegou inteiro, mas não tem a forma esperada: tentar de novo não adianta."""


def detectar_codificacao(amostra):
    """A CAPES publica em latin-1; um arquivo em UTF-8 viraria texto trocado sem erro nenhum."""
    if amostra.startswith(b'\xef\xbb\xbf'):
        return 'utf-8-sig'
    try:
        # Os últimos bytes podem cortar um caractere de vários bytes no meio.
        amostra[:-4].decode('utf-8')
    except UnicodeDecodeError:
        return 'latin-1'
    return 'utf-8' if any(b > 0x7f for b in amostra[:-4]) else 'latin-1'


class FluxoComHash(io.RawIOBase):
    """Lê de um fluxo de bytes contando o tamanho e calculando o SHA-256 do que passou."""

    def __init__(self, fonte):
        self.fonte, self.sha, self.bytes = fonte, hashlib.sha256(), 0
        self._antes = b''

    def readable(self):
        return True

    def espiar(self, n):
        """Lê n bytes adiantados sem consumi-los da leitura normal."""
        while len(self._antes) < n:
            pedaco = self.fonte.read(n - len(self._antes))
            if not pedaco:
                break
            self.sha.update(pedaco)
            self.bytes += len(pedaco)
            self._antes += pedaco
        return self._antes[:n]

    def readinto(self, destino):
        if self._antes:
            n = min(len(destino), len(self._antes))
            destino[:n], self._antes = self._antes[:n], self._antes[n:]
            return n
        pedaco = self.fonte.read(len(destino))
        if not pedaco:
            return 0
        self.sha.update(pedaco)
        self.bytes += len(pedaco)
        destino[:len(pedaco)] = pedaco
        return len(pedaco)


def indice_de(cabecalho, *nomes):
    for nome in nomes:
        if nome in cabecalho:
            return cabecalho.index(nome)
    return None


def filtrar_ufsc(fonte_bytes):
    """Lê o CSV inteiro e devolve (cabeçalho, linhas da UFSC, métricas)."""
    fluxo = FluxoComHash(fonte_bytes)
    codificacao = detectar_codificacao(fluxo.espiar(TAMANHO_AMOSTRA))
    texto = io.TextIOWrapper(io.BufferedReader(fluxo, buffer_size=1 << 20), encoding=codificacao, newline='')
    leitor = csv.reader(texto, delimiter=';', quotechar='"')
    cabecalho = [c.strip() for c in next(leitor, [])]
    if not cabecalho:
        raise FormatoInesperado('CSV sem cabeçalho')
    i_sigla = indice_de(cabecalho, 'SG_ENTIDADE_ENSINO')
    i_codigo = indice_de(cabecalho, 'CD_PROGRAMA_IES', 'CD_PROGRAMA')
    if i_sigla is None and i_codigo is None:
        raise FormatoInesperado(f'sem coluna de instituição no cabeçalho: {cabecalho[:8]}')
    linhas, total, so_sigla, so_codigo, tortas = [], 0, 0, 0, 0
    try:
        for linha in leitor:
            if not linha:
                continue
            total += 1
            sigla = linha[i_sigla].strip() if i_sigla is not None and i_sigla < len(linha) else ''
            codigo = linha[i_codigo].strip() if i_codigo is not None and i_codigo < len(linha) else ''
            por_sigla, por_codigo = sigla == SIGLA_UFSC, codigo.startswith(PREFIXO_UFSC)
            if not (por_sigla or por_codigo):
                continue
            so_sigla += por_sigla and not por_codigo and i_codigo is not None
            so_codigo += por_codigo and not por_sigla and i_sigla is not None
            tortas += len(linha) != len(cabecalho)
            linhas.append(linha)
    except UnicodeDecodeError as e:
        raise FormatoInesperado(f'{codificacao} detectado, mas o arquivo não é: {e}') from e
    metricas = {
        'codificacao': codificacao, 'bytes': fluxo.bytes, 'sha256': fluxo.sha.hexdigest(),
        'linhas': total, 'ufsc': len(linhas),
        # Divergências entre a sigla e o código do programa, e linhas com outro número de colunas.
        'so_pela_sigla': so_sigla, 'so_pelo_codigo': so_codigo, 'colunas_divergentes': tortas,
    }
    return cabecalho, linhas, metricas


# --- Rede ------------------------------------------------------------------------------------------

def sessao():
    import requests
    s = requests.Session()
    s.headers.update(AGENTE)
    return s


def consultar_ckan(s, acao, params, rotulo, esperas=ESPERAS, dormir=None):
    """A API do CKAN às vezes fica minutos sem responder e depois volta: tenta de novo antes de desistir."""
    ultimo, tentativas = None, len(esperas) + 1
    for tentativa in range(1, tentativas + 1):
        try:
            r = s.get(CKAN + acao, params=params, timeout=(30, 120))
            r.raise_for_status()
            corpo = r.json()
            if not corpo.get('success'):
                raise RuntimeError(f'CKAN recusou o pedido ({rotulo})')
            return corpo['result']
        except Exception as e:
            ultimo = e
        if tentativa < tentativas:
            print(f'  {rotulo}: falhou ({ultimo}); nova tentativa em {esperas[tentativa - 1]}s', flush=True)
            (dormir or time.sleep)(esperas[tentativa - 1])
    raise RuntimeError(ultimo)


def obter_pacote(s, nome, esperas=ESPERAS, dormir=None):
    return consultar_ckan(s, 'package_show', {'id': nome}, f'pacote {nome}', esperas, dormir)


def ciclos_novos(s):
    """Conjuntos das famílias coletadas com ano posterior ao último delas em `CONJUNTOS`."""
    anos = lambda texto: [int(a) for a in re.findall(r'20\d\d', texto)]
    ultimo = {f: max(a for c in CONJUNTOS if c.startswith(f + '-') for a in anos(c)) for f in FAMILIAS}
    # O portal inteiro tem menos de 100 conjuntos; o `count` acusa se um dia não couber.
    resposta = consultar_ckan(s, 'package_search', {'rows': 1000, 'fl': 'name,title'}, 'lista de conjuntos')
    if not resposta['results'] or len(resposta['results']) < resposta['count']:
        raise RuntimeError(f'lista de conjuntos incompleta: {len(resposta["results"])} de {resposta["count"]}')
    novos = []
    for p in resposta['results']:
        texto = unicodedata.normalize('NFD', f'{p["title"]} {p["name"].replace("-", " ")}'.lower())
        texto = ''.join(ch for ch in texto if not unicodedata.combining(ch))
        if any(re.search(padrao, texto) and max(anos(texto), default=0) > ultimo[f] for f, padrao in FAMILIAS.items()):
            novos.append(f'{p["title"]} ({p["name"]})')
    return novos


def baixar_e_filtrar(s, url, esperas=ESPERAS, dormir=None):
    """Baixa em fluxo e filtra; em falha (5xx, rede, fluxo cortado) recomeça do início.

    Recomeçar é a única saída: o servidor ignora o cabeçalho `Range` e sempre manda o arquivo inteiro."""
    ultimo, tentativas = None, len(esperas) + 1
    for tentativa in range(1, tentativas + 1):
        try:
            with s.get(url, stream=True, timeout=(30, 300)) as r:
                if r.status_code >= 500:
                    raise IOError(f'HTTP {r.status_code}')
                r.raise_for_status()
                r.raw.decode_content = True
                cabecalho, linhas, metricas = filtrar_ufsc(r.raw)
                esperado = r.headers.get('Content-Length')
                if esperado and not r.headers.get('Content-Encoding') and int(esperado) != metricas['bytes']:
                    raise IOError(f'fluxo cortado: {metricas["bytes"]} de {esperado} bytes')
                return cabecalho, linhas, metricas
        except FormatoInesperado:
            raise
        except Exception as e:  # rede, HTTP 5xx, fluxo cortado (requests.RequestException é um OSError)
            ultimo = e
        if tentativa < tentativas:
            print(f'    falhou ({ultimo}); nova tentativa em {esperas[tentativa - 1]}s', flush=True)
            (dormir or time.sleep)(esperas[tentativa - 1])
    raise RuntimeError(f'{url}: {ultimo}')


# --- Gravação -------------------------------------------------------------------------------------

def ler_json(caminho, padrao):
    return json.loads(caminho.read_text(encoding='utf-8')) if caminho.exists() else padrao


def gravar_json(caminho, dados):
    caminho.parent.mkdir(parents=True, exist_ok=True)
    caminho.write_text(json.dumps(dados, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def gravar_recorte(caminho, conjunto, pacote, recurso, cabecalho, linhas, metricas):
    """gzip sem data e sem nome no cabeçalho: a mesma origem gera os mesmos bytes e não suja o histórico."""
    dados = {
        'schema': 1,
        'fonte': {
            'conjunto': conjunto, 'pacote': pacote, 'recurso': recurso['id'], 'nome': recurso['nome'],
            'url': recurso['url'], 'modificado': recurso['modificado'],
            'sha256': metricas['sha256'], 'bytes': metricas['bytes'], 'codificacao': metricas['codificacao'],
        },
        'filtro': {'sigla': SIGLA_UFSC, 'prefixo_codigo': PREFIXO_UFSC, 'linhas_no_arquivo': metricas['linhas']},
        'colunas': cabecalho,
        'linhas': linhas,
    }
    caminho.parent.mkdir(parents=True, exist_ok=True)
    temporario = caminho.with_name(caminho.name + '.parcial')
    with open(temporario, 'wb') as bruto, gzip.GzipFile(filename='', fileobj=bruto, mode='wb', mtime=0, compresslevel=9) as gz:
        gz.write(json.dumps(dados, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))
    temporario.replace(caminho)


def ler_recorte(caminho):
    with gzip.open(caminho, 'rt', encoding='utf-8') as f:
        return json.load(f)


# --- Execução -------------------------------------------------------------------------------------

def coletar(conjuntos, forcar=False, listar=False, s=None, prazo=None):
    """`prazo`, em minutos desde o início: depois dele nenhum download começa. O que ficou de fora não entra
    no estado, e a próxima execução o baixa. No workflow, o prazo deixa tempo para salvar antes do limite do job."""
    s = s or sessao()
    limite = None if prazo is None else time.monotonic() + prazo * 60
    estado = ler_json(ARQ_ESTADO, {'recursos': {}})
    estado.setdefault('recursos', {})
    falhas, baixados, removidos = [], [], []
    pendentes = []  # (conjunto, pacote, recurso): falharam na primeira passada

    def baixar(conjunto, nome_pacote, recurso):
        """Baixa, grava e registra no estado; as exceções do download sobem para quem chamou."""
        inicio = time.monotonic()
        cabecalho, linhas, metricas = baixar_e_filtrar(s, recurso['url'])
        arquivo = nome_de_saida(conjunto, recurso)
        gravar_recorte(PASTA_CAPES / arquivo, conjunto, nome_pacote, recurso, cabecalho, linhas, metricas)
        anterior = estado['recursos'].get(recurso['id'])
        if anterior and anterior['arquivo'] != arquivo:
            (PASTA_CAPES / anterior['arquivo']).unlink(missing_ok=True)
        estado['recursos'][recurso['id']] = {
            'conjunto': conjunto, 'nome': recurso['nome'], 'url': recurso['url'],
            'modificado': recurso['modificado'], 'arquivo': arquivo,
            'coletado_em': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),
            **metricas,
        }
        baixados.append(arquivo)
        print(f'    {metricas["ufsc"]} de {metricas["linhas"]} linhas ({metricas["bytes"] / 1e6:.0f} MB, '
              f'{time.monotonic() - inicio:.0f}s, {metricas["codificacao"]})', flush=True)
        gravar_json(ARQ_ESTADO, estado)

    def sem_tempo(conjunto, recurso):
        if limite is None or time.monotonic() < limite:
            return False
        falhas.append((conjunto, f'{recurso["arquivo_origem"]}: prazo de {prazo} min esgotado; fica para a próxima execução'))
        print(f'    prazo de {prazo} min esgotado: não começo este download', flush=True)
        return True

    for conjunto in conjuntos:
        nome_pacote, padrao = CONJUNTOS[conjunto]
        try:
            pacote = obter_pacote(s, nome_pacote)
        except Exception as e:
            # Sem a lista do portal, nada é removido deste conjunto.
            falhas.append((conjunto, f'pacote: {e}'))
            print(f'{conjunto}: não consegui ler o pacote ({e})', flush=True)
            continue
        recursos = recursos_do_pacote(pacote, padrao)
        if not recursos:
            falhas.append((conjunto, 'nenhum recurso casou com o padrão'))
            print(f'{conjunto}: nenhum CSV casou com {padrao!r}', flush=True)
            continue
        print(f'{conjunto}: {len(recursos)} recurso(s)', flush=True)
        for recurso in recursos:
            if not precisa_baixar(estado, recurso, forcar):
                print(f'  = {recurso["arquivo_origem"]} (sem mudança)', flush=True)
                continue
            print(f'  + {recurso["arquivo_origem"]}', flush=True)
            if listar or sem_tempo(conjunto, recurso):
                continue
            try:
                baixar(conjunto, nome_pacote, recurso)
            except FormatoInesperado as e:
                # O arquivo chegou inteiro e está errado: outra passada daria o mesmo erro.
                falhas.append((conjunto, f'{recurso["arquivo_origem"]}: {e}'))
                print(f'    erro: {e}', flush=True)
            except Exception as e:
                pendentes.append((conjunto, nome_pacote, recurso))
                print(f'    erro: {e} (tento de novo no fim da coleta)', flush=True)
        if listar:
            continue
        for rid in ausentes(estado, conjunto, {r['id'] for r in recursos}):
            velho = estado['recursos'].pop(rid)
            (PASTA_CAPES / velho['arquivo']).unlink(missing_ok=True)
            removidos.append(velho['arquivo'])
            print(f'  - {velho["arquivo"]} (saiu do portal)', flush=True)
    if pendentes:
        # As quedas do portal vêm em rajadas: o que falhou no meio costuma vir inteiro minutos depois.
        print(f'\nSegunda passada: {len(pendentes)} recurso(s), em {PAUSA_SEGUNDA_PASSADA}s', flush=True)
        time.sleep(PAUSA_SEGUNDA_PASSADA)
        for conjunto, nome_pacote, recurso in pendentes:
            print(f'  + {conjunto}/{recurso["arquivo_origem"]}', flush=True)
            if sem_tempo(conjunto, recurso):
                continue
            try:
                baixar(conjunto, nome_pacote, recurso)
            except Exception as e:
                falhas.append((conjunto, f'{recurso["arquivo_origem"]}: {e}'))
                print(f'    erro: {e}', flush=True)
    if not listar:
        gravar_json(ARQ_ESTADO, estado)
    return baixados, removidos, falhas


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--somente', nargs='+', choices=sorted(CONJUNTOS), help='conjuntos a coletar (padrão: todos)')
    parser.add_argument('--forcar', action='store_true', help='baixa de novo mesmo sem mudança no portal')
    parser.add_argument('--listar', action='store_true', help='só mostra o que seria baixado')
    parser.add_argument('--prazo', type=float, metavar='MINUTOS', help='depois deste tempo, nenhum download novo começa')
    args = parser.parse_args(argv)
    baixados, removidos, falhas = coletar(args.somente or list(CONJUNTOS), forcar=args.forcar, listar=args.listar,
                                          prazo=args.prazo)
    if not args.somente:
        try:
            for novo in ciclos_novos(sessao()):
                falhas.append(('ciclo novo', f'{novo}: acrescente a CONJUNTOS'))
                # Vira anotação na página da execução; fora do GitHub é só uma linha.
                print(f'::error title=Ciclo novo na CAPES::{novo}. Acrescente a CONJUNTOS, em coleta/coletar_capes.py.')
        except Exception as e:
            falhas.append(('ciclo novo', f'não consegui procurar: {e}'))
    print(f'\n{len(baixados)} arquivo(s) gravado(s), {len(removidos)} removido(s), {len(falhas)} falha(s).')
    for conjunto, motivo in falhas:
        print(f'  falha em {conjunto}: {motivo}')
    return 1 if falhas else 0


if __name__ == '__main__':
    sys.exit(main())
