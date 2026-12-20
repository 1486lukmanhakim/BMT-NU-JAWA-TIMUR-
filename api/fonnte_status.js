const SUPABASE_URL = process.env.SUPABASE_URL || 'https://vfmblvkfentvokqlnhgh.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || 'sb_publishable_kW1VicmOscKQmp1OBRlqlg_xPhpvpGB';

function first(value) {
  return Array.isArray(value) ? value[0] : value;
}

module.exports = async function fonnteStatusWebhook(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, endpoint: 'fonnte-status' });
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const branchId = first(req.query?.branch);
  const secret = first(req.query?.key);
  if (typeof branchId !== 'string' || !/^[0-9a-f-]{36}$/i.test(branchId) ||
      typeof secret !== 'string' || secret.length < 48 || secret.length > 128) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  let payload = req.body;
  if (typeof payload === 'string') {
    try {
      payload = JSON.parse(payload);
    } catch (_) {
      return res.status(400).json({ ok: false, error: 'Invalid JSON' });
    }
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return res.status(400).json({ ok: false, error: 'Invalid payload' });
  }

  try {
    const response = await fetch(SUPABASE_URL + '/rest/v1/rpc/terima_status_fonnte', {
      method: 'POST',
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: 'Bearer ' + SUPABASE_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        p_cabang_id: branchId,
        p_secret: secret,
        p_payload: payload
      })
    });

    if (!response.ok) {
      // Do not expose database details or callback credentials to the sender.
      return res.status(response.status === 401 || response.status === 403 ? 401 : 502)
        .json({ ok: false, error: 'Callback validation or processing failed' });
    }

    const result = await response.json();
    return res.status(200).json({ ok: true, result });
  } catch (_) {
    return res.status(503).json({ ok: false, error: 'Status service temporarily unavailable' });
  }
};
