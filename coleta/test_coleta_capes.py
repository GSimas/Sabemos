"""Regras da coleta da CAPES, sem rede. Rode com: python coleta/test_coleta_capes.py"""
import gzip
import hashlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import coletar_capes as c

CABECALHO = 'CD_PROGRAMA_IES;NM_PROGRAMA_IES;SG_ENTIDADE_ENSINO;AN_BASE;NM_PRODUCAO\r\n'
CSV_EXEMPLO = (
    CABECALHO
    + '41001010008P0;ODONTOLOGIA;UFSC;2021;"ANÁLISE; COM PONTO E VÍRGULA"\r\n'
    + '41001010025P1;ECOLOGIA;UFSC;2022;"TÍTULO EM\r\nDUAS LINHAS"\r\n'
    + '33002010225P1;QUÍMICA;USP;2021;"O ""MÉTODO"" DE SÃO PAULO"\r\n'
    + '41001010030P3;DIREITO;;2023;SÓ PELO CÓDIGO\r\n'
    + '99999999999P9;OUTRO;UFSC;2024;SÓ PELA SIGLA;COLUNA A MAIS\r\n'
    + '\r\n'
)


def recurso(rid, arquivo, modificado='2025-11-24T17:29:24', formato='CSV', nome=None):
    return {'id': rid, 'name': nome or arquivo.upper(), 'format': formato, 'last_modified': modificado,
            'url': f'https://dadosabertos.capes.gov.br/dataset/x/resource/{rid}/download/{arquivo}'}


class Resposta:
    """Imita o suficiente de requests.Response para `baixar_e_filtrar` e `obter_pacote`."""

    def __init__(self, status=200, corpo=b'', json_=None, cabecalhos=None, falha_apos=None):
        self.status_code, self._json = status, json_
        self.headers = dict(cabecalhos or {})
        self.raw = io.BytesIO(corpo)
        if falha_apos is not None:
            original = self.raw.read

            def read(n=-1):
                if self.raw.tell() >= falha_apos:
                    raise ConnectionResetError('conexão cortada')
                return original(min(n, falha_apos - self.raw.tell()) if n and n > 0 else falha_apos - self.raw.tell())
            self.raw.read = read

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def raise_for_status(self):
        if self.status_code >= 400:
            raise OSError(f'HTTP {self.status_code}')

    def json(self):
        return self._json


class Sessao:
    def __init__(self, respostas):
        self.respostas, self.pedidos = list(respostas), []

    def get(self, url, **kw):
        self.pedidos.append(url)
        resposta = self.respostas.pop(0)
        return resposta(url, kw) if callable(resposta) else resposta


class SelecaoDeRecursos(unittest.TestCase):
    def test_escolhe_so_csv_bibliografico_de_artigo_anais_e_livro(self):
        pacote = {'resources': [
            recurso('a', 'br-capes-colsucup-producao-2017a2020-2023-11-30-bibliografica-artpe_parte1.csv'),
            recurso('b', 'br-capes-colsucup-producao-2021a2024-2025-12-01-bibliografica-artpe-p2.csv'),
            recurso('c', 'br-capes-colsucup-prod-autor-2021a2024-2025-12-01-bibliografica-artpe-2021.csv'),
            recurso('d', 'br-colsucup-prod-detalhe-bibliografica-2017a2020-2022-06-30-anais.csv'),
            recurso('e', 'br-capes-colsucup-producao-2021a2024-2025-12-01-bibliografica-livro.csv'),
            recurso('f', 'br-capes-colsucup-producao-2017a2020-2022-06-22-bibliografica-artjr.csv'),
            recurso('g', 'br-capes-colsucup-producao-2021a2024-2025-12-01-bibliografica-artpe-p1.xlsx', formato='XLSX'),
            recurso('h', 'br-capes-colsucup-producao-2021a2024-2025-12-01-tecnica-aptra.csv'),
            recurso('i', 'metadados_producao_intelectual_2021_2024.pdf', formato='PDF'),
        ]}
        self.assertEqual([r['id'] for r in c.recursos_do_pacote(pacote, c.BIBLIOGRAFICA)], ['a', 'b', 'c', 'd', 'e'])

    def test_catalogo_de_teses_pega_todos_os_anos(self):
        pacote = {'resources': [recurso('x', 'br-capes-btd-2017-2024-08-19.csv'), recurso('y', 'BR-CAPES-BTD-2024-2025-12-01.csv'),
                                recurso('z', 'br-capes-btd-2017-2024-08-19.xlsx', formato='XLSX')]}
        self.assertEqual([r['id'] for r in c.recursos_do_pacote(pacote, c.TESES)], ['x', 'y'])

    def test_nome_de_saida_vem_do_arquivo_de_origem(self):
        r = c.recursos_do_pacote({'resources': [recurso('a', 'BR-CAPES-BTD-2024-2025-12-01.csv')]}, c.TESES)[0]
        self.assertEqual(c.nome_de_saida('teses-2021a2024', r), 'teses-2021a2024/br-capes-btd-2024-2025-12-01.json.gz')

    def test_todos_os_conjuntos_tem_padrao_valido(self):
        self.assertEqual(len(c.CONJUNTOS), 8)
        for pacote, padrao in c.CONJUNTOS.values():
            self.assertTrue(pacote and padrao in (c.BIBLIOGRAFICA, c.TESES))


