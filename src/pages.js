// Public site pages (French). Plain HTML, no external assets.

const COMPANY = {
  name: '[Raison sociale]', // ← à compléter
  address: '[Adresse complète], Maroc',
  rc: '[RC]', ice: '[ICE]',
  email: '[contact@votre-domaine.ma]',
};

const CSS = `
:root{--ink:#0f1b33;--muted:#5b6476;--line:#e6e8ee;--bg:#fff;--soft:#f5f7fb;--accent:#16a34a;--accent2:#0ea5e9;--violet:#6d28d9;--radius:18px}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg)}
a{color:inherit}
.wrap{max-width:1140px;margin:0 auto;padding:0 22px}
header.site{position:sticky;top:0;z-index:10;background:rgba(255,255,255,.88);backdrop-filter:saturate(180%) blur(12px);border-bottom:1px solid var(--line)}
header.site .wrap{display:flex;align-items:center;gap:22px;height:68px}
.brandmark{font-weight:800;font-size:22px;letter-spacing:-.5px;text-decoration:none;display:flex;align-items:center;gap:9px}
.brandmark i{width:30px;height:30px;border-radius:9px;background:linear-gradient(135deg,#16a34a,#0ea5e9);display:inline-block;position:relative}
.brandmark i:after{content:"";position:absolute;inset:8px 7px 9px 8px;border:2.5px solid #fff;border-radius:50% 50% 50% 4px}
.brandmark b{color:var(--accent)}
nav.links{display:flex;gap:22px;margin-left:auto;align-items:center}
nav.links a{text-decoration:none;color:var(--muted);font-weight:500;font-size:15px}
nav.links a:hover{color:var(--ink)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:12px;padding:12px 20px;font-weight:650;text-decoration:none;border:0;cursor:pointer;font-size:15px}
.btn.primary{background:var(--ink);color:#fff}.btn.primary:hover{background:#1c2c4d}
.btn.green{background:var(--accent);color:#fff}.btn.green:hover{background:#15803d}
.btn.ghost{background:#fff;border:1px solid var(--line);color:var(--ink)}
nav.links .btn{color:#fff;padding:9px 16px;white-space:nowrap}
@media(max-width:420px){nav.links{gap:12px}nav.links .btn{padding:8px 12px;font-size:14px}}
@media(max-width:760px){nav.links a.hide-m{display:none}}
.hero{padding:76px 0 64px;background:radial-gradient(900px 420px at 85% -10%,rgba(22,163,74,.10),transparent),radial-gradient(700px 380px at 0% 10%,rgba(14,165,233,.08),transparent)}
.hero .wrap{display:grid;grid-template-columns:1.1fr .9fr;gap:48px;align-items:center}
@media(max-width:900px){.hero .wrap{grid-template-columns:1fr}}
.eyebrow{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:650;color:#166534;background:#dcfce7;padding:6px 12px;border-radius:30px}
h1{font-size:clamp(34px,5vw,54px);line-height:1.08;letter-spacing:-1.5px;margin:18px 0 16px}
h1 em{font-style:normal;background:linear-gradient(90deg,#16a34a,#0ea5e9);-webkit-background-clip:text;background-clip:text;color:transparent}
.lead{font-size:19px;color:var(--muted);max-width:560px}
.cta{display:flex;gap:12px;flex-wrap:wrap;margin:26px 0 14px}
.small{font-size:13px;color:var(--muted)}
.mock{background:#0f1b33;border-radius:28px;padding:14px;box-shadow:0 30px 80px rgba(15,27,51,.25);max-width:420px;margin-left:auto;width:100%}
.mock .bar{display:flex;align-items:center;gap:10px;color:#fff;padding:6px 8px 12px}
.mock .av{width:34px;height:34px;border-radius:50%;background:#7c3aed;display:flex;align-items:center;justify-content:center;font-weight:700}
.mock .chat{background:#ece5dd;border-radius:18px;padding:14px;min-height:330px;display:flex;flex-direction:column;gap:8px}
.bub{max-width:82%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;box-shadow:0 1px 1px rgba(0,0,0,.06)}
.bub.out{background:#dcf8c6;margin-left:auto;border-top-right-radius:4px}
.bub.in{background:#fff;border-top-left-radius:4px}
.bub .btns{display:flex;flex-direction:column;gap:4px;margin-top:8px}
.bub .btns span{background:#fff;border-radius:8px;text-align:center;color:#0ea5e9;font-weight:600;padding:6px;font-size:13px}
.bub small{display:block;text-align:right;color:#6b7280;font-size:11px}
.rtl{direction:rtl;text-align:right}
section{padding:72px 0}
section.soft{background:var(--soft)}
h2{font-size:clamp(26px,3.4vw,38px);letter-spacing:-.8px;line-height:1.15;margin:0 0 12px}
.sub{color:var(--muted);font-size:18px;max-width:640px;margin:0 0 36px}
.center{text-align:center}.center .sub{margin-left:auto;margin-right:auto}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
@media(max-width:900px){.grid3{grid-template-columns:1fr}}
.card{background:#fff;border:1px solid var(--line);border-radius:var(--radius);padding:24px}
.card h3{margin:12px 0 6px;font-size:18px}
.card p{margin:0;color:var(--muted);font-size:15px}
.ic{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:22px;background:#ecfdf5}
.steps{counter-reset:s;display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
@media(max-width:900px){.steps{grid-template-columns:1fr}}
.step{position:relative;padding-top:54px}
.step:before{counter-increment:s;content:counter(s);position:absolute;top:0;left:0;width:40px;height:40px;border-radius:50%;background:var(--ink);color:#fff;font-weight:700;display:flex;align-items:center;justify-content:center}
.step h3{margin:0 0 6px}
.step p{margin:0;color:var(--muted)}
.compare{width:100%;border-collapse:collapse;background:#fff;border-radius:var(--radius);overflow:hidden;border:1px solid var(--line)}
.compare th,.compare td{padding:14px 16px;border-bottom:1px solid var(--line);text-align:left;font-size:15px}
.compare th{background:#f8fafc;font-size:13px;color:var(--muted);text-transform:uppercase;letter-spacing:.4px}
.compare td.y{color:#15803d;font-weight:650}.compare td.n{color:#9ca3af}
.plans{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;align-items:stretch}
@media(max-width:900px){.plans{grid-template-columns:1fr}}
.plan{background:#fff;border:1px solid var(--line);border-radius:22px;padding:28px;display:flex;flex-direction:column}
.plan.best{border:2px solid var(--accent);box-shadow:0 18px 50px rgba(22,163,74,.12);position:relative}
.plan.best:before{content:"Le plus choisi";position:absolute;top:-13px;left:24px;background:var(--accent);color:#fff;font-size:12px;font-weight:700;padding:4px 10px;border-radius:20px}
.plan h3{margin:0;font-size:20px}
.price{font-size:42px;font-weight:800;letter-spacing:-1px;margin:14px 0 2px}
.price span{font-size:16px;color:var(--muted);font-weight:500}
.plan ul{list-style:none;padding:0;margin:18px 0 24px;flex:1}
.plan li{padding:7px 0 7px 28px;position:relative;font-size:15px}
.plan li:before{content:"✓";position:absolute;left:0;color:var(--accent);font-weight:800}
.faq details{background:#fff;border:1px solid var(--line);border-radius:14px;padding:16px 20px;margin-bottom:10px}
.faq summary{font-weight:650;cursor:pointer;list-style:none}
.faq summary::-webkit-details-marker{display:none}
.faq summary:after{content:"+";float:right;color:var(--muted);font-size:20px;line-height:1}
.faq details[open] summary:after{content:"–"}
.faq p{color:var(--muted);margin:10px 0 0}
.band{background:linear-gradient(135deg,#0f1b33,#16325c);color:#fff;border-radius:26px;padding:48px;text-align:center}
.band h2{color:#fff}.band p{color:#c7d2e6}
footer{border-top:1px solid var(--line);padding:40px 0;color:var(--muted);font-size:14px}
footer .wrap{display:flex;flex-wrap:wrap;gap:16px 28px;align-items:center}
footer a{text-decoration:none}footer a:hover{color:var(--ink)}
.legal{max-width:820px;padding:56px 22px}
.legal h1{font-size:34px}
.legal h2{font-size:22px;margin-top:34px}
.legal p,.legal li{color:#374151}
.note{background:#fef3c7;color:#92400e;border-radius:12px;padding:12px 16px;font-size:14px}
`;

