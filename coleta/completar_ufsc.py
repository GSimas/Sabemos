"""Traz o que as coleções já cobertas têm no Repositório da UFSC e a base não tem. Rode quando quiser conferir a cobertura.

A coleta semanal (`coletar_ufsc.py`) só anda para a frente: o item que o índice OAI passa a expor depois, com
data antiga, fica de fora para sempre. E a lista do OAI omite itens que ele mesmo entrega quando pedidos pelo
handle; a API REST os lista. Aqui a comparação é por handle, sem data, com as duas listas. Grava um lote só de inclusões:
não troca nem remove registro, não abre coleção e não mexe em `estado.json`; o que um lote já removeu não volta.

Uso: python coleta/completar_ufsc.py [--simular]
"""
import argparse
import datetime as dt
import difflib
import json
import sys
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor

import coletar_ufsc as c

# Poucos de propósito: o repositório é de terceiros.
TRABALHADORES = 6


def itens_que_faltam(specs, conhecidos):
    """handle → (Dublin Core, coleções) do que as coleções `specs` têm e não está em `conhecidos`, e as falhas."""
    from sickle import Sickle
    from sickle.oaiexceptions import NoRecordsMatch

    def da_colecao(spec):
        achados = {}
        try:
            oai = Sickle(c.OAI, max_retries=3, timeout=(15, 60), headers=c.AGENTE)
            for item in oai.ListRecords(metadataPrefix='oai_dc', set=spec):
                handle = c.handle_de(item.header.identifier)
                if handle and not item.header.deleted and handle not in conhecidos:
                    achados[handle] = (c.limpar_meta(item.metadata), [s for s in item.header.setSpecs if s in specs])
        except NoRecordsMatch:
            pass
        except Exception as e:
            return achados, f'{spec}: {type(e).__name__}: {e}'
        return achados, None

    itens, falhas = {}, []
    with ThreadPoolExecutor(TRABALHADORES) as pool:
        for i, (achados, falha) in enumerate(pool.map(da_colecao, sorted(specs)), 1):
            itens.update(achados)
            falhas += [falha] if falha else []
            if i % 50 == 0:
                print(f'  ...{i}/{len(specs)} coleções lidas ({len(itens)} itens fora da base)', flush=True)
    return itens, falhas


def handles_da_colecao(spec):
    """(handles que a API REST lista na coleção, falha)."""
    achados = set()
    try:
        colecao = json.loads(c.baixar_texto(f"{c.REST}/handle/{spec[4:].replace('_', '/')}", {}))
        # Pelo total, e não até uma página curta: o REST tira da página o item restrito.
        for inicio in range(0, colecao['numberItems'], 100):
            pagina = json.loads(c.baixar_texto(f"{c.REST}/collections/{colecao['uuid']}/items", {'limit': 100, 'offset': inicio}))
            achados |= {i['handle'] for i in pagina if i.get('handle')}
        return achados, None
    except Exception as e:
        return achados, f'{spec} (REST): {type(e).__name__}: {e}'


def itens_escondidos(specs, conhecidos):
    """Como `itens_que_faltam`, para o que o OAI não lista: os handles vêm do REST e o Dublin Core, item a item, do OAI."""
    from sickle import Sickle
    from sickle.oaiexceptions import IdDoesNotExist

    def do_item(handle):
        try:
            item = Sickle(c.OAI, max_retries=3, timeout=(15, 60), headers=c.AGENTE).GetRecord(
                metadataPrefix='oai_dc', identifier=f'oai:repositorio.ufsc.br:{handle}')
        except IdDoesNotExist:
            return None  # nem pelo handle o OAI o entrega: restrito ou fora do índice
        return None if item.header.deleted else (c.limpar_meta(item.metadata), [s for s in item.header.setSpecs if s in specs])

    handles, falhas, itens = set(), [], {}
    with ThreadPoolExecutor(TRABALHADORES) as pool:
        for achados, falha in pool.map(handles_da_colecao, sorted(specs)):
            handles |= achados - conhecidos
            if falha:  # coleção extinta que o OAI ainda lista: aviso, porque a lista do OAI já a cobriu
                print(f'  ...{falha}', flush=True)
        print(f'{len(handles)} itens que só o REST lista.', flush=True)
        pedidos = {h: pool.submit(do_item, h) for h in sorted(handles)}
        for handle, pedido in pedidos.items():
            try:
                if pedido.result():
                    itens[handle] = pedido.result()
            except Exception as e:
                falhas.append(f'{handle}: {type(e).__name__}: {e}')
    print(f'{len(itens)} deles o OAI entrega pelo handle.', flush=True)
    return itens, falhas


def nomes(registro):
    """Autores sem ordem nem acento: 'Neto, Olavo Avalone' e 'Avalone Neto, Olavo' são a mesma pessoa."""
    return [' '.join(sorted(c.chave(a).replace(',', ' ').split())) for a in registro.get('autores') or [] if a]


