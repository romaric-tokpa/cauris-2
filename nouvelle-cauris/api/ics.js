// Fabrique un fichier calendrier (.ics) à partir des rappels envoyés dans l'adresse.
// Rien n'est enregistré côté serveur : la réponse est construite et renvoyée aussitôt.
const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').replace(/[\\;,]/g, m => '\\' + m).slice(0, 80);
const fmt = n => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const dstr = s => /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.replace(/-/g, '') : null;
const next = s => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10).replace(/-/g, ''); };

module.exports = (req, res) => {
  let list;
  try {
    const raw = String((req.query && req.query.d) || '').replace(/-/g, '+').replace(/_/g, '/');
    list = JSON.parse(Buffer.from(raw, 'base64').toString('utf8'));
    if (!Array.isArray(list)) list = [list];
  } catch (e) { res.statusCode = 400; res.end('Rappel illisible'); return; }
  list = list.filter(x => x && dstr(x.s)).slice(0, 30);
  if (!list.length) { res.statusCode = 400; res.end('Aucun rappel'); return; }
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cauris//Rappels//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const x of list) {
    const day = Math.min(Math.max(parseInt(x.day, 10) || 1, 1), 31), tot = (+x.a || 0) + (+x.f || 0);
    L.push('BEGIN:VEVENT',
      'UID:cauris-' + clean(x.id || x.n).replace(/[^a-zA-Z0-9-]/g, '') + '-' + day + '@cauris',
      'DTSTAMP:' + stamp,
      'DTSTART;VALUE=DATE:' + dstr(x.s),
      'DTEND;VALUE=DATE:' + next(x.s),
      'RRULE:FREQ=MONTHLY;BYMONTHDAY=' + (day === 31 ? '-1' : day),
      'SUMMARY:' + clean(x.n) + (tot ? ' · ' + fmt(tot) + ' F' : ''),
      'DESCRIPTION:' + clean('Rappel Cauris' + (x.a ? ' : ' + fmt(x.a) + ' F' : '') + (x.f ? ' + ' + fmt(x.f) + ' de frais' : '')),
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + clean(x.n) + ' demain', 'TRIGGER:-PT15H', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + clean(x.n) + ' aujourd\'hui', 'TRIGGER:PT8H', 'END:VALARM',
      'END:VEVENT');
  }
  L.push('END:VCALENDAR');
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="cauris-rappels.ics"');
  res.setHeader('Cache-Control', 'no-store');
  res.end(L.join('\r\n') + '\r\n');
};
