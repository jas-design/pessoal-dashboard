"""Bounded, offline document readers. Output is evidence, never financial facts."""
import csv
import hashlib
import io
import json
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path
from xml.etree import ElementTree

MAX_FILE = 8 * 1024 * 1024
MAX_TEXT = 900_000
MAX_CELLS = 100_000
MAX_ROWS = 50_000
MAX_COLUMNS = 1024
MAX_SHEETS = 100


SAFE_ERRORS = frozenset({
    'file_size_limit', 'content_limit', 'expanded_size_limit', 'invalid_xlsx',
    'macros_not_supported', 'sheet_limit', 'sheet_dimensions_limit',
    'invalid_xls', 'invalid_csv', 'invalid_pdf', 'page_limit',
    'unsupported_kind', 'no_content', 'extraction_timeout', 'extraction_failed',
})


def safe_error_code(error):
    if isinstance(error, subprocess.TimeoutExpired):
        return 'extraction_timeout'
    # Only exact, known messages can leave the parser; never stringify arbitrary errors.
    if type(error) is ValueError and len(error.args) == 1:
        value = error.args[0]
        if isinstance(value, str) and value in SAFE_ERRORS:
            return value
    return 'extraction_failed'


def pdf_layout_rows(bbox_xml):
    if len(bbox_xml) > 6_000_000:
        raise ValueError('content_limit')
    if re.search(br'<!ENTITY', bbox_xml, re.IGNORECASE):
        raise ValueError('invalid_pdf')
    root = ElementTree.fromstring(bbox_xml)
    pages = root.findall('.//{*}page')
    if not 1 <= len(pages) <= 30:
        raise ValueError('page_limit')
    amount = re.compile(r'^(?:R\$ )?\(?-?(?:\d{1,3}(?:\.\d{3})+|\d+),\d{2}\)?$')
    rows = []
    for page_number, page in enumerate(pages, 1):
        segments = []
        for line in page.findall('.//{*}line'):
            words = [(float(w.attrib['xMin']), w.text or '') for w in line.findall('{*}word')]
            words.sort()
            content = ' '.join(text for _, text in words).strip()
            if not content:
                continue
            box = [round(float(line.attrib[key]), 2) for key in ('xMin','yMin','xMax','yMax')]
            # Poppler can place glyph edges a fraction of a point outside the media box.
            if (not all(-0.5 <= value <= 20_000 for value in box) or box[2] <= 0 or box[3] <= 0
                    or box[0] >= box[2] or box[1] >= box[3]):
                raise ValueError('invalid_pdf')
            segments.append({'box':box,'text':content})
        segments.sort(key=lambda item:(item['box'][1],item['box'][0]))
        groups = []
        for segment in segments:
            if groups and abs(segment['box'][1]-groups[-1][0]['box'][1]) <= 1.5:
                groups[-1].append(segment)
            else:
                groups.append([segment])
        for group in groups:
            group.sort(key=lambda item:item['box'][0])
            # Only pair visually aligned, disjoint label/value boxes. Retain other columns for review.
            paired = (len(group) == 2 and group[0]['box'][2] < group[1]['box'][0]
                      and group[0]['box'][1] < group[1]['box'][3] and group[1]['box'][1] < group[0]['box'][3]
                      and re.search(r'[^\W\d_]',group[0]['text']) and not amount.fullmatch(group[0]['text'])
                      and amount.fullmatch(group[1]['text']))
            rows.append({'page':page_number,'segments':group,
                         'aligned_text':' '.join(item['text'] for item in group) if paired else None})
            if len(rows) > MAX_ROWS:
                raise ValueError('content_limit')
    return rows