def separar_repetidos(registros, base):
    """(novos, repetidos): repetido é o mesmo título com o mesmo autor sob outro handle, depósito em dobro no
    repositório. O título sozinho não basta: 'Relatório de estágio' tem dezenas de autores."""
    por_titulo = defaultdict(list)
    for r in base:
        por_titulo[c.chave(r['titulo'])].append(r)
    novos, repetidos = [], []
    for r in sorted(registros, key=lambda r: (-len(r['resumo']), r['url'])):
        iguais = [x for x in por_titulo[c.chave(r['titulo'])] if c.handle_de(x['url']) != c.handle_de(r['url'])]
        if any(difflib.SequenceMatcher(None, a, b).ratio() >= 0.85 for x in iguais for a in nomes(r) for b in nomes(x)):
            repetidos.append(r)
            continue
        por_titulo[c.chave(r['titulo'])].append(r)
        novos.append(r)
    return novos, repetidos


def lote_do_que_falta(itens, specs, catalogo, base):
    """Registros dos itens que faltam, pelas mesmas regras da coleta semanal, sem os depósitos em dobro."""
    tipo_de, registros, recusados = {}, [], Counter()
    for handle, (meta, do_item) in sorted(itens.items()):
        achados = c.registros_do_item(meta, do_item, specs, catalogo, handle) if (meta.get('title') or [''])[0].strip() else []
        unicos = {r['programa_origem']: (tipo, r) for tipo, r in achados}
        if not unicos:
            recusados[', '.join(specs[s] for s in do_item)] += 1
        for tipo, r in unicos.values():
            tipo_de[id(r)] = tipo
            registros.append(r)
    novos, repetidos = separar_repetidos(registros, base)
    return {t: [r for r in novos if tipo_de[id(r)] == t] for t in ('ppg', 'tcc')}, repetidos, recusados


def pdfs_do_item(handle):
    """PDFs do item pelo REST; None quando ele não responde."""
    import requests
    try:
        r = requests.get(f'{c.REST}/handle/{handle}', params={'expand': 'bitstreams'},
                         headers={**c.AGENTE, 'Accept': 'application/json'}, timeout=(15, 60))
        r.raise_for_status()
        return c.arquivos_do_item_rest(r.json())
    except (requests.RequestException, ValueError):
        return None


def main(argv=None):
    from sickle import Sickle
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--simular', action='store_true', help='mostra o que entraria, sem gravar')
    args = parser.parse_args(argv)

    lotes = c.lotes_existentes()
    bases = c.aplicar_coletas({'ppg': c.ler_gz(c.ARQ_PPG), 'tcc': c.ler_gz(c.ARQ_TCC)}, lotes)
    base = bases['ppg'] + bases['tcc']
    na_base = {c.handle_de(r.get('url')) for r in base}
    removidos = {h for lote in lotes for h in lote['removidos']} - na_base
    catalogo = c.Catalogo(c.ler_json(c.ARQ_PROGRAMAS), c.ler_json(c.ARQ_MAPA_TCC))
    sets = {s.setSpec: s.setName for s in Sickle(c.OAI, max_retries=3, timeout=(15, 60), headers=c.AGENTE).ListSets()}
    depositos = {s for s, nome in sets.items() if s.startswith('col_') and c.chave(nome).startswith('teses e dissertacoes')}
    specs = {s: sets[s] for s in {*catalogo.ppg, *catalogo.tcc, *depositos} if s in sets}
    print(f'{len(na_base)} handles na base; {len(specs)} coleções a comparar.', flush=True)

    itens, falhas = itens_que_faltam(specs, na_base | removidos)
    escondidos, outras = itens_escondidos(specs, na_base | removidos | set(itens))
    itens.update(escondidos)
    falhas += outras
    lote, repetidos, recusados = lote_do_que_falta(itens, specs, catalogo, base)
    registros = lote['ppg'] + lote['tcc']
    print(f'{len(itens)} itens fora da base: {len(registros)} registros novos, {len(repetidos)} depósitos em dobro, '
          f'{sum(recusados.values())} fora das regras.')
    for nivel, n in Counter(r['nivel_academico'] for r in registros).most_common():
        print(f'  {nivel}: {n}')
    for colecao, n in recusados.most_common(10):
        print(f'  fora das regras em {colecao}: {n}')
    if registros and not args.simular:
        handles = sorted({c.handle_de(r['url']) for r in registros} - {None})
        with ThreadPoolExecutor(TRABALHADORES) as pool:
            pdfs = dict(zip(handles, pool.map(pdfs_do_item, handles)))
        for r in registros:
            if pdfs.get(c.handle_de(r['url'])):
                r['arquivos'] = pdfs[c.handle_de(r['url'])]
        c.completar_temas(registros, base)
        agora = dt.datetime.now(dt.timezone.utc)
        caminho = c.PASTA_COLETAS / f"{agora.strftime('%Y-%m-%dT%H%M%SZ')}.json.gz"
        c.gravar_gz(caminho, {'schema': 1, 'fonte': 'dspace', 'desde': agora.date().isoformat(),
                              'coletado_em': agora.isoformat(timespec='seconds'), **lote, 'removidos': []})
        print(f"lote {caminho.name} gravado; {sum(1 for r in registros if r.get('arquivos'))} registros com PDF, "
              f'{sum(v is None for v in pdfs.values())} itens sem resposta sobre o PDF.')
    for falha in falhas:
        print(f'::error::Leitura incompleta: {falha}', file=sys.stderr)
    return 1 if falhas else 0


if __name__ == '__main__':
    sys.exit(main())
