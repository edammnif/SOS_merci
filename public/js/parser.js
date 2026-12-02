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

  function lastAmount(line) {
    const all = [...line.matchAll(AMOUNT)];
    if (!all.length) return null;
    const m = all[all.length - 1];
    return Number(m[1]) + Number(m[2]) / 1000;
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
    const shopNo = shop ? shop[1].replace(/O/g, '0') : 'x';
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