class Versao(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.pasta = Path(self.tmp.name)
        self.patch = mock.patch.object(c, 'PASTA_CAPES', self.pasta)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def test_baixa_so_quando_url_ou_data_mudam_ou_o_arquivo_sumiu(self):
        r = {'id': 'a', 'url': 'u1', 'modificado': 'm1'}
        estado = {'recursos': {'a': {'url': 'u1', 'modificado': 'm1', 'arquivo': 'x/a.json.gz'}}}
        self.assertTrue(c.precisa_baixar(estado, r))  # o arquivo não existe
        (self.pasta / 'x').mkdir()
        (self.pasta / 'x/a.json.gz').write_bytes(b'')
        self.assertFalse(c.precisa_baixar(estado, r))
        self.assertTrue(c.precisa_baixar(estado, r, forcar=True))
        self.assertTrue(c.precisa_baixar(estado, dict(r, modificado='m2')))
        self.assertTrue(c.precisa_baixar(estado, dict(r, url='u2')))
        self.assertTrue(c.precisa_baixar({'recursos': {}}, r))

    def test_ausentes_sao_so_do_mesmo_conjunto(self):
        estado = {'recursos': {'a': {'conjunto': 'p'}, 'b': {'conjunto': 'p'}, 'c': {'conjunto': 'q'}}}
        self.assertEqual(c.ausentes(estado, 'p', {'a'}), ['b'])


class LeituraDoCsv(unittest.TestCase):
    def test_codificacao(self):
        self.assertEqual(c.detectar_codificacao('PRODUÇÃO;ANÁLISE'.encode('latin-1') + b' ' * 8), 'latin-1')
        self.assertEqual(c.detectar_codificacao('PRODUÇÃO;ANÁLISE'.encode('utf-8') + b' ' * 8), 'utf-8')
        self.assertEqual(c.detectar_codificacao(b'\xef\xbb\xbfCD;NM' + b' ' * 8), 'utf-8-sig')
        self.assertEqual(c.detectar_codificacao(b'CD;NM;SG' + b' ' * 8), 'latin-1')
        # amostra cortada no meio de um caractere de dois bytes
        self.assertEqual(c.detectar_codificacao(('A' * 20 + 'Ç').encode('utf-8')[:-1]), 'latin-1')
        self.assertEqual(c.detectar_codificacao(('ÇÃO' + 'A' * 20 + 'Ç').encode('utf-8')[:-1]), 'utf-8')

    def test_filtra_a_ufsc_com_aspas_quebras_e_divergencias(self):
        bruto = CSV_EXEMPLO.encode('latin-1')
        cab, linhas, m = c.filtrar_ufsc(io.BytesIO(bruto))
        self.assertEqual(cab, ['CD_PROGRAMA_IES', 'NM_PROGRAMA_IES', 'SG_ENTIDADE_ENSINO', 'AN_BASE', 'NM_PRODUCAO'])
        self.assertEqual([l[-1] if len(l) == 5 else l[4] for l in linhas],
                         ['ANÁLISE; COM PONTO E VÍRGULA', 'TÍTULO EM\r\nDUAS LINHAS', 'SÓ PELO CÓDIGO', 'SÓ PELA SIGLA'])
        self.assertEqual((m['linhas'], m['ufsc'], m['so_pela_sigla'], m['so_pelo_codigo'], m['colunas_divergentes']), (5, 4, 1, 1, 1))
        self.assertEqual((m['bytes'], m['sha256'], m['codificacao']), (len(bruto), hashlib.sha256(bruto).hexdigest(), 'latin-1'))

    def test_aspas_duplas_dentro_do_campo(self):
        csv_aspas = CABECALHO + '41001010008P0;Q;UFSC;2021;"O ""MÉTODO"""\r\n'
        _, linhas, _ = c.filtrar_ufsc(io.BytesIO(csv_aspas.encode('latin-1')))
        self.assertEqual(linhas[0][4], 'O "MÉTODO"')

    def test_utf8_e_bom(self):
        bruto = b'\xef\xbb\xbf' + CSV_EXEMPLO.encode('utf-8')
        cab, linhas, m = c.filtrar_ufsc(io.BytesIO(bruto))
        self.assertEqual((cab[0], m['codificacao'], linhas[0][4]), ('CD_PROGRAMA_IES', 'utf-8-sig', 'ANÁLISE; COM PONTO E VÍRGULA'))

    def test_catalogo_de_teses_usa_cd_programa(self):
        csv_btd = 'AN_BASE;CD_PROGRAMA;SG_ENTIDADE_ENSINO;NM_PRODUCAO\n2022;41001010008P0;UFSC;T1\n2022;33002010225P1;USP;T2\n'
        _, linhas, m = c.filtrar_ufsc(io.BytesIO(csv_btd.encode('latin-1')))
        self.assertEqual(([l[3] for l in linhas], m['so_pela_sigla'], m['so_pelo_codigo']), (['T1'], 0, 0))

    def test_sem_coluna_de_instituicao_e_erro_de_formato(self):
        with self.assertRaises(c.FormatoInesperado):
            c.filtrar_ufsc(io.BytesIO(b'A;B\n1;2\n'))
        with self.assertRaises(c.FormatoInesperado):
            c.filtrar_ufsc(io.BytesIO(b''))


class Download(unittest.TestCase):
    def test_recomeca_em_5xx_e_em_fluxo_cortado(self):
        bruto = CSV_EXEMPLO.encode('latin-1')
        s = Sessao([Resposta(504), Resposta(corpo=bruto, falha_apos=40), Resposta(corpo=bruto, cabecalhos={'Content-Length': str(len(bruto))})])
        esperas = []
        _, linhas, m = c.baixar_e_filtrar(s, 'u', esperas=(1, 2, 3), dormir=esperas.append)
        self.assertEqual((len(linhas), m['bytes'], len(s.pedidos), esperas), (4, len(bruto), 3, [1, 2]))

    def test_esperas_crescem_e_dao_o_numero_de_tentativas(self):
        s, esperas = Sessao([Resposta(503) for _ in range(c.TENTATIVAS)]), []
        with self.assertRaisesRegex(RuntimeError, 'HTTP 503'):
            c.baixar_e_filtrar(s, 'u', dormir=esperas.append)
        self.assertEqual((len(s.pedidos), esperas), (c.TENTATIVAS, list(c.ESPERAS)))
        self.assertEqual(sorted(c.ESPERAS), list(c.ESPERAS))

    def test_tamanho_menor_que_o_anunciado_conta_como_corte(self):
        bruto = CSV_EXEMPLO.encode('latin-1')
        s = Sessao([Resposta(corpo=bruto, cabecalhos={'Content-Length': str(len(bruto) + 10)}) for _ in range(2)])
        with self.assertRaisesRegex(RuntimeError, 'fluxo cortado'):
            c.baixar_e_filtrar(s, 'u', esperas=(0,), dormir=lambda _: None)

    def test_lista_do_pacote_tenta_de_novo_quando_a_api_nao_responde(self):
        def demora(url, kw):
            raise TimeoutError('Read timed out. (read timeout=120)')
        ok = Resposta(json_={'success': True, 'result': {'resources': []}})
        s, esperas = Sessao([demora, ok]), []
        self.assertEqual(c.obter_pacote(s, 'p', esperas=(1, 2), dormir=esperas.append), {'resources': []})
        self.assertEqual(esperas, [1])
        with self.assertRaisesRegex(RuntimeError, 'recusou'):
            c.obter_pacote(Sessao([Resposta(json_={'success': False})]), 'p', esperas=())

    def test_formato_inesperado_nao_e_repetido(self):
        s = Sessao([Resposta(corpo=b'A;B\n1;2\n')])
        with self.assertRaises(c.FormatoInesperado):
            c.baixar_e_filtrar(s, 'u', esperas=(0,), dormir=lambda _: None)
        self.assertEqual(len(s.pedidos), 1)


class Gravacao(unittest.TestCase):
    def test_mesma_origem_gera_os_mesmos_bytes(self):
        with tempfile.TemporaryDirectory() as tmp:
            r = {'id': 'a', 'nome': 'N', 'url': 'u', 'modificado': 'm'}
            m = {'sha256': 'f' * 64, 'bytes': 10, 'codificacao': 'latin-1', 'linhas': 3}
            a, b = Path(tmp, 'a.json.gz'), Path(tmp, 'b.json.gz')
            for caminho in (a, b):
                c.gravar_recorte(caminho, 'p', 'pacote', r, ['X'], [['1'], ['2']], m)
            self.assertEqual(a.read_bytes(), b.read_bytes())
            dados = c.ler_recorte(a)
            self.assertEqual((dados['colunas'], dados['linhas'], dados['fonte']['sha256'], dados['filtro']['linhas_no_arquivo']),
                             (['X'], [['1'], ['2']], 'f' * 64, 3))
            self.assertFalse(list(Path(tmp).glob('*.parcial')))


class ColetaDePontaAPonta(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        pasta = Path(self.tmp.name)
        self.patches = [mock.patch.object(c, 'PASTA_CAPES', pasta), mock.patch.object(c, 'ARQ_ESTADO', pasta / 'estado.json')]
        for p in self.patches:
            p.start()
        self.pasta = pasta
        self.bruto = CSV_EXEMPLO.encode('latin-1')

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def pacote(self, *recursos):
        return Resposta(json_={'success': True, 'result': {'resources': list(recursos)}})

    def test_baixa_pula_sem_mudanca_e_remove_o_que_saiu_do_portal(self):
        v1 = recurso('r1', 'br-capes-btd-2022-2025-03-31.csv', modificado='m1')
        s = Sessao([self.pacote(v1), Resposta(corpo=self.bruto)])
        baixados, removidos, falhas = c.coletar(['teses-2021a2024'], s=s)
        self.assertEqual((baixados, removidos, falhas), (['teses-2021a2024/br-capes-btd-2022-2025-03-31.json.gz'], [], []))
        estado = json.loads((self.pasta / 'estado.json').read_text(encoding='utf-8'))
        self.assertEqual((estado['recursos']['r1']['ufsc'], estado['recursos']['r1']['sha256']), (4, hashlib.sha256(self.bruto).hexdigest()))
        with gzip.open(self.pasta / baixados[0], 'rt', encoding='utf-8') as f:
            self.assertEqual(len(json.load(f)['linhas']), 4)

        # Sem mudança no portal: só a leitura do pacote, nenhum download.
        s = Sessao([self.pacote(v1)])
        self.assertEqual(c.coletar(['teses-2021a2024'], s=s), ([], [], []))
        self.assertEqual(len(s.pedidos), 1)

        # Versão nova com outro recurso: a nova entra, a antiga sai.
        v2 = recurso('r2', 'br-capes-btd-2022-2026-03-31.csv', modificado='m2')
        s = Sessao([self.pacote(v2), Resposta(corpo=self.bruto)])
        baixados, removidos, _ = c.coletar(['teses-2021a2024'], s=s)
        self.assertEqual((baixados, removidos), (['teses-2021a2024/br-capes-btd-2022-2026-03-31.json.gz'], ['teses-2021a2024/br-capes-btd-2022-2025-03-31.json.gz']))
        self.assertEqual(sorted(p.name for p in (self.pasta / 'teses-2021a2024').iterdir()), ['br-capes-btd-2022-2026-03-31.json.gz'])

    def test_falha_ao_ler_o_pacote_nao_remove_nada(self):
        v1 = recurso('r1', 'br-capes-btd-2022-2025-03-31.csv')
        c.coletar(['teses-2021a2024'], s=Sessao([self.pacote(v1), Resposta(corpo=self.bruto)]))
        s = Sessao([Resposta(503) for _ in range(c.TENTATIVAS)])
        with mock.patch.object(c.time, 'sleep') as dormiu:
            _, removidos, falhas = c.coletar(['teses-2021a2024'], s=s)
        self.assertEqual((removidos, len(falhas), len(s.pedidos), dormiu.call_count), ([], 1, c.TENTATIVAS, c.TENTATIVAS - 1))
        self.assertTrue((self.pasta / 'teses-2021a2024/br-capes-btd-2022-2025-03-31.json.gz').exists())

    def test_segunda_passada_recupera_o_que_falhou_no_meio(self):
        r1 = recurso('r1', 'br-capes-btd-2019-2025-04-29.csv')
        r2 = recurso('r2', 'br-capes-btd-2020-2024-08-19.csv')
        quedas = [Resposta(503) for _ in range(c.TENTATIVAS)]
        s = Sessao([self.pacote(r1, r2), *quedas, Resposta(corpo=self.bruto), Resposta(corpo=self.bruto)])
        with mock.patch.object(c.time, 'sleep') as dormiu:
            baixados, _, falhas = c.coletar(['teses-2017a2020'], s=s)
        self.assertEqual(falhas, [])
        # O 2020 entra na primeira passada, o 2019 só na segunda, depois da pausa.
        self.assertEqual(baixados, ['teses-2017a2020/br-capes-btd-2020-2024-08-19.json.gz',
                                    'teses-2017a2020/br-capes-btd-2019-2025-04-29.json.gz'])
        self.assertEqual(dormiu.call_args_list[-1], mock.call(c.PAUSA_SEGUNDA_PASSADA))
        estado = json.loads((self.pasta / 'estado.json').read_text(encoding='utf-8'))
        self.assertEqual(sorted(estado['recursos']), ['r1', 'r2'])

    def test_falha_nas_duas_passadas_fica_fora_do_estado(self):
        r1 = recurso('r1', 'br-capes-btd-2019-2025-04-29.csv')
        s = Sessao([self.pacote(r1), *[Resposta(503) for _ in range(2 * c.TENTATIVAS)]])
        with mock.patch.object(c.time, 'sleep'):
            baixados, _, falhas = c.coletar(['teses-2017a2020'], s=s)
        self.assertEqual((baixados, len(falhas), len(s.pedidos)), ([], 1, 1 + 2 * c.TENTATIVAS))
        self.assertIn('HTTP 503', falhas[0][1])
        self.assertEqual(json.loads((self.pasta / 'estado.json').read_text(encoding='utf-8'))['recursos'], {})

    def test_formato_inesperado_nao_vai_para_a_segunda_passada(self):
        r1 = recurso('r1', 'br-capes-btd-2019-2025-04-29.csv')
        s = Sessao([self.pacote(r1), Resposta(corpo=b'A;B\n1;2\n')])
        with mock.patch.object(c.time, 'sleep') as dormiu:
            _, _, falhas = c.coletar(['teses-2017a2020'], s=s)
        self.assertEqual((len(falhas), len(s.pedidos), dormiu.call_count), (1, 2, 0))

    def test_prazo_esgotado_nao_comeca_download(self):
        r1 = recurso('r1', 'br-capes-btd-2019-2025-04-29.csv')
        s = Sessao([self.pacote(r1)])
        baixados, _, falhas = c.coletar(['teses-2017a2020'], s=s, prazo=0)
        self.assertEqual((baixados, len(s.pedidos)), ([], 1))
        self.assertIn('prazo', falhas[0][1])
        self.assertEqual(json.loads((self.pasta / 'estado.json').read_text(encoding='utf-8'))['recursos'], {})

    def test_listar_nao_baixa_nem_grava(self):
        v1 = recurso('r1', 'br-capes-btd-2022-2025-03-31.csv')
        s = Sessao([self.pacote(v1)])
        self.assertEqual(c.coletar(['teses-2021a2024'], listar=True, s=s), ([], [], []))
        self.assertFalse((self.pasta / 'estado.json').exists())


class CicloNovo(unittest.TestCase):
    ATUAIS = [{'name': '2021-a-2024-producao-intelectual-de-pos', 'title': '[2021 a 2024] Produção Intelectual'},
              {'name': '2017-2020-catalogo-de-teses-e-dissertacoes-da-capes', 'title': '[2017 a 2020] Catálogo de Teses e Dissertações'},
              {'name': '2023-a-2025-contratos', 'title': '[2023 a 2025] Contratos realizados pela CAPES'}]

    def lista(self, *extras, count=None):
        r = [*self.ATUAIS, *extras]
        return Sessao([Resposta(json_={'success': True, 'result': {'count': count or len(r), 'results': r}})])

    def test_so_producao_e_teses_de_ano_posterior(self):
        self.assertEqual(c.ciclos_novos(self.lista()), [])
        producao = {'name': '2025-producao-intelectual', 'title': '[2025] Produção Intelectual'}
        # Nome antigo com título novo também conta: a CAPES já fez isso com os discentes.
        teses = {'name': 'catalogo-de-teses', 'title': '[2025 a 2028] Catálogo de Teses e Dissertações'}
        novos = c.ciclos_novos(self.lista(producao, teses))
        self.assertEqual([n.split('(')[-1] for n in novos], ['2025-producao-intelectual)', 'catalogo-de-teses)'])

    def test_cada_familia_tem_o_seu_ultimo_ano(self):
        titulos = ['Produção Intelectual de Programas', 'Autor da Produção Intelectual', 'Catálogo de Teses e Dissertações',
                   'Detalhes da Produção Intelectual Bibliográfica', 'Detalhes da Produção Intelectual Técnica']
        pacotes = [{'name': f'p{i}', 'title': f'[2025 a 2028] {t}'} for i, t in enumerate(titulos)]
        achados = lambda: [n[-3:-1] for n in c.ciclos_novos(self.lista(*pacotes))]
        self.assertEqual(achados(), ['p0', 'p1', 'p2', 'p3'])
        # Cadastrada a produção, os outros continuam avisando.
        with mock.patch.dict(c.CONJUNTOS, {'producao-2025a2028': ('p0', '')}):
            self.assertEqual(achados(), ['p1', 'p2', 'p3'])

    def test_lista_incompleta_nao_passa_por_nada_novo(self):
        with self.assertRaises(RuntimeError):
            c.ciclos_novos(self.lista(count=1500))

    def test_ciclo_novo_faz_a_execucao_falhar_e_somente_nao_procura(self):
        with mock.patch.object(c, 'coletar', side_effect=lambda *a, **k: ([], [], [])), mock.patch.object(c, 'sessao'):
            with mock.patch.object(c, 'ciclos_novos', return_value=['X']) as procura:
                self.assertEqual((c.main([]), procura.call_count), (1, 1))
                self.assertEqual((c.main(['--somente', 'teses-2021a2024']), procura.call_count), (0, 1))
            with mock.patch.object(c, 'ciclos_novos', return_value=[]):
                self.assertEqual(c.main([]), 0)


if __name__ == '__main__':
    unittest.main()