def tax_layout_evidence(rows):
    labels = {
        'total do imposto devido': 'income_tax_due',
        'imposto retido na fonte do titular': 'tax_withheld',
        'saldo imposto a pagar': 'income_tax_balance_due',
        'imposto a restituir': 'tax_refund',
        'total de rendimentos tributáveis': 'taxable_income',
    }
    context = {'reason':'unverified_tax_summary','facts':[]}
    headings = set()
    currency_refs = []
    summary_rows = []
    for index, row in enumerate(rows, 1):
        segments = row['segments']
        joined = ' '.join(segment['text'] for segment in segments)
        if re.search(r'imposto sobre a renda\s*-\s*pessoa física|declaração de ajuste anual',joined,re.I):
            headings.add('declaration' if re.search(r'declaração de ajuste anual',joined,re.I) else 'tax')
        if any(segment['text'].casefold() in ('(valores em reais)','valores em reais') for segment in segments):
            currency_refs.append({'page':row['page'],'line':index,'label':'Valores em Reais'})
        if any(segment['text'].casefold() == 'resumo' for segment in segments):
            summary_rows.append((index,row['page']))
    if len(summary_rows) != 1 or headings != {'tax','declaration'} or not currency_refs:
        return context
    summary_index, summary_page = summary_rows[0]
    summary_header = ' '.join(segment['text'] for row in rows[:summary_index]
                              if row['page'] == summary_page for segment in row['segments'])
    years = set(re.findall(r'ano[- ]calendário\s*:?\s*(20\d{2})',summary_header,re.I))
    exercises = set(re.findall(r'exercício\s*:?\s*(20\d{2})',summary_header,re.I))
    if len(years) != 1 or len(exercises) != 1:
        return context
    year = int(next(iter(years)))
    if exercises != {str(year + 1)}:
        return context
    found = {}
    for index, row in enumerate(rows[summary_index:], summary_index + 1):
        if row['page'] != summary_page:
            break
        if not row['aligned_text']:
            continue
        label, value = row['segments']
        metric = labels.get(label['text'].casefold())
        if not metric or not re.fullmatch(r'(?:\d{1,3}(?:\.\d{3})+|\d{1,16}),\d{2}', value['text']):
            continue
        found.setdefault(metric, []).append({
            'metric':metric,'source_label':label['text'],'source_decimal':value['text'],
            'page':summary_page,'line':index,'boxes':[label['box'],value['box']],
        })
    facts = [matches[0] for matches in found.values() if len(matches) == 1]
    if not facts:
        return context
    return {'year':year,'exercise':year+1,'currency':'BRL','currency_reference':currency_refs[0],'facts':facts}


