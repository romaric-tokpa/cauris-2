/* Cauris : sauvegarde en ligne.
   Le téléphone chiffre ses données (AES-GCM, clé tirée de ton code) avant l'envoi :
   cette fonction et la base Turso ne voient qu'un bloc illisible.
   Variables Vercel (jamais dans le code) : CAURIS_TURSO_URL, CAURIS_TURSO_TOKEN, CAURIS_CODE. */
const crypto = require('crypto');

const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const arg = v => v == null ? {type: 'null'} : typeof v === 'number' ? {type: 'integer', value: String(Math.trunc(v))} : {type: 'text', value: String(v)};

async function db(stmts) {
  const url = String(process.env.CAURIS_TURSO_URL || '').trim().replace(/^libsql:\/\//, 'https://').replace(/\/$/, '');
  const res = await fetch(url + '/v2/pipeline', {
    method: 'POST',
    headers: {authorization: 'Bearer ' + String(process.env.CAURIS_TURSO_TOKEN || '').trim(), 'content-type': 'application/json'},
    body: JSON.stringify({requests: stmts.map(([sql, args = []]) => ({type: 'execute', stmt: {sql, args: args.map(arg)}})).concat([{type: 'close'}])})
  });
  if (!res.ok) throw new Error('turso ' + res.status);
  const out = await res.json();
  return out.results.slice(0, stmts.length).map(r => {
    if (r.type !== 'ok') throw new Error('sql ' + (r.error && r.error.message || ''));
    const x = r.response.result, cols = x.cols.map(c => c.name);
    return {changes: x.affected_row_count || 0, rows: x.rows.map(row => Object.fromEntries(row.map((c, i) => [cols[i], c.type === 'integer' ? +c.value : c.value])))};
  });
}

const SCHEMA = [
  ['CREATE TABLE IF NOT EXISTS vault (id TEXT PRIMARY KEY, rev INTEGER NOT NULL, iv TEXT, data TEXT, updated_at TEXT)'],
  ['CREATE TABLE IF NOT EXISTS vault_hist (rev INTEGER, iv TEXT, data TEXT, updated_at TEXT, replaced_at TEXT)'],
  ['CREATE TABLE IF NOT EXISTS auth_fail (at INTEGER)'],
  ["INSERT OR IGNORE INTO vault (id, rev, iv, data, updated_at) VALUES ('main', 0, '', '', '')"]
];

module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  const code = String(process.env.CAURIS_CODE || '').trim();
  const missing = ['CAURIS_TURSO_URL', 'CAURIS_TURSO_TOKEN', 'CAURIS_CODE'].filter(k => !String(process.env[k] || '').trim());
  if (missing.length) return res.status(503).json({error: 'not_configured', missing});
  if (code.length < 8) return res.status(503).json({error: 'code_short'});
  try {
    const now = Date.now();
    const [, , , , fails] = await db(SCHEMA.concat([['SELECT COUNT(*) AS n FROM auth_fail WHERE at > ?', [now - 15 * 60e3]]]));
    if (fails.rows[0].n >= 8) return res.status(429).json({error: 'too_many'});

    const given = Buffer.from(String(req.headers['x-cauris-auth'] || ''));
    const want = Buffer.from(sha('cauris-auth|' + code));
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) {
      await db([['INSERT INTO auth_fail (at) VALUES (?)', [now]], ['DELETE FROM auth_fail WHERE at < ?', [now - 864e5]]]);
      return res.status(401).json({error: 'bad_code'});
    }

    if (req.method === 'GET') {
      const [cur] = await db([['SELECT rev, iv, data, updated_at FROM vault WHERE id = ?', ['main']]]);
      const v = cur.rows[0];
      if (+req.query.rev === v.rev) return res.status(200).json({rev: v.rev, same: true, updated_at: v.updated_at});
      return res.status(200).json(v);
    }

    if (req.method === 'PUT') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const base = +b.baseRev || 0;
      if (typeof b.iv !== 'string' || typeof b.data !== 'string' || !b.data || b.data.length > 4e6) return res.status(400).json({error: 'bad_body'});
      const at = new Date().toISOString();
      const [, upd] = await db([
        ["INSERT INTO vault_hist (rev, iv, data, updated_at, replaced_at) SELECT rev, iv, data, updated_at, ? FROM vault WHERE id = 'main' AND rev = ? AND rev > 0", [at, base]],
        ["UPDATE vault SET rev = rev + 1, iv = ?, data = ?, updated_at = ? WHERE id = 'main' AND rev = ?", [b.iv, b.data, at, base]],
        ['DELETE FROM vault_hist WHERE rev < (SELECT MAX(rev) FROM vault_hist) - 60']
      ]);
      const [cur] = await db([["SELECT rev, iv, data, updated_at FROM vault WHERE id = 'main'"]]);
      const v = cur.rows[0];
      if (!upd.changes) return res.status(409).json(v);
      return res.status(200).json({rev: v.rev, updated_at: v.updated_at});
    }
    return res.status(405).json({error: 'method'});
  } catch (e) {
    const msg = String(e && (e.cause && e.cause.code || e.message) || e);
    const why = /turso 40[13]/.test(msg) ? 'token' : /turso 404|ENOTFOUND|EAI_AGAIN|Invalid URL|fetch failed/i.test(msg) ? 'url' : 'other';
    return res.status(502).json({error: 'db', why, detail: msg.slice(0, 120)});
  }
};
