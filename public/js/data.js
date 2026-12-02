/* ------------------------------------------------------------------
   data.js — contenus et données.
   Faits sur SOS : sosve.tn + affiche officielle de la campagne.
   Prix et chiffres collectifs : DÉMO (inventés, affichés comme tels).
------------------------------------------------------------------- */
window.SOS = (function () {
  /* ---------- icônes SVG dessinées à la main ---------- */
  const ICON = {
    stylo: `<svg viewBox="0 0 64 64"><g transform="rotate(-35 32 32)"><rect x="27" y="6" width="10" height="40" rx="3" fill="#0077CC"/><rect x="27" y="6" width="10" height="9" rx="3" fill="#0E0868"/><path d="M27 46h10l-5 12z" fill="#F4D3A3"/><path d="M30.5 54h3l-1.5 4z" fill="#232323"/><rect x="36" y="12" width="2.5" height="16" rx="1" fill="#0E0868"/></g></svg>`,
    cahier: `<svg viewBox="0 0 64 64"><rect x="12" y="8" width="40" height="50" rx="4" fill="#00AEEF"/><rect x="12" y="8" width="8" height="50" rx="3" fill="#0E0868"/><rect x="26" y="20" width="20" height="10" rx="2" fill="#fff"/><path d="M29 24h14M29 27h9" stroke="#0077CC" stroke-width="1.6"/><g fill="#fff">${[14,22,30,38,46].map(y=>`<circle cx="16" cy="${y}" r="1.6"/>`).join('')}</g></svg>`,
    crayons: `<svg viewBox="0 0 64 64"><rect x="8" y="30" width="48" height="26" rx="4" fill="#0E0868"/>${['#C82A45','#F5B700','#00AEEF','#2BA84A','#0077CC'].map((c,i)=>`<rect x="${13+i*8.5}" y="${12+(i%2)*5}" width="6" height="24" rx="1.5" fill="${c}"/><path d="M${13+i*8.5} ${12+(i%2)*5}l3-6 3 6z" fill="${c}"/>`).join('')}<rect x="8" y="30" width="48" height="8" fill="#0E0868"/><text x="32" y="50" text-anchor="middle" font-family="Quicksand,sans-serif" font-weight="700" font-size="9" fill="#fff">COULEURS</text></svg>`,
    livre: `<svg viewBox="0 0 64 64"><path d="M8 14c8-3 16-3 24 2v40c-8-5-16-5-24-2z" fill="#0077CC"/><path d="M56 14c-8-3-16-3-24 2v40c8-5 16-5 24-2z" fill="#00AEEF"/><path d="M32 16v40" stroke="#0E0868" stroke-width="2"/><path d="M13 24c5-1.5 10-1 14 1M13 31c5-1.5 10-1 14 1M37 25c4-2 9-2.5 14-1M37 32c4-2 9-2.5 14-1" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/></svg>`,
    cartable: `<svg viewBox="0 0 64 64"><path d="M24 14a8 8 0 0 1 16 0v4h-4v-4a4 4 0 0 0-8 0v4h-4z" fill="#0E0868"/><rect x="10" y="17" width="44" height="40" rx="10" fill="#0077CC"/><rect x="16" y="34" width="32" height="17" rx="5" fill="#00AEEF"/><rect x="28" y="31" width="8" height="7" rx="2" fill="#F5B700"/><path d="M10 28h44" stroke="#0E0868" stroke-width="2.5"/></svg>`,
    bus: `<svg viewBox="0 0 120 64"><rect x="4" y="10" width="108" height="40" rx="9" fill="#F5B700"/><rect x="4" y="38" width="108" height="5" fill="#0E0868"/>${[0,1,2,3].map(i=>`<rect x="${12+i*21}" y="17" width="16" height="14" rx="3" fill="#E8F7FD"/>`).join('')}<rect x="96" y="17" width="12" height="22" rx="3" fill="#E8F7FD"/><text x="52" y="48.5" text-anchor="middle" font-family="Cairo,sans-serif" font-weight="800" font-size="6" fill="#fff">SOS · ÉCOLE</text><g class="wheel"><circle cx="28" cy="52" r="8" fill="#232323"/><circle cx="28" cy="52" r="3" fill="#ccc"/></g><g class="wheel"><circle cx="90" cy="52" r="8" fill="#232323"/><circle cx="90" cy="52" r="3" fill="#ccc"/></g><rect x="108" y="40" width="5" height="4" rx="1" fill="#C82A45"/></svg>`,
    coeur: `<svg viewBox="0 0 64 64"><path d="M32 54S8 40 8 23a12 12 0 0 1 24-4 12 12 0 0 1 24 4c0 17-24 31-24 31z" fill="#C82A45"/></svg>`,
    sos: `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="26" fill="#0E0868"/><path d="M32 46S18 37 18 27a7 7 0 0 1 14-2 7 7 0 0 1 14 2c0 10-14 19-14 19z" fill="#00AEEF"/></svg>`
  };

  /* ---------- catalogue (prix DÉMO) ---------- */
  const CATALOG = [
    { id: 'stylo',    price: 1,  name: { fr: 'Stylo', ar: 'قلم', en: 'Pen' },                          plural: { fr: 'stylos', ar: 'أقلام', en: 'pens' } },
    { id: 'cahier',   price: 3,  name: { fr: 'Cahier', ar: 'كرّاس', en: 'Notebook' },                  plural: { fr: 'cahiers', ar: 'كرّاسات', en: 'notebooks' } },
    { id: 'crayons',  price: 5,  name: { fr: 'Boîte de crayons', ar: 'علبة أقلام تلوين', en: 'Box of crayons' }, plural: { fr: 'boîtes de crayons', ar: 'علب أقلام تلوين', en: 'boxes of crayons' } },
    { id: 'livre',    price: 8,  name: { fr: 'Livre scolaire', ar: 'كتاب مدرسي', en: 'Schoolbook' },   plural: { fr: 'livres scolaires', ar: 'كتب مدرسية', en: 'schoolbooks' } },
    { id: 'cartable', price: 30, name: { fr: 'Cartable', ar: 'محفظة', en: 'Backpack' },               plural: { fr: 'cartables', ar: 'محافظ', en: 'backpacks' } }
  ];
  const BUS_PRICE = 50000;   // DÉMO : 50 000 DT (50 mille dinars)

  /* ---------- progression collective (DÉMO) ---------- */
  const DEMO = {
    goal: 100000,
    donors: 9876,
    items: { stylo: 2140, cahier: 1890, crayons: 640, livre: 410, cartable: 96 },
    bus: 12650,     // DT déjà mis dans le bus
    free: 4180      // DT laissés au choix de SOS
  };
  const MILESTONES = [
    { at: 0.25, label: { fr: 'Kits scolaires pour 1 000 élèves', ar: 'لوازم مدرسية لـ 1000 تلميذ', en: 'School kits for 1,000 pupils' } },
    { at: 0.50, label: { fr: '500 cartables pour la rentrée', ar: '500 محفظة للعودة المدرسية', en: '500 backpacks for the new school year' } },
    { at: 0.75, label: { fr: 'Coins lecture dans les 4 villages', ar: 'ركن مطالعة في القرى الأربع', en: 'Reading corners in the 4 villages' } },
    { at: 1.00, label: { fr: 'Un bus scolaire sur la route', ar: 'حافلة مدرسية على الطريق', en: 'A school bus on the road' } }
  ];

  /* ---------- citations (slogans publiés par SOS) ---------- */
  const QUOTES = [
    { ar: 'لا ينبغي لأي طفل أن يكبر وحيدًا', tr: { fr: 'Aucun enfant ne devrait grandir seul.', en: 'No child should grow up alone.' }, src: { fr: "SOS Villages d'Enfants, sosve.tn", ar: 'قرى الأطفال SOS، sosve.tn', en: "SOS Children's Villages, sosve.tn" } },
    { ar: 'لأن لكل طفل الحق في عائلة', tr: { fr: 'Parce que chaque enfant a droit à une famille.', en: 'Because every child has the right to a family.' }, src: { fr: "SOS Villages d'Enfants, sosve.tn", ar: 'قرى الأطفال SOS، sosve.tn', en: "SOS Children's Villages, sosve.tn" } },
    { ar: 'دينارك... يساهم في قرايتهم', tr: { fr: 'Votre dinar contribue à leur scolarité.', en: 'Your dinar helps them stay in school.' }, src: { fr: 'Campagne « 1 dinar », affiche officielle', ar: 'حملة «دينار واحد»، الملصق الرسمي', en: '“1 dinar” campaign, official poster' } }
  ];

  /* ---------- faits (sosve.tn) ---------- */
  const FACTS = [
    { n: 14000, suffix: '+', label: { fr: 'enfants et familles accompagnés', ar: 'طفل وعائلة تحت الرعاية', en: 'children and families supported' } },
    { n: 55000, suffix: '+', label: { fr: 'enfants et jeunes soutenus dans leur scolarité ou formation en 2025', ar: 'طفل وشاب دُعموا في دراستهم أو تكوينهم سنة 2025', en: 'children and youth supported in school or training in 2025' } },
    { n: 430, suffix: '', label: { fr: 'enfants réintégrés dans leur famille biologique en 2025', ar: 'طفلاً أُعيد إدماجهم في عائلاتهم البيولوجية سنة 2025', en: 'children reunited with their birth families in 2025' } },
    { n: 4, suffix: '', label: { fr: 'villages : Gammarth, Akouda, Mahrès, Siliana', ar: 'قرى: قمرت، أكودة، المحرس، سليانة', en: 'villages: Gammarth, Akouda, Mahrès, Siliana' } }
  ];

  const STEPS = [
    { t: { fr: 'À la caisse', ar: 'عند الكاسة', en: 'At the checkout' }, d: { fr: "Dans un supermarché partenaire, dites oui au don volontaire : 1 DT ou plus, c'est vous qui choisissez.", ar: 'في متجر شريك، قل نعم للتبرع الاختياري: دينار أو أكثر، أنت من يقرّر.', en: 'In a partner supermarket, say yes to the voluntary donation: 1 DT or more, you decide.' } },
    { t: { fr: 'Sur le ticket', ar: 'على التذكرة', en: 'On the receipt' }, d: { fr: 'Le don apparaît sur votre ticket, sur une ligne « Don volontaire » (souvent abrégée en « DON VOLONTAI »).', ar: 'يظهر التبرع على تذكرتك في سطر «Don volontaire» (غالباً مختصراً «DON VOLONTAI»).', en: 'The donation appears on your receipt on a “Don volontaire” line (often shortened to “DON VOLONTAI”).' } },
    { t: { fr: 'Ici, on vous remercie', ar: 'هنا نشكرك', en: 'Here, we thank you' }, d: { fr: 'Photographiez le ticket. Le site trouve le montant de votre don, une seule fois par ticket.', ar: 'صوّر التذكرة. يجد الموقع مبلغ تبرعك، مرة واحدة لكل تذكرة.', en: 'Take a photo of the receipt. The site finds your donation amount, once per receipt.' } },
    { t: { fr: 'Vous choisissez', ar: 'أنت تختار', en: 'You choose' }, d: { fr: 'Stylo, cahier, livre, cartable ou une part du bus : vous décidez, seul ou avec votre groupe.', ar: 'قلم، كرّاس، كتاب، محفظة أو جزء من الحافلة: أنت تقرّر، وحدك أو مع مجموعتك.', en: 'Pen, notebook, book, backpack or a share of the bus: you decide, alone or with your group.' } }
  ];

  /* ---------- remerciements selon le montant (F3) ---------- */
  const THANKS = [
    { max: 2, title: { fr: 'Merci ! Votre dinar compte.', ar: 'شكراً! دينارك يصنع الفرق.', en: 'Thank you! Your dinar counts.' }, text: { fr: "Un dinar, c'est un stylo dans une trousse. Des milliers de dinars comme le vôtre, et c'est toute une rentrée.", ar: 'دينار واحد يعني قلماً في مقلمة. وآلاف الدنانير مثل دينارك تعني عودة مدرسية كاملة.', en: 'One dinar is a pen in a pencil case. Thousands of dinars like yours make a whole school year.' } },
    { max: 5, title: { fr: "Merci, c'est un vrai cadeau.", ar: 'شكراً، إنها هدية حقيقية.', en: 'Thank you, this is a real gift.' }, text: { fr: 'Avec ce don, un enfant peut ouvrir un cahier neuf le jour de la rentrée.', ar: 'بهذا التبرع، يمكن لطفل أن يفتح كرّاساً جديداً يوم العودة المدرسية.', en: 'With this gift, a child can open a brand-new notebook on the first day of school.' } },
    { max: 10, title: { fr: 'Bravo, vous faites la différence.', ar: 'أحسنت، أنت تصنع الفرق.', en: 'Well done, you make a difference.' }, text: { fr: 'Votre don remplit une trousse entière : de quoi écrire, dessiner et apprendre.', ar: 'تبرعك يملأ مقلمة كاملة: للكتابة والرسم والتعلّم.', en: 'Your gift fills a whole pencil case: enough to write, draw and learn.' } },
    { max: Infinity, title: { fr: 'Un immense merci !', ar: 'شكراً جزيلاً!', en: 'A huge thank you!' }, text: { fr: "Votre générosité offre un livre, et l'envie de continuer l'école.", ar: 'كرمك يهدي كتاباً، والرغبة في مواصلة الدراسة.', en: 'Your generosity gives a book, and the will to stay in school.' } }
  ];
  const thanks = amount => THANKS.find(x => amount < x.max);

  const AVATARS = ['stylo', 'cahier', 'crayons', 'livre', 'cartable', 'bus'];

  return { ICON, CATALOG, BUS_PRICE, DEMO, MILESTONES, QUOTES, FACTS, STEPS, thanks, AVATARS };
})();