def extract(data, kind):
    if not 0 < len(data) <= MAX_FILE:
        raise ValueError('file_size_limit')
    lines, count, length = [], 0, 0
    def add(location, value):
        nonlocal count, length
        if value is None or value == '':
            return
        count += 1
        if kind == 'xlsx':
            line = json.dumps([*location, value], ensure_ascii=False, default=str, separators=(',', ':'))
            length += len(line.encode('utf-16-le')) // 2 + bool(lines)
        else:
            line = json.dumps({'at': location, 'value': value}, ensure_ascii=False, default=str)
            length += len(line) + 1
        if count > MAX_CELLS or length > MAX_TEXT:
            raise ValueError('content_limit')
        lines.append(line)
    metadata = {'kind': kind, 'version': '13c-v1', 'sha256': hashlib.sha256(data).hexdigest()}
    if kind == 'xlsx':
        import openpyxl
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 2000 or sum(e.file_size for e in entries) > 64 * 1024 * 1024:
                raise ValueError('expanded_size_limit')
            if 'xl/workbook.xml' not in archive.namelist():
                raise ValueError('invalid_xlsx')
            if any('vbaproject' in e.filename.lower() for e in entries):
                raise ValueError('macros_not_supported')
        # Read expressions as evidence, without evaluating or silently dropping uncached formulas.
        book = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=False, keep_links=False)
        try:
            if len(book.worksheets) > MAX_SHEETS:
                raise ValueError('sheet_limit')
            metadata['sheets'] = book.sheetnames
            metadata['text_format'] = 'xlsx-cell-array-v1'
            metadata['formula_policy'] = 'expressions_only_not_calculated'
            for sheet_index, sheet in enumerate(book):
                if (sheet.max_row or 0) > MAX_ROWS or (sheet.max_column or 0) > MAX_COLUMNS:
                    raise ValueError('sheet_dimensions_limit')
                # Dimension hints can omit populated cells. Enforce limits during the scan too.
                sheet.reset_dimensions()
                for row_number, row in enumerate(sheet.iter_rows(), 1):
                    if row_number > MAX_ROWS or len(row) > MAX_COLUMNS:
                        raise ValueError('sheet_dimensions_limit')
                    for cell in row:
                        if cell.value is not None:
                            add((sheet_index, cell.coordinate, cell.data_type), cell.value)
        finally:
            book.close()
    elif kind == 'xls':
        import xlrd
        from openpyxl.utils import get_column_letter
        if not data.startswith(bytes.fromhex('d0cf11e0a1b11ae1')):
            raise ValueError('invalid_xls')
        book = xlrd.open_workbook(file_contents=data, on_demand=True, logfile=io.StringIO())
        try:
            if book.nsheets > MAX_SHEETS:
                raise ValueError('sheet_limit')
            metadata['sheets'] = book.sheet_names()
            metadata['formula_policy'] = 'cached_values_not_recalculated'
            for sheet in book.sheets():
                if sheet.nrows > MAX_ROWS or sheet.ncols > MAX_COLUMNS:
                    raise ValueError('sheet_dimensions_limit')
                for r in range(sheet.nrows):
                    for c in range(sheet.ncols):
                        cell = sheet.cell(r,c)
                        value = cell.value
                        if cell.ctype == xlrd.XL_CELL_DATE:
                            value = xlrd.xldate_as_datetime(value, book.datemode).isoformat()
                        add({'sheet':sheet.name,'cell':f'{get_column_letter(c+1)}{r+1}','type':cell.ctype},value)
                book.unload_sheet(sheet.name)
        finally:
            book.release_resources()
    elif kind == 'csv':
        encoding = 'utf-8-sig'
        if data.startswith((b'\xff\xfe',b'\xfe\xff')):
            encoding = 'utf-16'
        try:
            text = data.decode(encoding)
        except UnicodeDecodeError:
            encoding = 'cp1252'
            text = data.decode(encoding)
        if '\x00' in text:
            raise ValueError('invalid_csv')
        try:
            dialect = csv.Sniffer().sniff(text[:8192], delimiters=',;\t|')
        except csv.Error:
            dialect = csv.excel
        metadata.update(encoding=encoding, delimiter=dialect.delimiter)
        for r,row in enumerate(csv.reader(io.StringIO(text,newline=''),dialect,strict=True),1):
            if r > MAX_ROWS or len(row) > MAX_COLUMNS:
                raise ValueError('sheet_dimensions_limit')
            for c,value in enumerate(row,1):
                add({'record':r,'column':c},value)
    elif kind in ('pdf-layout','tax-layout'):
        if not data.startswith(b'%PDF-'):
            raise ValueError('invalid_pdf')
        with tempfile.TemporaryDirectory() as tmp:
            source, layout = Path(tmp)/'source.pdf', Path(tmp)/'layout.xml'
            source.write_bytes(data)
            # Read one extra page so documents outside the pilot limit are rejected, never truncated.
            subprocess.run(['pdftotext','-f','1','-l','31','-bbox-layout',str(source),str(layout)],
                           stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=30,check=True)
            if layout.stat().st_size > 6_000_000:
                raise ValueError('content_limit')
            rows = pdf_layout_rows(layout.read_bytes())
        if kind == 'tax-layout':
            metadata.update(text_format='pdf-positioned-tax-v1', review_required=True)
            return {'text':'','metadata':metadata,'tax_evidence':tax_layout_evidence(rows),'financial_facts_created':0}
        for row_number,row in enumerate(rows,1):
            add({'page':row['page'],'line':row_number},row)
        metadata.update(text_format='pdf-positioned-rows-v1', review_required=True)
    elif kind == 'ocr':
        if not data.startswith(b'%PDF-'):
            raise ValueError('invalid_pdf')
        with tempfile.TemporaryDirectory() as tmp:
            source = Path(tmp)/'source.pdf'
            source.write_bytes(data)
            info = subprocess.run(['pdfinfo',str(source)],capture_output=True,timeout=10,check=True).stdout.decode()
            pages = next(int(line.split(':')[1]) for line in info.splitlines() if line.startswith('Pages:'))
            if not 1 <= pages <= 30:
                raise ValueError('page_limit')
            metadata.update(pages=pages, language='por+eng', review_required=True)
            confidences = []
            for page in range(1,pages+1):
                prefix = str(Path(tmp)/'page')
                subprocess.run(['pdftoppm','-f',str(page),'-l',str(page),'-scale-to','2400','-singlefile','-png',str(source),prefix],capture_output=True,timeout=20,check=True)
                result = subprocess.run(['tesseract',prefix+'.png','stdout','-l','por+eng','tsv'],capture_output=True,timeout=30,check=True)
                words = list(csv.DictReader(io.StringIO(result.stdout.decode()),delimiter='\t',quoting=csv.QUOTE_NONE))
                for word in words:
                    if word.get('text','').strip():
                        confidence = float(word['conf'])
                        confidences.append(confidence)
                        add({'page':page,'block':word['block_num'],'line':word['line_num'],'word':word['word_num'],'confidence':confidence},word['text'])
                Path(prefix+'.png').unlink()
            metadata['mean_word_confidence'] = round(sum(confidences)/len(confidences),2) if confidences else None
    else:
        raise ValueError('unsupported_kind')
    text = '\n'.join(lines)
    if not text:
        raise ValueError('no_content')
    metadata['items'] = count
    return {'text': text, 'metadata': metadata, 'financial_facts_created':0}


if __name__ == '__main__':
    import sys
    try:
        result = extract(Path(sys.argv[2]).read_bytes(),sys.argv[1])
        Path(sys.argv[3]).write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8')
    except Exception as error:
        # Only a fixed code is written; stderr and document text remain private.
        Path(sys.argv[3]).write_text(json.dumps({'error': safe_error_code(error)}),encoding='utf-8')
        sys.exit(2)
