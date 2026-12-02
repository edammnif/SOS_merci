// Tests du lecteur de ticket (public/js/parser.js) — partie "front"
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const P = require(path.join(__dirname, '..', 'public', 'js', 'parser.js'));

// texte OCR réel du ticket MG d'exemple (fichier du site)
global.window = {};
require(path.join(__dirname, '..', 'public', 'js', 'sample-ocr.js'));
const SAMPLE = global.window.SAMPLE_OCR;

test('ticket d\'exemple : 3 lignes de don = 3 DT', () => {
  const r = P.parseReceipt(SAMPLE);
  assert.equal(r.status, 'approved');
  assert.equal(r.total, 3);
  assert.equal(r.lines.length, 3);
});

test('ticket d\'exemple : identifiant unique', () => {
  assert.equal(P.parseReceipt(SAMPLE).ticket.id, 'MG136-20261202-T32817');
});

test('erreurs OCR tolérées : OON VOLONTAT, Hicket No, virgule', () => {
  const r = P.parseReceipt('Magasin 00136\n02/12/2026\nHicket No 555\n1 OON VOLONTAT 1,000 2,000');
  assert.equal(r.status, 'approved');
  assert.equal(r.total, 2);
  assert.equal(r.ticket.ticket, '555');
});

test('ticket sans don', () => {
  assert.equal(P.parseReceipt('1 PAIN 0.200 0.200\n02/12/2026\nTicket No 1234').status, 'no-donation');
});

test('don trouvé mais numéro de ticket illisible', () => {
  assert.equal(P.parseReceipt('1 DON VOLONTAIRE 1.000 1.000').status, 'unreadable');
});

test('montant illisible : 1 DT par défaut', () => {
  assert.equal(P.parseReceipt('02/12/2026\nTicket No 9999\n1 DON VOLONTAI ???').total, 1);
});

test('OCR : 0 lu comme 6 ou 8 dans les montants (26.600 → 20, 1.006 → 1)', () => {
  const r = P.parseReceipt('Magasin 00137\n06/12/2026\nTicket No 70020\n1 DON VOLONTAI 20.600 26.600\n1 DON VOLONTAI 1.000 1.006');
  assert.equal(r.total, 21);
});

test('OCR : premier chiffre du magasin mal lu → même identifiant', () => {
  const a = P.findTicketId('Magasin 00512\n05/12/2026\nTicket No 60231');
  const b = P.findTicketId('Magasin 60512\n05/12/2026\nTicket No 60231');
  assert.equal(a.id, b.id);
});
