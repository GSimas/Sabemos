"""Coleta a iniciação científica e os trabalhos de evento do Repositório da UFSC, num catálogo à parte.

Não são teses, dissertações nem TCCs: ficam em `coletas/extra`, com tipo próprio, fora das bases que alimentam os
números do acervo e o índice (docs/ADR-008-INICIACAO-CIENTIFICA-E-EVENTOS.md). Rode quando houver edição nova: o
Seminário de Iniciação Científica é anual. Cada passada grava um lote só com o que ainda não está coletado; não
atualiza nem remove o que já está.

Tudo vem da API REST, e não do OAI: só ela separa autor de orientador (`dc.contributor.author` e `.advisor`).

Uso: python coleta/coletar_extras.py ic|eventos [--simular]
"""
import argparse
import datetime as dt
import json
import re
import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import coletar_ufsc as c

PASTA_EXTRAS = c.PASTA_COLETAS / 'extra'
INICIACAO, EVENTO = 'Iniciação Científica', 'Trabalho em Evento'
# Poucos de propósito: o repositório é de terceiros.
TRABALHADORES = 6

# Comunidade ou coleção de origem → nome da coleção no Sabemos. As edições de um evento são uma coleção só, para a
# série no tempo aparecer. Só entram eventos com trabalhos depositados um a um; anais em volume único ficam de fora.
EVENTOS = {
    '123456789/25876': 'Colóquio Internacional de Gestão Universitária',
    '123456789/221857': 'ENSUS - Encontro de Sustentabilidade em Projeto',
    '123456789/179858': 'Seminário Nacional de Serviço Social, Trabalho e Política Social',
    '123456789/116493': 'SEURS - Seminário de Extensão Universitária da Região Sul',
    '123456789/197369': 'SEURS - Seminário de Extensão Universitária da Região Sul',
    '123456789/135379': 'Congresso Nacional do Projeto Rondon',
    '123456789/179288': 'AVALIES - Simpósio Avaliação da Educação Superior',
    '123456789/252492': 'SDS - Simpósio de Design Sustentável',
    '123456789/242007': 'Simpósio em Ciências da Reabilitação',
    '123456789/265941': 'LACW - Latin American Cubesat Workshop',
    '123456789/174517': 'Congresso Nacional de Pesquisas em Tradução e Interpretação de Libras',
    '123456789/173939': 'Congresso Pesquisas em Linguística de Línguas de Sinais',
    '123456789/179845': 'WIDaT - Workshop de Informação, Dados e Tecnologia',
    '123456789/221467': 'Mostra Científica e Tecnológica da UFSC Curitibanos',
    '123456789/230038': 'SIMCAP - Simpósio Catarinense Multiprofissional sobre Prematuridade',
}
FONTES = {
    'ic': {'123456789/208320': None},  # None: uma coleção por departamento, somando as edições
    'eventos': {h: f'Evento: {nome}' for h, nome in EVENTOS.items()},
}
VOLUME = re.compile(r'(anais|proceedings|caderno|livro|expediente|sum[aá]rio|programa[cç][aã]o|apresenta[cç][aã]o do)\b', re.I)


def rest(caminho, **params):
    return json.loads(c.baixar_texto(f'{c.REST}{caminho}', params))


def nome_iniciacao(colecao):
    """'Departamento de Química' → 'Iniciação Científica: Química'; o sufixo da forma de entrega não separa coleção."""
    nome = re.sub(r'\s*\((Apresentações|Externos à UFSC|Vídeos)\)|\s+20\d{2}$', '', colecao.strip())
    nome = re.sub(r'\bDepartamento d[eao]s? ', '', nome)
    # A mesma unidade perde a sigla de um ano para outro: 'Engenharia de Materiais' e 'Engenharia de Materiais (EMT)'.
    return f"{INICIACAO}: {re.sub(r' [(][A-Z]{2,4}[)]$', '', nome)}"


