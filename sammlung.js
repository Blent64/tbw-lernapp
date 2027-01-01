'use strict';

// ---- Lernsammlung: eigene Kategorie mit Fachbegriffen, PDF-Leser, Hochladen und Themenliste ----
// Die Fragen stehen in fragen-sammlung.js. Die PDFs liegen im privaten Speicher bei Supabase.
const LS_BEREICHE = ['Material & Produktion', 'Volkswirtschaft', 'Investition & Finanzierung', 'Software & Digitalisierung',
  'Personal & Führung', 'Marketing', 'Recht & Außenhandel', 'Qualität & Verbesserung', 'Kosten & Rechnungswesen'];
const LS_ARTEN = { begriff: '🔤 Begriffe', mehrteilig: '🧩 Mehrteilig', unterpunkt: '🔍 Einzelne Punkte', alle: 'Alles' };
// Wo auf der Seite die Zeichnung steht (Anteil der Seitenhöhe von oben); ohne Eintrag = ganze Seite
const LS_SKIZZEN = { 4: [.13, .325], 5: [.13, .325], 6: [.13, .325], 15: [.13, .325], 40: [.13, .325], 43: [.13, .325], 46: [.13, .325],
  51: [.13, .27], 74: [.628, .79], 75: [.13, .295], 80: [.13, .295], 82: [.118, .325], 84: [.13, .325],
  27: [.118, .89], 42: [.118, .91], 52: [.118, .81], 53: [.118, .55], 66: [.118, .775], 67: [.118, .775], 76: [.118, .7], 93: [.118, .72] };

