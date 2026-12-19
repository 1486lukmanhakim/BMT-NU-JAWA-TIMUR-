import base64
import io
import json
import zipfile
from http.server import BaseHTTPRequestHandler
from docx import Document
from docxcompose.composer import Composer


def remove_one_tab_before_label(raw, label):
    """Remove one tab character from the matching paragraph without changing tab-stop definitions."""
    from docx.oxml.ns import qn
    document = Document(io.BytesIO(raw))
    found = False
    changed = False
    for paragraph in document.element.body.iter(qn("w:p")):
        paragraph_text = "".join(node.text or "" for node in paragraph.iter(qn("w:t")))
        if label.casefold() not in paragraph_text.casefold():
            continue
        found = True
        target_pos = paragraph_text.casefold().find(label.casefold())
        text_pos = 0
        runs = list(paragraph.iter(qn("w:r")))
        for run in runs:
            for node in list(run):
                if node.tag == qn("w:tab"):
                    if text_pos <= target_pos:
                        node.getparent().remove(node)
                        changed = True
                        break
                elif node.tag == qn("w:t"):
                    value = node.text or ""
                    tab_pos = value.find("\\t")
                    if tab_pos >= 0 and text_pos + tab_pos <= target_pos:
                        node.text = value[:tab_pos] + value[tab_pos + 1:]
                        changed = True
                        break
                    text_pos += len(value)
            if changed:
                break
        if not changed:
            # Tab may be between the label and its value; remove one run-level tab.
            for run in runs:
                for node in list(run):
                    if node.tag == qn("w:tab"):
                        node.getparent().remove(node)
                        changed = True
                        break
                    if node.tag == qn("w:t") and "\\t" in (node.text or ""):
                        node.text = node.text.replace("\\t", "", 1)
                        changed = True
                        break
                if changed:
                    break
        break
    if not found:
        raise ValueError("Bagian '" + label + "' tidak ditemukan pada dokumen yang akan digabung.")
    if not changed:
        raise ValueError("Tab pada bagian '" + label + "' tidak ditemukan; dokumen tidak diubah agar format tidak bergeser secara keliru.")
    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def add_two_blank_paragraphs_before_tabarruk_signature(raw):
    """Add two blank paragraphs before the Tabarruk signature table for merged output only."""
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    document = Document(io.BytesIO(raw))
    signature_table = None

    # Cari langsung di seluruh XML body agar tabel tanda tangan tetap ditemukan
    # meskipun berada di dalam tabel lain (nested table).
    for table in document.element.body.iter(qn("w:tbl")):
        table_text = "".join(node.text or "" for node in table.iter(qn("w:t")))
        if any(line.strip().upper().startswith("NIP:") for line in table_text.splitlines()):
            signature_table = table
            break
        # Word kadang menyimpan pemisah paragraf tanpa line break di text node.
        if "NIP:" in table_text.upper():
            signature_table = table
            break

    if signature_table is None:
        raise ValueError("Tabel tanda tangan surat Tabarruk dengan penanda NIP tidak ditemukan; jarak tanda tangan tidak diubah.")

    # Dua paragraf kosong = dua kali Enter. Perubahan ini hanya diterapkan
    # pada salinan Tabarruk untuk paket gabungan, bukan unduhan satuan.
    for _ in range(2):
        signature_table.addprevious(OxmlElement("w:p"))

    output = io.BytesIO()
    document.save(output)
    return output.getvalue()