def colecoes_da_fonte(handle, nome):
    """[(coleção do repositório, nome no Sabemos, nomes da coleção até a fonte)], com as subcomunidades."""
    def descer(uuid, caminho):
        com = rest(f'/communities/{uuid}', expand='subCommunities,collections')
        proprias = [(col, nome or nome_iniciacao(col['name']), [col['name'], *caminho]) for col in com.get('collections') or []]
        return proprias + [x for sub in com.get('subcommunities') or com.get('subCommunities') or []
                           for x in descer(sub['uuid'], [sub['name'], *caminho])]
    raiz = rest(f'/handle/{handle}')
    if raiz['type'] == 'collection':
        return [(raiz, nome or nome_iniciacao(raiz['name']), [raiz['name']])]
    return descer(raiz['uuid'], [raiz['name']])


def ano_do_item(valores, caminho):
    """O ano da edição, que está no nome da coleção; sem ele, o do metadado, que às vezes vem como '08-09' ou '1022'."""
    for textos in (caminho, valores('dc.date.issued'), valores('dc.date.accessioned')):
        for texto in textos:
            ano = re.search(r'\b((?:19|20)\d{2})\b', texto)
            if ano:
                return ano.group(1)
    return None


def separar_palavras(valores):
    """As palavras-chave, que nestas coleções vêm muito num campo só: 'a; b', 'a, b' ou 'a. b'. A vírgula e o ponto só
    separam quando há um valor único, porque dentro de um termo eles são legítimos."""
    for separador in (';', ',', '.'):
        if separador == ';' or len(valores) == 1:
            valores = [p for v in valores for p in v.split(separador) if p.strip(' .')]
    return sorted({c.normalizar_palavra_chave(v).strip(' .,') for v in valores} - {''})


def registro_extra(item, nivel, colecao, caminho):
    """O registro, no formato das bases; None quando não é um trabalho (sem autor, ou o volume inteiro dos anais)."""
    def valores(chave):
        return [m['value'].strip() for m in item.get('metadata') or [] if m['key'] == chave and (m['value'] or '').strip()]
    titulo = re.sub(r'\s+', ' ', (valores('dc.title') or [''])[0])
    autores = [c.normalizar_nome(a) for a in valores('dc.contributor.author')]
    if not titulo or not autores or 'book' in valores('dc.type') or (nivel == EVENTO and VOLUME.match(titulo)):
        return None
    orientadores = [c.normalizar_nome(a) for a in valores('dc.contributor.advisor')]
    pdfs = c.arquivos_do_item_rest(item)
    return {
        'titulo': titulo, 'nivel_academico': nivel, 'autores': list(dict.fromkeys(autores)),
        'orientador': orientadores[0] if orientadores else None,
        'co_orientadores': list(dict.fromkeys(orientadores[1:] + [c.normalizar_nome(a) for a in valores('dc.contributor.advisor-co')])),
        'palavras_chave': separar_palavras(valores('dc.subject')), 'ano': ano_do_item(valores, caminho),
        'resumo': c.escolher_resumo(valores('dc.description.abstract')),
        'programa_origem': colecao, 'url': f"https://repositorio.ufsc.br/handle/{item['handle']}", 'fonte': 'dspace',
        'macrotema': '', **({'arquivos': pdfs} if pdfs else {}),
    }


def identidade(r):
    return c.chave(r['titulo']), tuple(sorted(c.chave(a) for a in r['autores'])), r['ano']


def sem_repetidos(registros):
    """O mesmo trabalho depositado duas vezes na mesma edição conta uma: fica o de resumo mais longo. Em edições
    diferentes o título igual é a pesquisa renovada, e as duas apresentações ficam."""
    unicos = {}
    for r in sorted(registros, key=lambda r: (-len(r['resumo']), r['url'])):
        unicos.setdefault(identidade(r), r)
    return sorted(unicos.values(), key=lambda r: (r['programa_origem'], r['ano'] or '', r['url']))


