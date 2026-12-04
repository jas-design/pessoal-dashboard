"""Inspect an XLSX container locally without printing workbook or sheet contents."""

import json
import sys
from pathlib import Path
from xml.etree import ElementTree
from zipfile import BadZipFile, ZipFile


def inspect(path):
    if path.stat().st_size > 25 * 1024 * 1024:
        return {"status": "file_size_limit"}

    with path.open("rb") as source:
        prefix = source.read(512)
        if prefix.startswith(bytes.fromhex("d0cf11e0a1b11ae1")):
            source.seek(0)
            encrypted = "EncryptedPackage".encode("utf-16-le") in source.read()
            return {"status": "encrypted_ooxml" if encrypted else "legacy_ole_container"}

    text_start = prefix.decode("utf-8-sig", errors="replace").lstrip().lower()
    if text_start.startswith(("<!doctype html", "<html", "<head", "<body")):
        return {"status": "html_response"}
    if text_start.startswith(("{", "[")):
        return {"status": "json_response"}
    if not prefix.startswith(b"PK\x03\x04"):
        return {"status": "invalid_signature"}

    try:
        with ZipFile(path) as archive:
            entries = archive.infolist()
            if len(entries) > 2000 or sum(entry.file_size for entry in entries) > 64 * 1024 * 1024:
                return {"status": "expanded_size_limit"}
            if any(entry.flag_bits & 1 for entry in entries):
                return {"status": "encrypted_zip"}
            if archive.testzip() is not None:
                return {"status": "invalid_zip_crc"}
            required = {"[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels"}
            names = set(archive.namelist())
            if not required <= names or len(names) != len(entries):
                return {"status": "invalid_ooxml_package"}
            workbook_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"
            content_types = ElementTree.fromstring(archive.read("[Content_Types].xml"))
            if path.suffix.lower() != ".xlsx" or not any(
                part.get("PartName") == "/xl/workbook.xml" and part.get("ContentType") == workbook_type
                for part in content_types
            ):
                return {"status": "extension_content_mismatch"}
            sheets = [name for name in names if name.startswith("xl/worksheets/") and name.endswith(".xml")]
            if not sheets:
                return {"status": "no_worksheets"}
            workbook = ElementTree.fromstring(archive.read("xl/workbook.xml"))
            protected_sheets = sum(
                ElementTree.fromstring(archive.read(name)).find("{*}sheetProtection") is not None
                for name in sheets
            )
            return {"status": "valid_xlsx_container", "worksheets": len(sheets),
                    "workbook_protected": workbook.find("{*}workbookProtection") is not None,
                    "protected_sheets": protected_sheets}
    except (BadZipFile, NotImplementedError):
        return {"status": "invalid_zip"}
    except ElementTree.ParseError:
        return {"status": "invalid_ooxml_xml"}


if __name__ == "__main__":
    result = inspect(Path(sys.argv[1]))
    print(json.dumps(result))
    sys.exit(result["status"] != "valid_xlsx_container")