// ---- PDFs laden und zeichnen ------------------------------------------
const PdfSammlung = (() => {
  const BASIS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/';
  let liste = null, fehler = '', nutzerId = null;
  const dokumente = new Map(); // Pfad → Promise auf { dok, url, daten }
  let werkzeug = null;
  function skript(src, da) {
    return new Promise((ok, nein) => {
      if (da()) return ok(da());
      const s = document.createElement('script');
      s.src = src; s.onload = () => ok(da()); s.onerror = () => { s.remove(); nein(new Error('Keine Internetverbindung?')); };
      document.head.appendChild(s);
    });
  }
  function pdfjs() {
    if (!werkzeug) werkzeug = skript(BASIS + 'build/pdf.min.js', () => window.pdfjsLib).then(async lib => {
      // Der Helfer muss von der eigenen Adresse kommen, sonst sperrt ihn der Browser
      const r = await fetch(BASIS + 'build/pdf.worker.min.js');
      lib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([await r.text()], { type: 'text/javascript' }));
      return lib;
    }).catch(e => { werkzeug = null; throw e; });
    return werkzeug;
  }
  async function oeffne(daten) {
    const lib = await pdfjs();
    return lib.getDocument({ data: daten, isEvalSupported: false, cMapUrl: BASIS + 'cmaps/', cMapPacked: true, standardFontDataUrl: BASIS + 'standard_fonts/' }).promise;
  }
  async function hole(neu) {
    const ich = Sync.nutzer ? Sync.nutzer.id : null;
    if (ich !== nutzerId) { liste = null; nutzerId = ich; dokumente.clear(); }
    if (!ich) { fehler = 'anmelden'; return []; }
    if (liste && !neu) return liste;
    try {
      const { data, error } = await Sync.pdfListe();
      fehler = error ? (error.code === '42P01' || error.code === 'PGRST205' ? 'einrichten' : 'netz') : '';
      if (error) return [];
      let ab = 1;
      liste = (data || []).map(p => { const q = Object.assign({ ab }, p); ab += p.seiten; return q; });
      return liste;
    } catch (e) { fehler = 'netz'; return []; }
  }
  function dokument(p) {
    if (!dokumente.has(p.pfad)) {
      const v = (async () => {
        const blob = await Sync.pdfLaden(p.pfad);
        const dok = await oeffne(new Uint8Array(await blob.arrayBuffer()));
        return { dok, blob, url: URL.createObjectURL(new Blob([blob], { type: 'application/pdf' })) };
      })();
      v.catch(() => dokumente.delete(p.pfad));
      dokumente.set(p.pfad, v);
    }
    return dokumente.get(p.pfad);
  }
  function gesamt() { return (liste || []).reduce((n, p) => n + p.seiten, 0); }
  function finde(seite) { return (liste || []).find(p => seite >= p.ab && seite < p.ab + p.seiten); }
  // Zeichnet eine Seite (oder einen Ausschnitt davon) in der gewünschten Breite
  async function zeichne(p, seite, breite, ausschnitt) {
    const { dok } = await dokument(p);
    const s = await dok.getPage(seite - p.ab + 1);
    const basis = s.getViewport({ scale: 1 });
    const scale = Math.min(breite * Math.min(window.devicePixelRatio || 1, 2), 2400) / basis.width;
    const [von, bis] = ausschnitt || [0, 1];
    const hoehe = basis.height * scale;
    const c = document.createElement('canvas');
    c.width = Math.round(basis.width * scale); c.height = Math.round(hoehe * (bis - von));
    await s.render({ canvasContext: c.getContext('2d'), viewport: s.getViewport({ scale, offsetY: -hoehe * von }) }).promise;
    return c;
  }
  // Alle PDFs hintereinander in einer Datei
  async function zusammen() {
    const lib = await skript('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js', () => window.PDFLib);
    const ziel = await lib.PDFDocument.create();
    for (const p of liste) {
      const quelle = await lib.PDFDocument.load(await (await dokument(p)).blob.arrayBuffer(), { ignoreEncryption: true });
      for (const s of await ziel.copyPages(quelle, quelle.getPageIndices())) ziel.addPage(s);
    }
    return URL.createObjectURL(new Blob([await ziel.save()], { type: 'application/pdf' }));
  }
  return {
    hole, dokument, gesamt, finde, zeichne, zusammen, oeffne,
    get liste() { return liste || []; },
    get mutter() { return (liste || []).find(p => p.mutter); },
    get fehler() { return fehler; },
  };
})();
function pdfFehlerText() {
  return { anmelden: 'Zum Lesen der PDF bitte zuerst anmelden (oben rechts).', einrichten: 'Der PDF-Bereich ist noch nicht eingerichtet.',
    netz: 'Die PDFs sind gerade nicht erreichbar.' }[PdfSammlung.fehler] || 'Die Mutter-PDF wurde noch nicht hochgeladen.';
}

