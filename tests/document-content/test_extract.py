import io
import json
import shutil
import sys
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[2]/'workers/document-content'))
from extract import extract, MAX_FILE, pdf_layout_rows, tax_layout_evidence

OCR_TOOLS_AVAILABLE = all(shutil.which(command) for command in ('pdfinfo', 'pdftoppm', 'tesseract'))
OCR_TEST_FONT = Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf')

class ExtractionTests(unittest.TestCase):
    def test_tax_layout_requires_summary_period_currency_and_unique_pair(self):
        def row(page, *texts, aligned=False):
            return {'page':page,'aligned_text':' '.join(texts) if aligned else None,
                    'segments':[{'text':text,'box':[i*20,0,(i+1)*20-1,10]} for i,text in enumerate(texts)]}
        rows = [row(1,'IMPOSTO SOBRE A RENDA - PESSOA FÍSICA'),row(1,'(Valores em Reais)'),
                row(2,'DECLARAÇÃO DE AJUSTE ANUAL','ANO-CALENDÁRIO 2024','EXERCÍCIO 2025'),
                row(2,'Imposto a restituir','999,00',aligned=True),row(2,'RESUMO'),
                row(2,'Imposto a restituir','123,00',aligned=True),
                row(2,'Total do imposto devido','456,00','789,00')]
        self.assertEqual(tax_layout_evidence(rows)['facts'][0]['source_decimal'],'123,00')
        self.assertEqual(len(tax_layout_evidence(rows)['facts']),1)
        self.assertEqual(tax_layout_evidence(rows + [rows[5]])['facts'],[])
        self.assertEqual(tax_layout_evidence([row for i,row in enumerate(rows) if i != 1])['facts'],[])

    def test_positioned_pdf_pairs_only_unambiguous_same_page_segments(self):
        def line(x, y, end, text):
            return (f'<line xMin="{x}" yMin="{y}" xMax="{end}" yMax="{y+10}">'
                    f'<word xMin="{x}">{text}</word></line>')
        first_page = (
            line(300, 32, 340, '1.234,56') + line(10, 31, 155, 'Imposto devido')
            + line(10, 65, 155, 'Saldo imposto a pagar')
            + line(230, 65, 282, '250,00') + line(300, 65, 350, '300,00')
            + line(10, 100, 155, 'Imposto retido')
        )
        xml = ('<html xmlns="http://www.w3.org/1999/xhtml"><body><doc><page>'
               + first_page + '</page><page>' + line(300, 100, 340, '20,00')
               + '</page></doc></body></html>').encode()
        rows = pdf_layout_rows(xml)
        self.assertEqual([r['aligned_text'] for r in rows],
                         ['Imposto devido 1.234,56', None, None, None])
        self.assertEqual([r['page'] for r in rows], [1, 1, 1, 2])
        self.assertEqual(rows[0]['segments'][1]['box'], [300, 32, 340, 42])
        with patch('extract.subprocess.run', side_effect=lambda args, **kwargs: Path(args[-1]).write_bytes(xml)):
            result = extract(b'%PDF-1.7 diagnostic fixture', 'pdf-layout')
        self.assertEqual(result['financial_facts_created'], 0)
        self.assertEqual(result['metadata']['text_format'], 'pdf-positioned-rows-v1')
        self.assertTrue(result['metadata']['review_required'])
        self.assertEqual(len(result['text'].splitlines()), 4)

    def test_positioned_pdf_fails_closed_on_page_cap_and_entities(self):
        with self.assertRaisesRegex(ValueError, 'page_limit'):
            pdf_layout_rows(b'<doc>' + b'<page />' * 31 + b'</doc>')
        with self.assertRaisesRegex(ValueError, 'invalid_pdf'):
            pdf_layout_rows(b'<!DOCTYPE doc [<!ENTITY value "wrong">]><doc />')

    def test_positioned_pdf_preserves_fractional_page_edge_coordinates(self):
        xml = (b'<doc><page><line xMin="-0.31" yMin="-0.25" xMax="10" yMax="12">'
               b'<word xMin="0">Titulo</word></line></page></doc>')
        self.assertEqual(pdf_layout_rows(xml)[0]['segments'][0]['box'], [-0.31, -0.25, 10, 12])
        with self.assertRaisesRegex(ValueError, 'invalid_pdf'):
            pdf_layout_rows(xml.replace(b'-0.31', b'-1.00'))

    def test_xlsx_all_sheets_and_cell_references(self):
        from openpyxl import Workbook
        book=Workbook(); book.active.title='Receitas'; book.active['B24']=123.45
        book.create_sheet('Outro ano')['C7']='2024'
        data=io.BytesIO(); book.save(data)
        result=extract(data.getvalue(),'xlsx')
        self.assertIn('B24',result['text']); self.assertIn('C7',result['text'])
        self.assertEqual(result['metadata']['sheets'],['Receitas','Outro ano'])
        self.assertEqual(result['financial_facts_created'],0)
    def test_xlsx_formula_preserved_not_executed(self):
        from openpyxl import Workbook
        book=Workbook(); book.active['A1']='=1+2'; data=io.BytesIO(); book.save(data)
        result=extract(data.getvalue(),'xlsx')
        self.assertIn('=1+2',result['text']); self.assertIn('expressions_only',result['metadata']['formula_policy'])
    def test_xlsx_compact_evidence_preserves_cells_beyond_legacy_text_budget(self):
        from openpyxl import Workbook
        book = Workbook(write_only=True)
        title = 'Receitas e despesas mensais'
        sheet = book.create_sheet(title)
        values = [f'valor-{row}-🙂' for row in range(1, 12001)]
        for value in values:
            sheet.append([value])
        data = io.BytesIO()
        book.save(data)
        legacy_size = sum(len(json.dumps({
            'at': {'sheet': title, 'cell': f'A{row}', 'type': 's'}, 'value': value,
        }, ensure_ascii=False)) + 1 for row, value in enumerate(values, 1))
        self.assertGreater(legacy_size, 900_000)
        result = extract(data.getvalue(), 'xlsx')
        self.assertEqual(result['metadata']['text_format'], 'xlsx-cell-array-v1')
        self.assertEqual(result['metadata']['sheets'], [title])
        self.assertEqual(result['metadata']['items'], len(values))
        self.assertEqual(
            [json.loads(line) for line in result['text'].splitlines()],
            [[0, f'A{row}', 's', value] for row, value in enumerate(values, 1)],
        )
    def test_xlsx_retains_cell_budget(self):
        from openpyxl import Workbook
        book = Workbook()
        book.active.append(['a', 'b'])
        data = io.BytesIO()
        book.save(data)
        with patch('extract.MAX_CELLS', 1):
            with self.assertRaisesRegex(ValueError, 'content_limit'):
                extract(data.getvalue(), 'xlsx')
    def test_xls_multiple_sheets(self):
        import xlwt
        book=xlwt.Workbook(); book.add_sheet('2025').write(2,3,42); book.add_sheet('2026').write(0,0,'Olá')
        data=io.BytesIO(); book.save(data)
        result=extract(data.getvalue(),'xls')
        self.assertIn('D3',result['text']); self.assertIn('Olá',result['text'])
    def test_csv_delimiter_quotes_and_multiline(self):
        result=extract('nome;valor\n"A;B";"1.234,56"\n"duas\nlinhas";7\n'.encode(),'csv')
        rows=[json.loads(x) for x in result['text'].splitlines()]
        self.assertEqual(rows[2]['value'],'A;B'); self.assertEqual(rows[4]['value'],'duas\nlinhas')
        self.assertEqual(rows[4]['at']['record'],3)
    def test_csv_utf16(self):
        self.assertIn('Olá',extract('nome,valor\nOlá,2'.encode('utf-16'),'csv')['text'])
    def test_csv_cp1252(self):
        self.assertEqual(extract('ação;2'.encode('cp1252'),'csv')['metadata']['encoding'],'cp1252')
    def test_csv_formula_is_literal(self):
        self.assertIn('=SUM(A1:A2)',extract(b'=SUM(A1:A2)','csv')['text'])
    def test_invalid_signature(self):
        for kind in ('xlsx','xls','ocr'):
            with self.assertRaises(Exception): extract(b'not a workbook',kind)
    def test_size_limit(self):
        for data in (b'',b'a'*(MAX_FILE+1)):
            with self.assertRaisesRegex(ValueError,'file_size_limit'): extract(data,'csv')
    def test_no_silent_truncation(self):
        with patch('extract.MAX_TEXT',20):
            with self.assertRaisesRegex(ValueError,'content_limit'): extract(b'long content,more content','csv')
    def test_macro_rejected(self):
        data=io.BytesIO()
        with zipfile.ZipFile(data,'w') as z:
            z.writestr('xl/workbook.xml','x'); z.writestr('xl/vbaProject.bin','x')
        with self.assertRaisesRegex(ValueError,'macros_not_supported'): extract(data.getvalue(),'xlsx')
    @unittest.skipUnless(OCR_TOOLS_AVAILABLE and OCR_TEST_FONT.exists(), 'OCR system tools are not installed')
    def test_ocr_actual_scanned_pdf(self):
        from PIL import Image,ImageDraw,ImageFont
        import subprocess
        image=Image.new('RGB',(1400,500),'white'); draw=ImageDraw.Draw(image)
        font=ImageFont.truetype(str(OCR_TEST_FONT),48)
        draw.text((60,120),'INVOICE TEST 2026 TOTAL 1234',font=font,fill='black')
        data=io.BytesIO(); image.save(data,format='PDF',resolution=150)
        original=subprocess.run
        def run(args,**kwargs):
            # Local runtime has English only; production image installs Portuguese too.
            return original(['eng' if x=='por+eng' else x for x in args],**kwargs)
        with patch('extract.subprocess.run',side_effect=run): result=extract(data.getvalue(),'ocr')
        self.assertIn('INVOICE',result['text']); self.assertEqual(result['metadata']['pages'],1)
        self.assertTrue(result['metadata']['review_required'])
        self.assertGreater(result['metadata']['mean_word_confidence'],50)



class SafeErrorTests(unittest.TestCase):
    def test_only_allowlisted_errors_leave_parser(self):
        from extract import safe_error_code
        import subprocess
        self.assertEqual(safe_error_code(ValueError('content_limit')), 'content_limit')
        self.assertEqual(safe_error_code(ValueError('PRIVATE DOCUMENT')), 'extraction_failed')
        self.assertEqual(safe_error_code(ValueError({'private': 'data'})), 'extraction_failed')
        self.assertEqual(safe_error_code(RuntimeError('content_limit')), 'extraction_failed')
        self.assertEqual(safe_error_code(subprocess.TimeoutExpired('PRIVATE', 30)), 'extraction_timeout')

if __name__=='__main__': unittest.main()