def coletar(fontes, nivel):
    """(registros de todos os itens, coleções {nome: setSpecs}, itens que não são trabalhos, falhas)."""
    colecoes, specs = [], {}
    for handle, nome in fontes.items():
        achadas = colecoes_da_fonte(handle, nome)
        colecoes += achadas
        # O endereço da fonte, e não o de cada edição: são centenas, e a prévia das coleções vai inteira para a página.
        for destino in {x[1] for x in achadas}:
            specs.setdefault(destino, []).append('col_' + handle.replace('/', '_'))
    paginas = [(col, nome, caminho, inicio) for col, nome, caminho in colecoes for inicio in range(0, col['numberItems'], 100)]
    print(f'{len(colecoes)} coleções, {len(paginas)} páginas.', flush=True)

    def ler(pagina):
        col, nome, caminho, inicio = pagina
        try:
            itens = rest(f"/collections/{col['uuid']}/items", limit=100, offset=inicio, expand='metadata,bitstreams')
            return [registro_extra(i, nivel, nome, caminho) for i in itens if i.get('handle')], None
        except Exception as e:
            return [], f"{col['handle']} a partir de {inicio}: {type(e).__name__}: {e}"

    registros, falhas, fora = [], [], 0
    with ThreadPoolExecutor(TRABALHADORES) as pool:
        for i, (lidos, falha) in enumerate(pool.map(ler, paginas), 1):
            registros += [r for r in lidos if r]
            fora += lidos.count(None)
            falhas += [falha] if falha else []
            if i % 100 == 0:
                print(f'  ...{i}/{len(paginas)} páginas ({len(registros)} registros)', flush=True)
    return registros, specs, fora, falhas


def lotes_extras():
    return [c.ler_gz(p) for p in sorted(PASTA_EXTRAS.glob('*.json.gz')) if c.PADRAO_LOTE.match(p.name)]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('tipo', choices=sorted(FONTES))
    parser.add_argument('--simular', action='store_true', help='mostra o que entraria, sem gravar')
    args = parser.parse_args(argv)

    antigos = [r for lote in lotes_extras() for r in lote['registros']]
    lidos, specs, fora, falhas = coletar(FONTES[args.tipo], INICIACAO if args.tipo == 'ic' else EVENTO)
    # Pelo trabalho, além do endereço: um segundo depósito do que já está coletado não entra depois.
    conhecidos, ja_coletados = {r['url'] for r in antigos}, {identidade(r) for r in antigos}
    unicos = sem_repetidos({r['url']: r for r in lidos}.values())
    novos = [r for r in unicos if r['url'] not in conhecidos and identidade(r) not in ja_coletados]
    print(f'{len(lidos)} trabalhos lidos, {fora} itens que não são trabalhos, {len(lidos) - len(unicos)} depósitos em dobro, {len(novos)} novos.')
    for nome, n in Counter(r['programa_origem'] for r in novos).most_common(15):
        print(f'  {nome}: {n}')
    if novos and not args.simular:
        agora = dt.datetime.now(dt.timezone.utc)
        PASTA_EXTRAS.mkdir(parents=True, exist_ok=True)
        caminho = PASTA_EXTRAS / f"{agora.strftime('%Y-%m-%dT%H%M%SZ')}.json.gz"
        presentes = {r['programa_origem'] for r in novos}
        c.gravar_gz(caminho, {'schema': 1, 'fonte': 'dspace', 'coletado_em': agora.isoformat(timespec='seconds'),
                              'colecoes': {n: s for n, s in sorted(specs.items()) if n in presentes}, 'registros': novos, 'removidos': []})
        print(f'lote {caminho.name} gravado ({caminho.stat().st_size / 1e6:.1f} MB).')
    for falha in falhas:
        print(f'::error::Leitura incompleta: {falha}', file=sys.stderr)
    return 1 if falhas else 0


if __name__ == '__main__':
    sys.exit(main())
