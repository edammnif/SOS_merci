/* ------------------------------------------------------------------
   parser.js — lit le texte OCR d'un ticket de caisse.
   Fonctions pures (aucune dépendance) : testables dans Node.
   ------------------------------------------------------------------
   Pièges observés sur un vrai ticket MG (OCR Tesseract) :
   - la ligne s'imprime « DON VOLONTAI » (tronquée), pas « Don volontaire SOS »
   - l'OCR confond D/O/0 : « OON VOLONTAT »
   - il peut y avoir plusieurs lignes de don → on les additionne
   - la colonne du milieu est abîmée (« 1.(00 ») → on lit le DERNIER nombre
   - « Ticket No » devient « Hicket No » ou « ket No » → regex tolérante
------------------------------------------------------------------- */
(function (root) {
  // Une ligne de don : D/O/0 + N + VOL…, ou simplement VOLONT
  const DON_LINE = /(?:[DO0]{1,2}N\s*V[O0]L)|V[O0]L[O0]NT/i;
  // Montant tunisien : 1.000 / 1,000 / 10.500 (3 décimales = millimes)
  const AMOUNT = /(\d{1,3})[.,](\d{3})(?!\d)/g;

  // L'OCR confond souvent 0 avec 6 ou 8 sur le papier thermique.
  // Chaque ligne imprime le prix deux fois (prix unitaire, puis total) : on fusionne les deux lectures.
  function mergeDigits(a, b) {
    if (a.length !== b.length) return a;
    let out = '';
    for (let i = 0; i < a.length; i++) out += a[i] === b[i] ? a[i] : (a[i] === '0' || b[i] === '0') ? '0' : a[i];
    return out;
  }
  function lastAmount(line) {
    const all = [...line.matchAll(AMOUNT)];
    if (!all.length) return null;
    const m = all[all.length - 1], prev = all.length > 1 ? all[all.length - 2] : m;
    const dinars = mergeDigits(m[1], prev[1]);
    // les dons sont des montants ronds : un 6 ou un 8 dans les millimes est un 0 mal lu (1.006 → 1.000, 2.560 → 2.500)
    const millimes = mergeDigits(m[2], prev[2]).replace(/[68]/g, '0');
    return Number(dinars) + Number(millimes) / 1000;
  }

  function findDonations(text) {
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const found = [];
    for (const line of lines) {
      if (!DON_LINE.test(line)) continue;
      let v = lastAmount(line);
      // montant illisible mais ligne trouvée : un don vaut au moins 1 DT
      if (v === null || v < 0.5 || v > 500) v = 1;
      found.push({ line, amount: v });
    }
    const total = Math.round(found.reduce((s, d) => s + d.amount, 0) * 1000) / 1000;
    return { lines: found, total };
  }

  function findTicketId(text) {
    const t = text.replace(/[|]/g, ' ');
    const date = t.match(/(\d{2})\s*[\/.-]\s*(\d{2})\s*[\/.-]\s*(20\d{2})/);
    const ticket = t.match(/[a-z]*ket\s*N\s*[o°0º]?\s*[.:]?\s*(\d{3,8})/i);
    const shop = t.match(/Magas\w*\s*([0-9O]{3,6})/i);
    if (!date || !ticket) return null;
    // seuls les 3 derniers chiffres du magasin : un premier chiffre mal lu (00512 → 60512) ne crée pas un « nouveau » ticket
    const shopNo = shop ? shop[1].replace(/O/g, '0').slice(-3) : 'x';
    return {
      id: `MG${shopNo}-${date[3]}${date[2]}${date[1]}-T${ticket[1]}`,
      date: `${date[1]}/${date[2]}/${date[3]}`,
      ticket: ticket[1],
      shop: shopNo
    };
  }

  /* Résultat final :
     status = 'approved' | 'no-donation' | 'unreadable'          */
  function parseReceipt(text) {
    const ticket = findTicketId(text);
    const don = findDonations(text);
    if (!don.lines.length) return { status: 'no-donation', ticket, ...don };
    if (!ticket) return { status: 'unreadable', ticket, ...don };
    return { status: 'approved', ticket, ...don };
  }

  const api = { parseReceipt, findDonations, findTicketId, lastAmount };
  if (typeof module !== 'undefined') module.exports = api;
  else root.SOSParser = api;
})(this);
