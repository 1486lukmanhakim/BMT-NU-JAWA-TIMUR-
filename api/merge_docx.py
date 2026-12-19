import base64
import io
import json
import zipfile
from http.server import BaseHTTPRequestHandler
from docx import Document
from docxcompose.composer import Composer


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
                docs.append(raw)

            master = Document(io.BytesIO(docs[0]))
            composer = Composer(master, preserve_styles=True)
            for raw in docs[1:]:
                master.add_page_break()
                composer.append(Document(io.BytesIO(raw)))

            output = io.BytesIO()
            composer.save(output)
            result = output.getvalue()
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
