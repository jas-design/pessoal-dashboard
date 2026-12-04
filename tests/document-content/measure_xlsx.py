"""Measure a local XLSX without printing evidence text or contacting external services."""
import hashlib
import io
import json
import sys
import tracemalloc
import zipfile
from pathlib import Path

from openpyxl import load_workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'workers/document-content'))
from extract import MAX_CELLS, MAX_COLUMNS, MAX_FILE, MAX_ROWS, MAX_SHEETS, MAX_TEXT, extract, safe_error_code


def measure(path):
    with path.open('rb') as source:
        data = source.read(MAX_FILE + 1)
    if not 0 < len(data) <= MAX_FILE:
        raise ValueError('file_size_limit')
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        expanded = sum(entry.file_size for entry in entries)
        if len(entries) > 2000 or expanded > 64 * 1024 * 1024:
            raise ValueError('expanded_size_limit')
        if any('vbaproject' in entry.filename.lower() for entry in entries):
            raise ValueError('macros_not_supported')

    items = legacy_chars = max_rows = max_columns = compact_units = 0
    first_limit = None
    expected = hashlib.sha256()
    book = load_workbook(io.BytesIO(data), read_only=True, data_only=False, keep_links=False)
    try:
        if len(book.sheetnames) > MAX_SHEETS:
            raise ValueError('sheet_limit')
        sheets = book.sheetnames
        for index, sheet in enumerate(book):
            if (sheet.max_row or 0) > MAX_ROWS or (sheet.max_column or 0) > MAX_COLUMNS:
                raise ValueError('sheet_dimensions_limit')
            sheet.reset_dimensions()
            for row_number, row in enumerate(sheet.iter_rows(), 1):
                if row_number > MAX_ROWS or len(row) > MAX_COLUMNS:
                    raise ValueError('sheet_dimensions_limit')
                max_rows = max(max_rows, row_number)
                max_columns = max(max_columns, len(row))
                for cell in row:
                    if cell.value is None or cell.value == '':
                        continue
                    items += 1
                    record = {'at': {'sheet': sheet.title, 'cell': cell.coordinate,
                                     'type': cell.data_type}, 'value': cell.value}
                    legacy_chars += len(json.dumps(record, ensure_ascii=False, default=str)) + 1
                    if first_limit is None and (legacy_chars > MAX_TEXT or items > MAX_CELLS):
                        first_limit = {'text': legacy_chars > MAX_TEXT, 'cells': items > MAX_CELLS,
                                       'item': items, 'legacy_chars': legacy_chars}
                    if items > MAX_CELLS:
                        break
                    if items > 1:
                        expected.update(b'\n')
                    line = json.dumps([index, cell.coordinate, cell.data_type, cell.value],
                                      ensure_ascii=False, default=str, separators=(',', ':'))
                    compact_units += len(line.encode('utf-16-le')) // 2 + (items > 1)
                    expected.update(line.encode('utf-8'))
                if items > MAX_CELLS:
                    break
            if items > MAX_CELLS:
                break
    finally:
        book.close()

    metrics = {'file_bytes': len(data), 'expanded_bytes': expanded, 'sheets': len(sheets),
               'max_rows_seen': max_rows, 'max_columns_seen': max_columns, 'items_seen': items,
               'legacy_first_limit': first_limit, 'compact_utf16_units_seen': compact_units,
               'source_sha256': hashlib.sha256(data).hexdigest()}
    tracemalloc.start()
    try:
        result = extract(data, 'xlsx')
        _, peak = tracemalloc.get_traced_memory()
    except Exception as error:
        print(json.dumps({**metrics, 'extraction_error': safe_error_code(error)}))
        return False
    finally:
        tracemalloc.stop()

    text = result['text']
    metadata = result['metadata']
    intact = (hashlib.sha256(text.encode('utf-8')).digest() == expected.digest()
              and metadata['items'] == items and metadata['sheets'] == sheets
              and metadata['sha256'] == metrics['source_sha256']
              and result['financial_facts_created'] == 0)
    print(json.dumps({**metrics, 'utf16_units': len(text.encode('utf-16-le')) // 2,
                      'python_peak_bytes': peak, 'intact': intact}))
    return intact


if __name__ == '__main__':
    try:
        sys.exit(0 if measure(Path(sys.argv[1])) else 2)
    except Exception as error:
        print(json.dumps({'error': safe_error_code(error)}))
        sys.exit(2)