// ---- PDF-Leser: liegt über der App, damit die angefangene Antwort stehen bleibt ----
const PdfLeser = (() => {
  let el = null, seite = 1, gross = false, lauf = 0, vorher = null;
  async function oeffne(s) {
    Sprache.stopp();
    seite = s || 1; gross = false; lauf++;
    if (!el) {
      vorher = document.activeElement;
      el = document.createElement('div');
      el.className = 'pdf-leser'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Lernsammlung lesen');
      document.body.appendChild(el);
      document.body.style.overflow = 'hidden';
    }
    rahmen('<p class="leer">Lade …</p>');
    el.querySelector('button').focus();
    const meiner = lauf;
    await PdfSammlung.hole();
    if (!el || meiner !== lauf) return;
    if (!PdfSammlung.gesamt()) return rahmen(`<p class="meldung">${esc(pdfFehlerText())}</p>`);
    zeigeSeite();
  }
  function rahmen(inhalt) {
    const n = PdfSammlung.gesamt();
    const p = PdfSammlung.finde(seite);
    el.innerHTML = `<div class="pdf-kopf">
        <strong>📖 ${p ? esc(p.name) : 'Lernsammlung'}</strong>
        <button data-aktion="pdf-zu">✕ Schließen</button>
      </div>
      ${n ? `<div class="pdf-nav">
        <button data-aktion="pdf-blaettern" data-um="-1" ${seite <= 1 ? 'disabled' : ''} aria-label="Seite zurück">←</button>
        <label>Seite <input id="pdf-seite" type="number" inputmode="numeric" min="1" max="${n}" value="${seite}"> von ${n}</label>
        <button data-aktion="pdf-blaettern" data-um="1" ${seite >= n ? 'disabled' : ''} aria-label="Seite vor">→</button>
        <button data-aktion="pdf-gross" aria-pressed="${gross}" aria-label="${gross ? 'Kleiner' : 'Größer'}">${gross ? '🔍−' : '🔍+'}</button>
      </div>` : ''}
      <div class="pdf-blatt">${inhalt}</div>
      <div class="pdf-fuss"></div>`;
  }
  async function zeigeSeite() {
    const meiner = ++lauf;
    seite = Math.max(1, Math.min(PdfSammlung.gesamt(), Math.round(seite) || 1));
    const p = PdfSammlung.finde(seite);
    rahmen('<p class="leer">Lade Seite …</p>');
    const blatt = el.querySelector('.pdf-blatt');
    const breite = Math.min(blatt.clientWidth - 16, 900) * (gross ? 1.9 : 1);
    try {
      const c = await PdfSammlung.zeichne(p, seite, breite);
      if (!el || meiner !== lauf) return;
      c.style.width = breite + 'px';
      c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'Seite ' + seite);
      blatt.replaceChildren(c);
      blatt.scrollTo(0, 0);
      const { url } = await PdfSammlung.dokument(p);
      if (!el || meiner !== lauf) return;
      el.querySelector('.pdf-fuss').innerHTML = `<a href="${url}" target="_blank" rel="noopener">Original-PDF öffnen</a>`;
    } catch (e) {
      if (el && meiner === lauf) blatt.innerHTML = '<p class="meldung">Diese Seite konnte nicht geladen werden. Bitte prüfe deine Internetverbindung.</p>';
    }
  }
  function zu() {
    if (!el) return;
    lauf++; el.remove(); el = null; document.body.style.overflow = '';
    if (vorher && vorher.isConnected) vorher.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => {
    if (!el) return;
    if (e.key === 'Escape') return zu();
    if (e.target.id === 'pdf-seite') return;
    if (e.key === 'ArrowLeft' && seite > 1) { seite--; zeigeSeite(); }
    if (e.key === 'ArrowRight' && seite < PdfSammlung.gesamt()) { seite++; zeigeSeite(); }
  });
  return { oeffne, zu, gehe(s) { if (el) { seite = s; zeigeSeite(); } }, blaettern(um) { seite += um; zeigeSeite(); }, groesse() { gross = !gross; zeigeSeite(); } };
})();