def fix_textbox_vertical_clipping(raw):
    """Repair text-box clipping introduced by DOCX composition in the merged file."""
    from lxml import etree

    W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
    A = "http://schemas.openxmlformats.org/drawingml/2006/main"
    xml_name = "word/document.xml"

    source = io.BytesIO(raw)
    output = io.BytesIO()
    with zipfile.ZipFile(source, "r") as zin, zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            data = zin.read(info.filename)
            if info.filename == xml_name:
                root = etree.fromstring(data)
                # Hanya text box yang terkena; atur overflow dan line spacing agar
                # tinggi huruf tidak dipotong setelah dokumen digabung.
                for shape in root.iter("{%s}wsp" % WPS):
                    body_pr = shape.find("{%s}bodyPr" % A)
                    if body_pr is not None:
                        body_pr.set("vertOverflow", "overflow")
                    ext = shape.find(".//{%s}ext" % A)
                    if ext is not None:
                        try:
                            height = int(ext.get("cy", "0"))
                            if height > 0:
                                ext.set("cy", str(height + 127000))  # tambah 0,14 inci
                        except (TypeError, ValueError):
                            pass
                    txbx = shape.find(".//{%s}txbxContent" % W)
                    if txbx is not None:
                        for paragraph in txbx.iter("{%s}p" % W):
                            ppr = paragraph.find("{%s}pPr" % W)
                            if ppr is None:
                                ppr = etree.Element("{%s}pPr" % W)
                                paragraph.insert(0, ppr)
                            spacing = ppr.find("{%s}spacing" % W)
                            if spacing is None:
                                spacing = etree.SubElement(ppr, "{%s}spacing" % W)
                            spacing.set("{%s}before" % W, "0")
                            spacing.set("{%s}after" % W, "0")
                            spacing.set("{%s}line" % W, "300")
                            spacing.set("{%s}lineRule" % W, "auto")
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            zout.writestr(info, data)
    return output.getvalue()


class handler(BaseHTTPRequestHandler):
    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 4_300_000:
                return self.fail(413, "Ukuran paket dokumen terlalu besar. Coba kurangi jumlah dokumen.")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            documents = payload.get("documents", [])
            if not isinstance(documents, list) or not 1 <= len(documents) <= 8:
                return self.fail(400, "Daftar dokumen tidak valid.")

            docs = []
            for item in documents:
                raw = base64.b64decode(item.get("data", ""), validate=True)
                if len(raw) < 1000:
                    return self.fail(400, "Salah satu dokumen kosong atau rusak.")
                with zipfile.ZipFile(io.BytesIO(raw)) as z:
                    if z.testzip() is not None or "word/document.xml" not in z.namelist():
                        return self.fail(400, "Salah satu surat bukan DOCX yang valid.")
                doc_name = str(item.get("name", "")).lower()
                if doc_name in ("atas.docx", "bawah.docx"):
                    raw = remove_one_tab_before_label(raw, "Nomor Induk Anggota")
                # Align the colon position in both member and spouse consent statements.
                if doc_name in ("consent.docx", "consent_pasangan.docx"):
                    raw = remove_one_tab_before_label(raw, "Tempat/tgl lahir")
                # Add two blank lines before the Tabarruk signature block in the combined file only.
                if doc_name == "tabarruk.docx":
                    raw = add_two_blank_paragraphs_before_tabarruk_signature(raw)
                docs.append(raw)

            master = Document(io.BytesIO(docs[0]))
            composer = Composer(master, preserve_styles=True)
            for raw in docs[1:]:
                master.add_page_break()
                composer.append(Document(io.BytesIO(raw)))

            output = io.BytesIO()
            composer.save(output)
            result = fix_textbox_vertical_clipping(output.getvalue())
            with zipfile.ZipFile(io.BytesIO(result)) as z:
                if z.testzip() is not None or "word/document.xml" not in z.namelist():
                    return self.fail(500, "Hasil penggabungan tidak lolos pemeriksaan DOCX.")
                names = set(z.namelist())
                rel_name = "word/_rels/document.xml.rels"
                if rel_name in names:
                    import xml.etree.ElementTree as ET
                    root = ET.fromstring(z.read(rel_name))
                    ns = "{http://schemas.openxmlformats.org/package/2006/relationships}"
                    import posixpath
                    for rel in root.findall(ns + "Relationship"):
                        if rel.get("TargetMode") == "External":
                            continue
                        target = rel.get("Target", "")
                        part = posixpath.normpath(target.lstrip("/") if target.startswith("/") else posixpath.join("word", target))
                        if part not in names:
                            return self.fail(500, "Hasil DOCX masih memiliki komponen yang hilang: " + part)

            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
            self.send_header("Content-Disposition", 'attachment; filename="paket-surat.docx"')
            self.send_header("Content-Length", str(len(result)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(result)
        except Exception as exc:
            self.fail(500, "Penggabungan DOCX gagal: " + str(exc))

    def fail(self, status, message):
        body = json.dumps({"error": message}, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)