function layout(title, body, desc = 'Campagnes WhatsApp, inbox et réponses automatiques pour les marques e-commerce au Maroc.') {
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><meta name="description" content="${desc}">
<meta name="theme-color" content="#0f1b33"><style>${CSS}</style></head><body>
<header class="site"><div class="wrap">
  <a class="brandmark" href="/"><i></i><span>Waz<b>ap</b></span></a>
  <nav class="links">
    <a class="hide-m" href="/#fonctionnalites">Fonctionnalités</a>
    <a class="hide-m" href="/tarifs">Tarifs</a>
    <a href="/app#login">Connexion</a>
    <a class="btn primary" href="/app#signup">Essai gratuit</a>
  </nav></div></header>
${body}
<footer><div class="wrap">
  <a class="brandmark" href="/" style="font-size:18px"><i></i><span>Waz<b>ap</b></span></a>
  <a href="/tarifs">Tarifs</a><a href="/conditions">Conditions d'utilisation</a><a href="/confidentialite">Confidentialité</a>
  <span style="margin-left:auto">© ${new Date().getFullYear()} Wazap · ${COMPANY.name}</span>
  <span style="flex-basis:100%;font-size:12px">WhatsApp est une marque de Meta Platforms, Inc. Wazap est un logiciel indépendant qui utilise l'API officielle WhatsApp Business et n'est ni affilié ni approuvé par Meta.</span>
</div></footer></body></html>`;
}

function planCards(PLANS) {
  const feat = {
    starter: ['1 marque', '2 000 contacts', 'Campagnes illimitées', 'Inbox WhatsApp', 'Réponse auto & STOP', 'Support WhatsApp'],
    pro: ['3 marques', '10 000 contacts', 'Tout le plan Starter', 'Statistiques par campagne', '3 membres d’équipe', 'Aide à la configuration Meta'],
    agence: ['10 marques', '50 000 contacts', 'Tout le plan Pro', '10 membres d’équipe', 'Idéal agences & multi-boutiques', 'Accompagnement prioritaire'],
  };
  return Object.entries(PLANS).map(([k, p]) => `
    <div class="plan ${k === 'pro' ? 'best' : ''}">
      <h3>${p.name}</h3>
      <div class="price">${p.price} DH <span>/ mois</span></div>
      <div class="small">Hors frais Meta par message</div>
      <ul>${feat[k].map((f) => `<li>${f}</li>`).join('')}</ul>
      <a class="btn ${k === 'pro' ? 'green' : 'ghost'}" href="/app#signup">Commencer l'essai gratuit</a>
    </div>`).join('');
}

const FAQ = [
  ['Est-ce que mon numéro risque d’être bloqué ?', 'Wazap utilise uniquement l’API officielle WhatsApp Business de Meta, pas d’extension ni d’outil non officiel. Les envois sont espacés automatiquement, la limite journalière de Meta est respectée, et les STOP sont retirés immédiatement. Vous devez contacter uniquement des personnes qui ont accepté de recevoir vos messages.'],
  ['Combien coûtent les messages ?', 'Meta facture chaque message marketing délivré, directement sur votre compte (environ 0,41 DH par message au Maroc en 2026). Les réponses à vos clientes dans les 24h sont gérées séparément par Meta. Wazap affiche le coût estimé avant chaque campagne.'],
  ['De quoi ai-je besoin pour commencer ?', 'Un numéro de téléphone dédié (une carte SIM), un compte Meta Business et un modèle de message (template) approuvé par Meta. Nous vous guidons pas à pas.'],
  ['Puis-je gérer plusieurs marques ?', 'Oui. Chaque marque a son propre numéro WhatsApp, ses clientes, ses campagnes et ses conversations, totalement séparés.'],
  ['Comment se passe le paiement ?', 'Après les 14 jours d’essai, vous réglez l’abonnement par virement ou en espèces et nous activons votre compte. Sans engagement : vous arrêtez quand vous voulez.'],
  ['Mes données sont-elles protégées ?', 'Les accès WhatsApp sont chiffrés, chaque compte est isolé, et vos listes clientes ne sont jamais revendues ni utilisées par Wazap. Voir notre politique de confidentialité.'],
];

function home(PLANS) {
  return layout('Wazap — Vendez plus sur WhatsApp', `
<section class="hero"><div class="wrap">
  <div>
    <span class="eyebrow">● API officielle WhatsApp Business</span>
    <h1>Transformez WhatsApp en <em>machine à commandes</em></h1>
    <p class="lead">Relancez vos anciennes clientes, répondez à toutes les conversations au même endroit et automatisez la prise de commande. Pensé pour les marques e-commerce au Maroc et le paiement à la livraison.</p>
    <div class="cta"><a class="btn green" href="/app#signup">Essai gratuit 14 jours</a><a class="btn ghost" href="/tarifs">Voir les tarifs</a></div>
    <div class="small">Sans carte bancaire · Prix en dirhams · Interface en français</div>
  </div>
  <div class="mock" aria-hidden="true">
    <div class="bar"><div class="av">L</div><div><b>Votre marque</b><div class="small" style="color:#9fb0cf">Compte professionnel</div></div></div>
    <div class="chat">
      <div class="bub out rtl">السلام عليكم فاطمة 💜<br>جبنا ليك الجديد ديالنا ✨ وعندك ثمن خاص غير ليك 🎁
        <div class="btns" dir="ltr"><span>🎁 Duo – 199 DH</span><span>🎁 2 Duo – 360 DH</span><span>STOP</span></div><small>10:02</small></div>
      <div class="bub in">🎁 2 Duo – 360 DH<small>10:05</small></div>
      <div class="bub out rtl">زوين 💜 عطينا السمية، المدينة والعنوان 🚚<small>10:05 · réponse automatique</small></div>
      <div class="bub in">Fatima Zahra, Casablanca, Maarif…<small>10:07</small></div>
    </div>
  </div>
</div></section>

<section id="fonctionnalites"><div class="wrap">
  <div class="center"><h2>Tout ce qu'il faut pour vendre sur WhatsApp</h2>
  <p class="sub">Les fonctions des grands outils internationaux, avec un prix et une utilisation adaptés aux marques marocaines.</p></div>
  <div class="grid3">
    <div class="card"><div class="ic">📣</div><h3>Campagnes ciblées</h3><p>Envoyez une offre à un groupe (VIP, anciennes clientes…). Coût affiché avant l'envoi, envoi automatique par vagues.</p></div>
    <div class="card"><div class="ic">💬</div><h3>Inbox d'équipe</h3><p>Toutes les réponses au même endroit, sur ordinateur ou téléphone, avec réponses rapides en darija.</p></div>
    <div class="card"><div class="ic">⚡</div><h3>Réponse automatique</h3><p>Dès qu'une cliente clique sur l'offre, Wazap lui demande nom, ville et adresse. Vous ne ratez plus aucune commande.</p></div>
    <div class="card"><div class="ic">🧹</div><h3>Import & nettoyage</h3><p>Importez vos clientes depuis Shopify, YouCan ou Excel. Numéros corrigés (06, +212, 00212), doublons fusionnés.</p></div>
    <div class="card"><div class="ic">🛡️</div><h3>Protection du numéro</h3><p>Limite journalière Meta respectée, pause automatique en cas d'erreur, gestion du STOP : votre numéro reste sain.</p></div>
    <div class="card"><div class="ic">🏷️</div><h3>Multi-marques</h3><p>Gérez plusieurs marques depuis un seul compte, chacune avec son numéro, ses clientes et ses statistiques.</p></div>
  </div>
</div></section>

<section class="soft"><div class="wrap">
  <h2>Opérationnel en 3 étapes</h2><p class="sub">Nous vous accompagnons pour la configuration Meta.</p>
  <div class="steps">
    <div class="step"><h3>Connectez votre numéro</h3><p>Ajoutez votre marque et votre numéro WhatsApp Business officiel (API Meta).</p></div>
    <div class="step"><h3>Importez vos clientes</h3><p>Glissez votre fichier CSV. Wazap nettoie les numéros et crée vos groupes.</p></div>
    <div class="step"><h3>Lancez et vendez</h3><p>Lancez votre campagne, suivez les réponses et confirmez les commandes dans l'inbox.</p></div>
  </div>
</div></section>

<section><div class="wrap">
  <div class="center"><h2>Pourquoi Wazap ?</h2><p class="sub">Comparé aux autres façons d'envoyer des messages en masse.</p></div>
  <table class="compare">
    <tr><th></th><th>Wazap</th><th>Outils internationaux</th><th>Extensions « bulk sender »</th></tr>
    <tr><td>API officielle Meta</td><td class="y">Oui</td><td class="y">Oui</td><td class="n">Non : risque de blocage</td></tr>
    <tr><td>Prix</td><td class="y">dès 199 DH / mois</td><td>40 à 100 $ / mois</td><td>Faible, mais numéro en danger</td></tr>
    <tr><td>Darija & paiement à la livraison</td><td class="y">Pensé pour</td><td class="n">Non</td><td class="n">Non</td></tr>
    <tr><td>Support</td><td class="y">WhatsApp, en français / darija</td><td>Anglais</td><td class="n">Aucun</td></tr>
  </table>
</div></section>

<section class="soft"><div class="wrap">
  <div class="center"><h2>Des tarifs simples, en dirhams</h2><p class="sub">14 jours d'essai gratuit. Sans engagement.</p></div>
  <div class="plans">${planCards(PLANS)}</div>
</div></section>

<section><div class="wrap faq" style="max-width:820px">
  <h2 class="center">Questions fréquentes</h2><div style="height:16px"></div>
  ${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}
</div></section>

<section style="padding-top:0"><div class="wrap"><div class="band">
  <h2>Prêt à relancer vos clientes ?</h2><p>Créez votre compte en 1 minute et testez Wazap gratuitement pendant 14 jours.</p>
  <div class="cta" style="justify-content:center"><a class="btn green" href="/app#signup">Créer mon compte gratuit</a></div>
</div></div></section>`);
}

function pricing(PLANS) {
  return layout('Tarifs — Wazap', `
<section class="hero" style="padding-bottom:30px"><div class="wrap" style="display:block;text-align:center">
  <h1 style="margin-top:0">Des tarifs simples, <em>en dirhams</em></h1>
  <p class="lead" style="margin:0 auto">14 jours d'essai gratuit sur toutes les fonctions. Sans carte bancaire, sans engagement.</p>
</div></section>
<section style="padding-top:20px"><div class="wrap">
  <div class="plans">${planCards(PLANS)}</div>
  <div style="height:30px"></div>
  <div class="card"><h3 style="margin-top:0">Frais Meta (WhatsApp)</h3>
  <p>Meta facture chaque message marketing délivré directement sur votre compte Meta Business, en plus de l'abonnement Wazap : environ <b>0,41 DH par message</b> au Maroc (tarif Meta d'octobre 2026, susceptible d'évoluer). Wazap affiche toujours le coût estimé avant l'envoi.</p></div>
  <div style="height:16px"></div>
  <div class="card"><h3 style="margin-top:0">Paiement</h3>
  <p>À la fin de l'essai, réglez par virement bancaire ou en espèces ; votre compte est activé le jour même. Facture fournie sur demande.</p></div>
</div></section>
<section class="soft"><div class="wrap faq" style="max-width:820px">
  <h2 class="center">Questions fréquentes</h2><div style="height:16px"></div>
  ${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}
</div></section>`, 'Tarifs Wazap en dirhams : Starter, Pro et Agence. 14 jours d’essai gratuit.');
}

function terms() {
  return layout("Conditions d'utilisation — Wazap", `<div class="wrap legal">
<p class="note">Modèle à compléter (informations entre crochets) et à faire valider par un juriste avant la commercialisation.</p>
<h1>Conditions générales d'utilisation</h1>
<p>Dernière mise à jour : ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
<h2>1. Éditeur</h2>
<p>Le service Wazap est édité par ${COMPANY.name}, ${COMPANY.address}, RC ${COMPANY.rc}, ICE ${COMPANY.ice}. Contact : ${COMPANY.email}.</p>
<h2>2. Objet</h2>
<p>Wazap est un logiciel en ligne permettant aux entreprises (« le Client ») de gérer des campagnes de messages, des conversations et des réponses automatiques via l'API officielle WhatsApp Business fournie par Meta Platforms, Inc. Wazap n'est ni affilié ni approuvé par Meta.</p>
<h2>3. Compte et accès</h2>
<p>Le Client garantit l'exactitude des informations fournies à l'inscription et la confidentialité de ses identifiants. Il est responsable de toute activité réalisée depuis son compte et des accès Meta (numéro, jetons d'accès) qu'il connecte au service.</p>
<h2>4. Essai, abonnement et paiement</h2>
<p>Un essai gratuit de 14 jours est proposé. À son terme, l'envoi de messages est suspendu jusqu'au paiement de l'abonnement choisi (Starter, Pro ou Agence), payable mensuellement d'avance par virement ou en espèces. L'abonnement est sans engagement et peut être arrêté à tout moment ; le mois entamé reste dû. Les frais de messagerie facturés par Meta sont à la charge exclusive du Client et réglés directement à Meta.</p>
<h2>5. Utilisation acceptable</h2>
<ul>
<li>Le Client ne contacte que des personnes ayant accepté de recevoir ses messages (clientes existantes, consentement recueilli) et respecte immédiatement toute demande d'arrêt (STOP).</li>
<li>Le Client respecte les politiques de Meta (WhatsApp Business Policy et Commerce Policy), la loi marocaine n° 09-08 relative à la protection des personnes physiques à l'égard du traitement des données à caractère personnel, et toute réglementation applicable.</li>
<li>Sont interdits : le spam, les contenus trompeurs, illégaux, haineux ou à caractère sexuel, ainsi que la vente de produits interdits par Meta.</li>
</ul>
<p>En cas de manquement, l'éditeur peut suspendre le compte sans préavis. Les décisions de Meta (limitation, blocage d'un numéro ou d'un compte) ne relèvent pas de l'éditeur.</p>
<h2>6. Données du Client</h2>
<p>Le Client reste propriétaire de ses données (listes de contacts, messages). Pour ces données, le Client est responsable de traitement et l'éditeur agit en qualité de sous-traitant, uniquement pour fournir le service. Voir la <a href="/confidentialite">politique de confidentialité</a>.</p>
<h2>7. Disponibilité et responsabilité</h2>
<p>L'éditeur met en œuvre des moyens raisonnables pour assurer la disponibilité du service, sans garantie d'absence d'interruption. Le service dépend de prestataires tiers (Meta, Cloudflare). La responsabilité de l'éditeur est limitée au montant payé par le Client au cours des trois derniers mois. L'éditeur n'est pas responsable des résultats commerciaux des campagnes.</p>
<h2>8. Résiliation</h2>
<p>Le Client peut fermer son compte à tout moment en écrivant à ${COMPANY.email}. Ses données sont supprimées dans un délai de 30 jours, sauf obligation légale de conservation.</p>
<h2>9. Droit applicable</h2>
<p>Les présentes conditions sont soumises au droit marocain. Tout litige relève des tribunaux compétents de [Ville].</p>
</div>`);
}

function privacy() {
  return layout('Politique de confidentialité — Wazap', `<div class="wrap legal">
<p class="note">Modèle à compléter et à faire valider par un juriste. Une déclaration ou demande d'autorisation auprès de la CNDP peut être nécessaire.</p>
<h1>Politique de confidentialité</h1>
<p>Dernière mise à jour : ${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
<h2>1. Qui sommes-nous ?</h2>
<p>${COMPANY.name}, ${COMPANY.address} (« nous »), édite Wazap. Contact pour toute question relative aux données : ${COMPANY.email}.</p>
<h2>2. Données que nous traitons</h2>
<ul>
<li><b>Données de compte</b> (en tant que responsable de traitement) : nom, email, entreprise, téléphone, mot de passe (stocké de façon chiffrée et irréversible), journaux de connexion.</li>
<li><b>Données des clients de nos utilisateurs</b> (en tant que sous-traitant) : noms, numéros de téléphone, groupes, messages WhatsApp échangés, statuts de livraison des messages. Ces données sont importées ou générées par nos utilisateurs, qui en restent responsables.</li>
<li><b>Accès Meta</b> : identifiants de numéro et jetons d'accès WhatsApp, conservés chiffrés.</li>
</ul>
<h2>3. Finalités</h2>
<p>Fournir le service (envoi et réception de messages, statistiques), sécuriser les comptes, assurer le support et la facturation. Nous ne vendons ni ne louons aucune donnée, et n'utilisons pas les listes de contacts de nos utilisateurs pour nos propres besoins.</p>
<h2>4. Destinataires et hébergement</h2>
<p>Les données sont hébergées par Cloudflare, Inc. (infrastructure Workers et D1) et transmises à Meta Platforms, Inc. pour l'acheminement des messages WhatsApp. Ces prestataires peuvent traiter des données hors du Maroc ; nous nous appuyons sur leurs engagements contractuels de protection des données.</p>
<h2>5. Durée de conservation</h2>
<p>Les données sont conservées pendant la durée de l'abonnement, puis supprimées dans un délai de 30 jours après la fermeture du compte, sauf obligation légale.</p>
<h2>6. Sécurité</h2>
<p>Connexions chiffrées (HTTPS), mots de passe hachés, jetons d'accès chiffrés, isolation des données entre comptes, limitation des tentatives de connexion.</p>
<h2>7. Vos droits</h2>
<p>Conformément à la loi n° 09-08, vous disposez d'un droit d'accès, de rectification et d'opposition. Les personnes contactées par nos utilisateurs peuvent répondre « STOP » à tout moment ou s'adresser directement à l'entreprise qui les a contactées. Pour exercer vos droits : ${COMPANY.email}.</p>
</div>`);
}

function notFound() {
  return layout('Page introuvable — Wazap', `<section class="hero"><div class="wrap" style="display:block;text-align:center">
<h1>Page introuvable</h1><p class="lead" style="margin:0 auto">Cette page n'existe pas.</p>
<div class="cta" style="justify-content:center"><a class="btn primary" href="/">Retour à l'accueil</a></div></div></section>`);
}

export function sitePage(path, PLANS) {
  switch (path) {
    case '/': return home(PLANS);
    case '/tarifs': return pricing(PLANS);
    case '/conditions': return terms();
    case '/confidentialite': return privacy();
    case '/404': return notFound();
    default: return null;
  }
}