// ---- Zusätze in der Lernsitzung ---------------------------------------
function sammlungVorher(f) {
  if (f.fach !== 'ls') return '';
  return `<p class="stats klein ls-hinweis">${f.typ === 'begriff' ? 'Ein bis zwei einfache Sätze reichen. ' : ''}Du musst nicht wortgleich antworten – danach vergleichst du mit der Musterlösung.</p>
    <div class="ls-hilfen">
      <button data-aktion="ls-lesen" data-seite="${f.seite}">📖 Erst in der PDF nachlesen (Seite ${f.seite})</button>
      ${Vorlesen.knopf('frage-' + f.id)}
    </div>`;
}
function sammlungLoesung(f) {
  if (f.fach !== 'ls') return '';
  const seiten = [f.seite, ...(f.auch || []), ...(f.skizze ? [f.skizze] : [])].filter((s, i, a) => a.indexOf(s) === i);
  return `${f.skizze ? `<div class="pdf-skizze" data-skizze="${f.skizze}"></div>` : ''}
    <p class="stats ls-quelle">Mutter-PDF: ${seiten.map(s => `<button class="link-neutral" data-aktion="ls-lesen" data-seite="${s}">Seite ${s}</button>`).join(' · ')}</p>`;
}
// Zeichnungen aus der PDF in die Lösung einsetzen; ohne PDF bleibt die Lösung einfach ohne Bild
const skizzenSpeicher = new Map();
async function fuelleSkizzen() {
  for (const el of document.querySelectorAll('.pdf-skizze[data-skizze]')) {
    const nr = Number(el.dataset.skizze);
    const setze = () => {
      el.innerHTML = `<button class="skizze" data-aktion="ls-lesen" data-seite="${nr}"><img alt="Zeichnung aus der PDF, Seite ${nr}" src="${skizzenSpeicher.get(nr)}"><span>🔍 Zum Vergrößern antippen</span></button>`;
    };
    if (skizzenSpeicher.has(nr)) { setze(); continue; }
    try {
      await PdfSammlung.hole();
      const p = PdfSammlung.mutter;
      if (!p || nr > p.seiten) continue;
      const c = await PdfSammlung.zeichne(p, nr, 640, LS_SKIZZEN[nr]);
      skizzenSpeicher.set(nr, c.toDataURL('image/png'));
      if (el.isConnected) setze();
    } catch (e) { /* ohne Bild weiter */ }
  }
}

