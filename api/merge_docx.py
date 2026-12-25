import base64
import io
import json
import zipfile
from lxml import etree as ET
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
        # Identitas yang sudah memakai tabel kolom tetap memang tidak memiliki
        # tab karakter untuk dihapus. Pertahankan format tersebut apa adanya.
        return raw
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





# Paper-size conversion is applied to each source DOCX before composition.
# "template" bypasses all transforms so the approved default output stays unchanged.
import copy
import re

W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
WP_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
WPS_NS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
V_NS = "urn:schemas-microsoft-com:vml"
MC_NS = "http://schemas.openxmlformats.org/markup-compatibility/2006"
NS = {"w": W_NS, "wp": WP_NS, "a": A_NS, "wps": WPS_NS, "v": V_NS, "mc": MC_NS}

for _prefix, _uri in (
    ("w", W_NS), ("wp", WP_NS), ("a", A_NS), ("wps", WPS_NS), ("v", V_NS), ("mc", MC_NS),
    ("r", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"),
    ("w14", "http://schemas.microsoft.com/office/word/2010/wordml"),
    ("wp14", "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing"),
    ("wpc", "http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas"),
    ("wpg", "http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"),
    ("o", "urn:schemas-microsoft-com:office:office"), ("w10", "urn:schemas-microsoft-com:office:word"),
):
    ET.register_namespace(_prefix, _uri)

PAPER_TWIPS = {"LEGAL": (12240, 20160), "A4": (11906, 16838), "F4": (12189, 18709), "Letter": (12240, 15840)}


def _qn(namespace, local):
    return "{" + namespace + "}" + local


def _scaled(value, factor, floor=False):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return value
    result = number * factor
    return str(max(1, int(result // 1) if floor else int(round(result))))


def _scale_vml_style(style, factor):
    scalable = {
        "width", "height", "margin-left", "margin-right", "margin-top", "margin-bottom",
        "font-size", "mso-wrap-distance-left", "mso-wrap-distance-right",
        "mso-wrap-distance-top", "mso-wrap-distance-bottom",
    }
    pattern = re.compile(r"(^|;)(\s*[-\w]+)\s*:\s*(-?\d+(?:\.\d+)?)\s*(pt|in|cm|mm|px)\b", re.I)

    def replace(match):
        if match.group(2).strip().lower() not in scalable:
            return match.group(0)
        number = float(match.group(3)) * factor
        return match.group(1) + match.group(2) + ":" + (("%.4f" % number).rstrip("0").rstrip(".")) + match.group(4)

    return pattern.sub(replace, style)


def _scale_xml_tree(root, factor):
    # Percentages and automatic line-spacing multipliers are intentionally not scaled.
    for element in root.iter():
        local = element.tag.rsplit("}", 1)[-1]
        if element.tag.startswith("{" + W_NS + "}"):
            attrs = set()
            if local in ("sz", "szCs"):
                attrs = {"val"}
            elif local == "spacing":
                attrs = {"before", "after"}
                if element.attrib.get(_qn(W_NS, "lineRule"), "auto") != "auto":
                    attrs.add("line")
            elif local == "ind":
                attrs = {"left", "right", "firstLine", "hanging", "start", "end"}
            elif local == "tab":
                attrs = {"pos"}
            elif local in ("tblW", "tcW", "tblInd", "gridCol"):
                attrs = {"w"}
            elif local == "trHeight":
                attrs = {"val"}
            elif local in ("tblCellMar", "tcMar"):
                attrs = {"top", "bottom", "left", "right", "start", "end"}
            elif local == "pgMar":
                attrs = {"top", "bottom", "left", "right", "header", "footer", "gutter"}
            elif local == "cols":
                attrs = {"space"}
            elif local == "docGrid":
                attrs = {"linePitch", "charSpace"}
            for name in attrs:
                key = _qn(W_NS, name)
                if key in element.attrib:
                    element.set(key, _scaled(element.attrib[key], factor, floor=(local in ("sz", "szCs"))))
        elif element.tag.startswith("{" + A_NS + "}"):
            if local in ("rPr", "defRPr", "endParaRPr") and "sz" in element.attrib:
                element.set("sz", _scaled(element.attrib["sz"], factor, floor=True))
            if local == "bodyPr":
                for name in ("lIns", "rIns", "tIns", "bIns"):
                    if name in element.attrib:
                        element.set(name, _scaled(element.attrib[name], factor))
            if local == "ln" and "w" in element.attrib:
                element.set("w", _scaled(element.attrib["w"], factor))
            if local == "ext":
                for name in ("cx", "cy"):
                    if name in element.attrib:
                        element.set(name, _scaled(element.attrib[name], factor))
            if local == "off":
                for name in ("x", "y"):
                    if name in element.attrib:
                        element.set(name, _scaled(element.attrib[name], factor))
        elif element.tag.startswith("{" + WP_NS + "}"):
            if local == "extent":
                for name in ("cx", "cy"):
                    if name in element.attrib:
                        element.set(name, _scaled(element.attrib[name], factor))
            elif local in ("positionH", "positionV"):
                for child in list(element):
                    if child.tag == _qn(WP_NS, "posOffset") and child.text:
                        child.text = _scaled(child.text, factor)
            for name in ("distT", "distB", "distL", "distR"):
                if name in element.attrib:
                    element.set(name, _scaled(element.attrib[name], factor))
        elif element.tag.startswith("{" + V_NS + "}"):
            style = element.attrib.get("style")
            if style:
                element.set("style", _scale_vml_style(style, factor))


def _set_compatibility_mode(raw, word_version):
    if word_version != "2007":
        return raw
    source = zipfile.ZipFile(io.BytesIO(raw), "r")
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as target:
        for item in source.infolist():
            data = source.read(item.filename)
            if item.filename == "word/settings.xml":
                root = ET.fromstring(data)
                compat = root.find("w:compat", NS)
                if compat is None:
                    compat = ET.SubElement(root, _qn(W_NS, "compat"))
                node = next((x for x in compat.findall("w:compatSetting", NS) if x.attrib.get(_qn(W_NS, "name")) == "compatibilityMode"), None)
                if node is None:
                    node = ET.SubElement(compat, _qn(W_NS, "compatSetting"))
                node.set(_qn(W_NS, "name"), "compatibilityMode")
                node.set(_qn(W_NS, "uri"), "http://schemas.microsoft.com/office/word")
                node.set(_qn(W_NS, "val"), "12")
                data = ET.tostring(root, encoding="utf-8", xml_declaration=True)
            target.writestr(item, data)
    source.close()
    return output.getvalue()


def scale_docx_to_paper(raw, paper):
    # Legal 8.5 x 14 in: change page dimensions only; preserve all content at 100%.
    if paper == "LEGAL":
        source = zipfile.ZipFile(io.BytesIO(raw), "r")
        try:
            output = io.BytesIO()
            with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as target:
                for item in source.infolist():
                    data = source.read(item.filename)
                    if item.filename == "word/document.xml":
                        root = ET.fromstring(data)
                        sections = root.findall(".//w:sectPr", NS)
                        if not sections:
                            raise ValueError("Template tidak memiliki pengaturan halaman (sectPr).")
                        for section in sections:
                            size = section.find("w:pgSz", NS)
                            if size is None:
                                size = ET.SubElement(section, _qn(W_NS, "pgSz"))
                            size.set(_qn(W_NS, "w"), str(PAPER_TWIPS["LEGAL"][0]))
                            size.set(_qn(W_NS, "h"), str(PAPER_TWIPS["LEGAL"][1]))
                        data = ET.tostring(root, encoding="utf-8", xml_declaration=True)
                    target.writestr(item, data)
            return output.getvalue()
        finally:
            source.close()
    if paper == "template":
        return raw
    if paper not in PAPER_TWIPS:
        raise ValueError("Ukuran kertas tidak dikenal.")
    source = zipfile.ZipFile(io.BytesIO(raw), "r")
    try:
        document = ET.fromstring(source.read("word/document.xml"))
        sect = document.find(".//w:sectPr", NS)
        if sect is None:
            raise ValueError("Template tidak memiliki pengaturan halaman (sectPr).")
        size = sect.find("w:pgSz", NS)
        if size is None:
            raise ValueError("Ukuran halaman asli template tidak ditemukan.")
        old_w = int(size.attrib.get(_qn(W_NS, "w"), "0"))
        old_h = int(size.attrib.get(_qn(W_NS, "h"), "0"))
        if old_w <= 0 or old_h <= 0:
            raise ValueError("Ukuran halaman asli template tidak valid.")
        target_w, target_h = PAPER_TWIPS[paper]
        if old_w > old_h:
            target_w, target_h = target_h, target_w
        factor = min(target_w / old_w, target_h / old_h)
        extra_x = max(0, target_w - old_w * factor)
        extra_y = max(0, target_h - old_h * factor)
        margins = sect.find("w:pgMar", NS)
        if margins is None:
            margins = ET.SubElement(sect, _qn(W_NS, "pgMar"))
        old_margins = {name: int(margins.attrib.get(_qn(W_NS, name), "0")) for name in ("top", "bottom", "left", "right", "header", "footer", "gutter")}
        new_margins = {
            "top": round(old_margins["top"] * factor + extra_y / 2),
            "bottom": round(old_margins["bottom"] * factor + extra_y / 2),
            "left": round(old_margins["left"] * factor + extra_x / 2),
            "right": round(old_margins["right"] * factor + extra_x / 2),
            "header": round(old_margins["header"] * factor),
            "footer": round(old_margins["footer"] * factor),
            "gutter": round(old_margins["gutter"] * factor),
        }
        output = io.BytesIO()
        with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as target:
            for item in source.infolist():
                data = source.read(item.filename)
                if item.filename.startswith("word/") and item.filename.endswith(".xml"):
                    try:
                        root = ET.fromstring(data)
                    except ET.ParseError:
                        target.writestr(item, data)
                        continue
                    _scale_xml_tree(root, factor)
                    if item.filename == "word/document.xml":
                        for section in root.findall(".//w:sectPr", NS):
                            page_size = section.find("w:pgSz", NS)
                            if page_size is None:
                                page_size = ET.SubElement(section, _qn(W_NS, "pgSz"))
                            page_size.set(_qn(W_NS, "w"), str(target_w))
                            page_size.set(_qn(W_NS, "h"), str(target_h))
                            page_margins = section.find("w:pgMar", NS)
                            if page_margins is None:
                                page_margins = ET.SubElement(section, _qn(W_NS, "pgMar"))
                            for name, value in new_margins.items():
                                page_margins.set(_qn(W_NS, name), str(value))
                    data = ET.tostring(root, encoding="utf-8", xml_declaration=True)
                target.writestr(item, data)
        return output.getvalue()
    finally:
        source.close()


def validate_legacy_textbox_fallback(raw):
    with zipfile.ZipFile(io.BytesIO(raw), "r") as archive:
        root = ET.fromstring(archive.read("word/document.xml"))
        for alternate in root.findall(".//mc:AlternateContent", NS):
            modern = alternate.find(".//wps:wsp", NS)
            if modern is not None and alternate.find(".//v:textbox", NS) is None:
                raise ValueError("Text box tidak memiliki VML fallback untuk Word 2007.")
    return True


def add_next_page_section(master, composer, raw):
    """Create a nextPage section boundary and keep each letter's own page setup."""
    from copy import deepcopy
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn

    source_document = Document(io.BytesIO(raw))
    source_sect = deepcopy(source_document.element.body.sectPr)
    body = master.element.body
    current_sect = body.sectPr
    if current_sect is None or source_sect is None:
        raise ValueError("Pengaturan section salah satu surat tidak ditemukan.")
    # docxcompose uses the first document's headers/footers. Avoid dangling
    # relationship IDs from subsequent source documents and inherit the first.
    for ref in list(source_sect):
        if ref.tag in (qn("w:headerReference"), qn("w:footerReference")):
            source_sect.remove(ref)
    break_paragraph = OxmlElement("w:p")
    properties = OxmlElement("w:pPr")
    break_sect = deepcopy(current_sect)
    section_type = break_sect.find(qn("w:type"))
    if section_type is None:
        section_type = OxmlElement("w:type")
        break_sect.insert(0, section_type)
    section_type.set(qn("w:val"), "nextPage")
    properties.append(break_sect)
    break_paragraph.append(properties)
    body.insert(len(body) - 1, break_paragraph)
    body.remove(current_sect)
    composer.append(source_document)
    appended_sect = body.sectPr
    if appended_sect is not None:
        body.remove(appended_sect)
    body.append(source_sect)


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
            paper = payload.get("paper", "LEGAL")
            word_version = payload.get("word_version", "modern")
            single = payload.get("single", False) is True
            if paper not in ("template", "LEGAL", "A4", "F4", "Letter"):
                return self.fail(400, "Pilihan ukuran kertas tidak valid.")
            if word_version not in ("modern", "2007"):
                return self.fail(400, "Pilihan kompatibilitas Word tidak valid.")
            if not isinstance(documents, list) or not 1 <= len(documents) <= 8:
                return self.fail(400, "Daftar dokumen tidak valid.")
            if single and len(documents) != 1:
                return self.fail(400, "Unduhan satuan harus berisi tepat satu dokumen.")

            docs = []
            for item in documents:
                raw = base64.b64decode(item.get("data", ""), validate=True)
                if len(raw) < 1000:
                    return self.fail(400, "Salah satu dokumen kosong atau rusak.")
                with zipfile.ZipFile(io.BytesIO(raw)) as z:
                    if "word/document.xml" not in z.namelist():
                        return self.fail(400, "Salah satu surat bukan DOCX yang valid.")
                doc_name = str(item.get("name", "")).lower()
                if not single and doc_name in ("atas.docx", "bawah.docx"):
                    raw = remove_one_tab_before_label(raw, "Nomor Induk Anggota")
                # Align the colon position in both member and spouse consent statements.
                if not single and doc_name in ("consent.docx", "consent_pasangan.docx"):
                    raw = remove_one_tab_before_label(raw, "Tempat/tgl lahir")
                # Add two blank lines before the Tabarruk signature block in the combined file only.
                if not single and doc_name == "tabarruk.docx":
                    raw = add_two_blank_paragraphs_before_tabarruk_signature(raw)
                docs.append(raw)

            prepared_docs = []
            for raw in docs:
                raw = scale_docx_to_paper(raw, paper)
                if word_version == "2007":
                    raw = _set_compatibility_mode(raw, word_version)
                    validate_legacy_textbox_fallback(raw)
                prepared_docs.append(raw)

            if single:
                # A single-document request receives only paper/Word transforms.
                result = prepared_docs[0]
            else:
                master = Document(io.BytesIO(prepared_docs[0]))
                composer = Composer(master, preserve_styles=True)
                for raw in prepared_docs[1:]:
                    if paper == "template":
                        # Keep the already-approved default combined structure unchanged.
                        master.add_page_break()
                        composer.append(Document(io.BytesIO(raw)))
                    else:
                        add_next_page_section(master, composer, raw)
                output = io.BytesIO()
                composer.save(output)
                result = output.getvalue()
            with zipfile.ZipFile(io.BytesIO(result)) as z:
                if "word/document.xml" not in z.namelist():
                    return self.fail(500, "Hasil penggabungan tidak lolos pemeriksaan DOCX.")
                names = set(z.namelist())
                rel_name = "word/_rels/document.xml.rels"
                if rel_name in names:
                    from lxml import etree as ET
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
