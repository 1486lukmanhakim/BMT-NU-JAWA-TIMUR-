import json
from http.server import BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError

SUPABASE_URL = "https://vfmblvkfentvokqlnhgh.supabase.co"
SUPABASE_KEY = "sb_publishable_kW1VicmOscKQmp1OBRlqlg_xPhpvpGB"

class handler(BaseHTTPRequestHandler):
    def _reply(self, code, payload):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self):
        query = parse_qs(urlparse(self.path).query)
        branch_id = (query.get("branch") or [""])[0]
        secret = (query.get("key") or [""])[0]
        if not branch_id or len(secret) < 48:
            return self._reply(403, {"status": "rejected"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > 65536:
                return self._reply(400, {"status": "invalid_payload"})
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if not isinstance(payload, dict):
                return self._reply(400, {"status": "invalid_payload"})
            body = json.dumps({"p_cabang_id": branch_id, "p_secret": secret, "p_payload": payload}).encode("utf-8")
            request = Request(
                SUPABASE_URL + "/rest/v1/rpc/terima_status_fonnte",
                data=body,
                headers={"apikey": SUPABASE_KEY, "Authorization": "Bearer " + SUPABASE_KEY, "Content-Type": "application/json"},
                method="POST",
            )
            with urlopen(request, timeout=12) as response:
                result = json.loads(response.read().decode("utf-8"))
            if result.get("status") in ("rejected", "device_mismatch"):
                return self._reply(403, result)
            return self._reply(200, {"status": "ok"})
        except HTTPError as exc:
            return self._reply(502, {"status": "database_error", "code": exc.code})
        except (URLError, TimeoutError):
            return self._reply(503, {"status": "temporarily_unavailable"})
        except Exception:
            return self._reply(400, {"status": "invalid_request"})

    def do_GET(self):
        return self._reply(405, {"status": "method_not_allowed"})