// ---- Ansichten --------------------------------------------------------
function sammlungAuswahl() {
  return SAMMLUNG.filter(f => (filter.lsBereich === 'alle' || f.bereich === filter.lsBereich) && (filter.lsArt === 'alle' || f.art2 === filter.lsArt));
}
function sammlungKachel() {
  const s = statistik(SAMMLUNG);
  return `<section class="pruefung">
    <h2 class="abschnitt">📚 Lernsammlung – Fachbegriffe selbst erklären</h2>
    <p class="stats klein">${s.gesamt} Aufgaben zum Erklären mit eigenen Worten. In der PDF kannst du vorher nachlesen.<br>${quoteText(s)}</p>
    <div class="balken"><span style="width:${s.balken}%"></span></div>
    <div class="knoepfe"><button class="primaer" data-aktion="ls-start">Zur Lernsammlung</button></div>
  </section>`;
}
function sammlungKopf(tab) {
  const seg = (w, t) => `<button class="seg ${tab === w ? 'aktiv' : ''}" data-aktion="ls-tab" data-wert="${w}" aria-pressed="${tab === w}">${t}</button>`;
  return `<button class="zurueck" data-aktion="start">← Übersicht</button>
    <h1>📚 Lernsammlung</h1>
    <div class="segmente zwei ls-tabs" role="group" aria-label="Bereich">${seg('lernen', '✍️ Lernen')}${seg('pdfs', '📄 PDFs & Themen')}</div>`;
}
function zeigeSammlung() {
  ansicht = zeigeSammlung;
  const liste = sammlungAuswahl(), s = statistik(liste);
  const arten = Object.entries(LS_ARTEN).map(([w, t]) =>
    `<button class="seg ${filter.lsArt === w ? 'aktiv' : ''}" data-aktion="ls-art" data-wert="${w}" aria-pressed="${filter.lsArt === w}">${t}</button>`).join('');
  zeige(`${sammlungKopf('lernen')}
    <section class="pruefung">
      <h2 class="abschnitt">Fünf Fragen. Ein Schritt weiter.</h2>
      <p class="stats klein">Zufällig gemischt, noch nie gestellte Fragen zuerst.</p>
      <label class="ls-feld">Thema wählen
        <select id="ls-bereich" class="auswahl"><option value="alle">Alle Themen (${SAMMLUNG.length})</option>${LS_BEREICHE.map(b =>
          `<option value="${escText(b)}" ${filter.lsBereich === b ? 'selected' : ''}>${escText(b)} (${SAMMLUNG.filter(f => f.bereich === b).length})</option>`).join('')}</select>
      </label>
      <div class="segmente vier" role="group" aria-label="Art der Frage">${arten}</div>
      ${s.gesamt ? `<p class="stats ls-stand">${s.gesamt} Aufgaben · ${s.faellig} fällig · ${quoteText(s)}</p>
      <div class="knoepfe">
        <button class="primaer" data-aktion="ls-runde">Fünf Fragen starten</button>
        <button data-aktion="ls-lerne" data-modus="fehler" ${s.fehler ? '' : 'disabled'}>🔁 Fehler wiederholen (${s.fehler})</button>
        <button data-aktion="ls-lerne" data-modus="faellig" ${s.faellig ? '' : 'disabled'}>Alle fälligen (${s.faellig})</button>
      </div>` : '<p class="leer">Für diese Auswahl gibt es keine Aufgaben. Wähle ein anderes Thema oder „Alles“.</p>'}
    </section>
    <section class="pruefung">
      <h2 class="abschnitt">Deine Lernbasis</h2>
      <div class="ls-hilfen"><button data-aktion="ls-lesen" data-seite="1">📖 PDF ansehen</button><button data-aktion="ls-tab" data-wert="pdfs">➕ PDF oder Thema hinzufügen</button></div>
      <p class="stats klein ls-hinweis">Diese Aufgaben sind eine eigene Kategorie und zählen nicht in Querbeet und Rangliste.</p>
    </section>`);
}
let lsMeldung = '', lsThemen = [];
async function zeigeSammlungPdfs() {
  const meine = ansicht = () => zeigeSammlungPdfs();
  const melde = lsMeldung ? `<p class="meldung${lsMeldung.startsWith('✅') ? ' ok' : ''}" role="status">${esc(lsMeldung)}</p>` : '';
  lsMeldung = '';
  const kopf = sammlungKopf('pdfs') + melde;
  if (!Sync.nutzer) return zeige(`${kopf}<p>Melde dich an, um die PDFs zu lesen und neue hinzuzufügen.</p><button class="primaer breit" data-aktion="konto">Anmelden</button>`);
  zeige(`${kopf}<p class="leer">Lade …</p>`);
  const [pdfs, verwalter, themen] = await Promise.all([PdfSammlung.hole(true), Sync.istVerwalter().catch(() => false),
    Promise.resolve(Sync.themenListe()).catch(e => ({ error: e }))]);
  if (ansicht !== meine) return;
  if (PdfSammlung.fehler) return zeige(`${kopf}<p class="meldung">${esc(pdfFehlerText())}</p>`);
  lsThemen = themen.data || [];
  const ich = Sync.nutzer.id, mutter = PdfSammlung.mutter;
  const pdfZeile = p => `<li><div><strong>${p.mutter ? '📘 ' : '📄 '}${esc(p.name)}</strong>
      <small>${p.mutter ? 'Mutter-PDF · ' : ''}${p.seiten} ${p.seiten === 1 ? 'Seite' : 'Seiten'} · in der Sammlung Seite ${p.ab}${p.seiten > 1 ? '–' + (p.ab + p.seiten - 1) : ''}</small></div>
      <div class="ls-zeile-knoepfe"><button data-aktion="ls-lesen" data-seite="${p.ab}">Ansehen</button>
      ${verwalter || p.user_id === ich ? `<button class="link" data-aktion="ls-pdf-weg" data-id="${p.id}">Löschen</button>` : ''}</div></li>`;
  const themaZeile = t => `<li><div><strong>${esc(t.thema)}</strong><small>${esc(t.bereich)}</small>${t.notiz ? `<p>${esc(t.notiz)}</p>` : ''}</div>
      ${verwalter || t.user_id === ich ? `<button class="link" data-aktion="ls-thema-weg" data-id="${t.id}">Löschen</button>` : ''}</li>`;
  const darfHoch = mutter || verwalter;
  zeige(`${kopf}
    <section class="pruefung">
      <h2 class="abschnitt">PDFs der Lernsammlung</h2>
      ${pdfs.length ? `<ul class="ls-liste">${pdfs.map(pdfZeile).join('')}</ul>` : '<p class="leer">Noch keine PDF vorhanden.</p>'}
      ${pdfs.length > 1 ? '<div id="ls-zusammen"><button data-aktion="ls-zusammen">📚 Alles als eine PDF erstellen</button></div>' : ''}
    </section>
    <section class="pruefung">
      <h2 class="abschnitt">${mutter ? 'Neue PDF hinzufügen' : 'Mutter-PDF hochladen'}</h2>
      ${darfHoch ? `<p class="stats klein">${mutter ? 'Sie wird hinten an die Mutter-PDF angehängt und ist für alle Mitglieder lesbar. Fragen dazu entstehen nicht von selbst.' : 'Die erste PDF ist die Mutter-PDF. Alle weiteren werden hinten angehängt.'} Höchstens 50 MB.</p>
      <label class="datei-knopf">PDF auswählen<input id="ls-datei" type="file" accept="application/pdf,.pdf" class="unsichtbar"></label>
      <p id="ls-laeuft" class="stats" role="status"></p>` : '<p class="leer">Zuerst muss der Verwalter die Mutter-PDF hochladen.</p>'}
    </section>
    <section class="pruefung">
      <h2 class="abschnitt">Neues Thema eintragen</h2>
      <form data-form="ls-thema" class="formular">
        <label class="ls-feld">Thema<input name="thema" maxlength="200" required placeholder="z. B. Lieferantenbewertung"></label>
        <label class="ls-feld">Themenbereich<select name="bereich" class="auswahl">${['Noch zuordnen', ...LS_BEREICHE].map(b => `<option>${escText(b)}</option>`).join('')}</select></label>
        <label class="ls-feld">Fragen oder Notizen (freiwillig)<textarea name="notiz" rows="3" maxlength="4000"></textarea></label>
        <button class="primaer">Thema vormerken</button>
      </form>
      <h2 class="abschnitt ls-abstand">📁 Neue Themen (${lsThemen.length})</h2>
      ${themen.error ? '<p class="meldung">Die Themen sind gerade nicht erreichbar.</p>'
        : lsThemen.length ? `<ul class="ls-liste">${lsThemen.map(themaZeile).join('')}</ul><button data-aktion="ls-kopieren">📋 Liste kopieren</button>`
        : '<p class="leer">Noch keine Themen vorgemerkt.</p>'}
    </section>`);
}

