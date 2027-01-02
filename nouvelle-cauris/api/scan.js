/* Cauris : lecture d'un ticket de caisse.
   Le téléphone envoie la photo, Claude lit l'enseigne, la date, chaque article et le total, et la fonction renvoie ces données.
   La photo n'est gardée nulle part : ni ici, ni dans la base, ni sur le téléphone.
   Variables Vercel (jamais dans le code) : ANTHROPIC_API_KEY, et CAURIS_CODE (le même code que la sauvegarde). */
const crypto = require('crypto');
const Anthropic = require('@anthropic-ai/sdk').default;

const sha = s => crypto.createHash('sha256').update(s).digest('hex');

const SCHEMA = {
  type: 'object',
  properties: {
    store: {type: 'string', description: "Nom de l'enseigne tel qu'écrit sur le ticket, vide si illisible"},
    date: {type: 'string', description: "Date d'achat au format AAAA-MM-JJ, vide si absente"},
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: {type: 'string', description: "Nom de l'article en clair, comme sur le ticket"},
          qty: {type: 'number', description: 'Quantité (1 si non indiquée ; poids en kg si vendu au poids)'},
          price: {type: 'integer', description: 'Montant payé pour cette ligne en FCFA, négatif pour une remise'}
        },
        required: ['name', 'qty', 'price'],
        additionalProperties: false
      }
    },
    total: {type: 'integer', description: 'Total payé en FCFA, tel qu\'écrit sur le ticket'}
  },
  required: ['store', 'date', 'items', 'total'],
  additionalProperties: false
};

const PROMPT = `Voici la photo d'un ticket de caisse d'un magasin en Côte d'Ivoire, en francs CFA.
Relève l'enseigne, la date d'achat, chaque article acheté avec sa quantité et le montant payé pour la ligne, puis le total payé.
Les montants sont des nombres entiers de FCFA, sans espaces ni symboles.
Ne mets pas dans les articles les lignes qui ne sont pas des achats : sous-total, TVA, total, espèces données, monnaie rendue, moyen de paiement, points fidélité.
Une remise sur un article est une ligne à part avec un montant négatif.
Si un article ou un montant est illisible, garde ce que tu peux lire et n'invente rien.`;

const client = new Anthropic(); // lit ANTHROPIC_API_KEY dans les variables Vercel

module.exports = async (req, res) => {
  res.setHeader('cache-control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({error: 'method'});
  const code = String(process.env.CAURIS_CODE || '').trim();
  const missing = ['ANTHROPIC_API_KEY', 'CAURIS_CODE'].filter(k => !String(process.env[k] || '').trim());
  if (missing.length) return res.status(503).json({error: 'not_configured', missing});

  // seul ton téléphone (qui connaît ton code) peut utiliser ta clé
  const given = Buffer.from(String(req.headers['x-cauris-auth'] || ''));
  const want = Buffer.from(sha('cauris-auth|' + code));
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return res.status(401).json({error: 'bad_code'});

  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const media = ['image/jpeg', 'image/png', 'image/webp'].includes(b.media) ? b.media : 'image/jpeg';
  if (typeof b.image !== 'string' || !b.image || b.image.length > 4e6) return res.status(400).json({error: 'bad_image'});

  try {
    const msg = await client.beta.messages.create({
      model: 'claude-opus-5-6',
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {effort: 'medium', format: {type: 'json_schema', schema: SCHEMA}},
      messages: [{role: 'user', content: [
        {type: 'image', source: {type: 'base64', media_type: media, data: b.image}},
        {type: 'text', text: PROMPT}
      ]}]
    });
    if (msg.stop_reason !== 'end_turn') return res.status(422).json({error: 'unreadable', why: msg.stop_reason});
    const text = msg.content.filter(x => x.type === 'text').map(x => x.text).join('');
    let out; try { out = JSON.parse(text); } catch (e) { return res.status(422).json({error: 'unreadable', why: 'json'}); }
    const items = (Array.isArray(out.items) ? out.items : []).map(x => ({name: String(x.name || '').trim().slice(0, 80), qty: +x.qty || 1, price: Math.round(+x.price || 0)})).filter(x => x.name);
    return res.status(200).json({store: String(out.store || '').trim().slice(0, 60), date: /^\d{4}-\d{2}-\d{2}$/.test(out.date || '') ? out.date : '', items, total: Math.round(+out.total || 0)});
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return res.status(502).json({error: 'claude', why: 'key'});
    if (e instanceof Anthropic.RateLimitError) return res.status(429).json({error: 'claude', why: 'busy'});
    if (e instanceof Anthropic.APIError) return res.status(502).json({error: 'claude', why: String(e.status || '')});
    return res.status(500).json({error: 'server'});
  }
};