// ---- Aktionen ---------------------------------------------------------
async function sammlungHochladen(feld) {
  const datei = feld.files[0];
  if (!datei) return;
  const stand = t => { const e = document.getElementById('ls-laeuft'); if (e) e.textContent = t; };
  const fertig = t => { lsMeldung = t; if (/zeigeSammlungPdfs/.test(String(ansicht))) zeigeSammlungPdfs(); };
  if (datei.size > 50 * 1024 * 1024) { feld.value = ''; return stand('Die Datei ist größer als 50 MB.'); }
  feld.disabled = true;
  stand('Prüfe die PDF …');
  let seiten;
  try { const dok = await PdfSammlung.oeffne(new Uint8Array(await datei.arrayBuffer())); seiten = dok.numPages; dok.destroy(); }
  catch (e) { return fertig(e && e.name === 'PasswordException' ? 'Die PDF ist mit einem Passwort geschützt.' : 'Die Datei konnte nicht als PDF gelesen werden.'); }
  stand('Lade hoch …');
  const name = datei.name.normalize('NFC').replace(/\.pdf$/i, '').slice(0, 120) || 'PDF';
  let fehler;
  try { fehler = await Sync.pdfHochladen(datei, name, seiten, !PdfSammlung.mutter); } catch (e) { fehler = e; }
  fertig(fehler ? 'Das Hochladen hat nicht geklappt: ' + fehler.message : `✅ „${name}“ hinzugefügt (${seiten} Seiten).`);
}
async function sammlungThemaNeu(form) {
  const w = { thema: form.thema.value.trim(), bereich: form.bereich.value, notiz: form.notiz.value.trim() };
  if (!w.thema) return form.thema.focus();
  const knopf = form.querySelector('button');
  knopf.disabled = true;
  let fehler;
  try { fehler = await Sync.themaNeu(w); } catch (e) { fehler = e; }
  if (fehler) { knopf.disabled = false; return alert('Das hat nicht geklappt: ' + fehler.message); } // Eingaben bleiben stehen
  lsMeldung = `✅ „${w.thema}“ vorgemerkt.`;
  zeigeSammlungPdfs();
}
function sammlungRunde() {
  const liste = sammlungAuswahl();
  const faellig = liste.filter(istFaellig);
  const ids = new Set(reihenfolge(faellig.length ? faellig : liste).slice(0, 5));
  starteSitzung(liste.filter(f => ids.has(f.id)), zeigeSammlung);
  if (sitzung) sitzung.nochEine = true;
}
async function sammlungAktion(d, b) {
  switch (d.aktion) {
    case 'ls-start': sitzung = null; zeigeSammlung(); break;
    case 'ls-tab': if (d.wert === 'pdfs') zeigeSammlungPdfs(); else zeigeSammlung(); break;
    case 'ls-art': { filter.lsArt = d.wert; speichereFilter(); const y = window.scrollY; zeigeSammlung(); window.scrollTo(0, y); break; }
    case 'ls-runde': sammlungRunde(); break;
    case 'ls-lerne': starteSitzung(sammlungAuswahl().filter(d.modus === 'fehler' ? istFehler : istFaellig), zeigeSammlung); break;
    case 'ls-lesen': PdfLeser.oeffne(Number(d.seite)); break;
    case 'pdf-zu': PdfLeser.zu(); break;
    case 'pdf-blaettern': PdfLeser.blaettern(Number(d.um)); break;
    case 'pdf-gross': PdfLeser.groesse(); break;
    case 'ls-zusammen':
      b.disabled = true; b.textContent = 'Wird erstellt …';
      try { const url = await PdfSammlung.zusammen(); if (b.isConnected) b.parentElement.innerHTML = `<a class="datei-knopf" href="${url}" download="Lernsammlung-gesamt.pdf">⬇️ Gesamte Lernsammlung speichern</a>`; }
      catch (e) { b.disabled = false; b.textContent = 'Hat nicht geklappt – nochmal versuchen'; }
      break;
    case 'ls-pdf-weg': {
      const p = PdfSammlung.liste.find(x => String(x.id) === d.id);
      if (!p || !confirm(`„${p.name}“ für alle endgültig löschen?${p.mutter ? '\nDas ist die Mutter-PDF: Nachlesen und Bilder gehen danach erst wieder, wenn sie neu hochgeladen ist.' : ''}`)) break;
      const fehler = await Sync.pdfLoeschen(p).catch(e => e);
      lsMeldung = fehler ? 'Das hat nicht geklappt: ' + fehler.message : '✅ PDF gelöscht.';
      if (p.mutter) skizzenSpeicher.clear();
      zeigeSammlungPdfs();
      break;
    }
    case 'ls-thema-weg': {
      if (!confirm('Dieses Thema löschen?')) break;
      const fehler = await Sync.themaLoeschen(Number(d.id)).catch(e => e);
      lsMeldung = fehler ? 'Das hat nicht geklappt: ' + fehler.message : '✅ Thema gelöscht.';
      zeigeSammlungPdfs();
      break;
    }
    case 'ls-kopieren':
      try { await navigator.clipboard.writeText(lsThemen.map(t => `- ${t.thema} (${t.bereich})${t.notiz ? ': ' + t.notiz : ''}`).join('\n')); b.textContent = '✅ Kopiert'; }
      catch (e) { b.textContent = 'Kopieren hat nicht geklappt'; }
      break;
  }
}
