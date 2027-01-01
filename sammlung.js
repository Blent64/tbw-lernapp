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
  // Text aller Seiten für die Suche: je Seite { roh, norm, teile: [{ von, bis, x, y, b, h }] } (Lage als Anteil der Seite)
  const texte = new Map();
  function text(p) {
    if (!texte.has(p.pfad)) {
      const v = (async () => {
        const { dok } = await dokument(p);
        const eine = async nr => {
          const s = await dok.getPage(nr), vp = s.getViewport({ scale: 1 });
          let roh = '';
          const teile = [];
          for (const t of (await s.getTextContent()).items) {
            const str = t.str.normalize('NFC');
            if (str.trim()) {
              const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
              const h = t.height || 10;
              teile.push({ von: roh.length, bis: roh.length + str.length, x: x / vp.width, y: (y - h) / vp.height, b: t.width / vp.width, h: h * 1.25 / vp.height });
            }
            roh += str + (t.hasEOL ? ' ' : '');
          }
          return { roh, norm: suchForm(roh), teile };
        };
        const seiten = [];
        for (let i = 1; i <= dok.numPages; i += 12) {
          seiten.push(...await Promise.all(Array.from({ length: Math.min(12, dok.numPages - i + 1) }, (_, k) => eine(i + k))));
        }
        return seiten;
      })();
      v.catch(() => texte.delete(p.pfad));
      texte.set(p.pfad, v);
    }
    return texte.get(p.pfad);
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
    hole, dokument, text, gesamt, finde, zeichne, zusammen, oeffne,
    get liste() { return liste || []; },
    get mutter() { return (liste || []).find(p => p.mutter); },
    get fehler() { return fehler; },
  };
})();
function pdfFehlerText() {
  return { anmelden: 'Zum Lesen der PDF bitte zuerst anmelden (oben rechts).', einrichten: 'Der PDF-Bereich ist noch nicht eingerichtet.',
    netz: 'Die PDFs sind gerade nicht erreichbar.' }[PdfSammlung.fehler] || 'Die Mutter-PDF wurde noch nicht hochgeladen.';
}

// ---- Begriffssuche in allen PDFs ---------------------------------------
// Groß/klein und Umlautpunkte sind egal; die Länge bleibt gleich, damit die Fundstellen stimmen
function suchForm(t) {
  return Array.from({ length: t.length }, (_, i) => {
    const c = t[i].toLowerCase().normalize('NFD')[0];
    return /\s/.test(c) ? ' ' : c;
  }).join('');
}
function fundstellen(norm, wort) {
  const a = [];
  for (let i = norm.indexOf(wort); i >= 0; i = norm.indexOf(wort, i + wort.length)) a.push([i, i + wort.length]);
  return a;
}
// Treffer: [{ seite, stellen, auszug, erklaert }] – Seiten, auf denen der Begriff erklärt wird, zuerst
async function sucheInPdfs(eingabe) {
  const q = suchForm(eingabe.normalize('NFC')).replace(/\s+/g, ' ').trim();
  const woerter = [...new Set(q.split(' '))].filter(w => w.length > 1);
  const erg = { treffer: [], ohneText: 0, fehler: 0 };
  if (q.length < 2) return erg;
  const alle = [];
  for (const p of PdfSammlung.liste) {
    try { (await PdfSammlung.text(p)).forEach((s, i) => { alle.push({ seite: p.ab + i, s }); if (!s.teile.length) erg.ohneText++; }); }
    catch (e) { erg.fehler++; }
  }
  // Erst der ganze Ausdruck; kommt er nirgends vor, Seiten mit allen einzelnen Wörtern
  const sammle = finde => alle.map(({ seite, s }) => ({ seite, s, stellen: finde(s.norm) })).filter(t => t.stellen.length);
  let roh = sammle(n => fundstellen(n, q));
  if (!roh.length && woerter.length > 1) {
    roh = sammle(n => { const f = woerter.map(w => fundstellen(n, w)); return f.every(x => x.length) ? f.flat().sort((a, b) => a[0] - b[0]) : []; });
  }
  // Begriffe der Lernsammlung kennen ihre Seite: Anfang des Begriffs zählt mehr als mittendrin
  const mutter = PdfSammlung.mutter, rang = new Map();
  if (mutter) for (const f of SAMMLUNG) {
    if (f.art2 !== 'begriff') continue;
    const i = suchForm(f.frage).indexOf(q);
    if (i < 0) continue;
    const r = f.frage.length === q.length ? 3 : i === 0 ? 2 : 1;
    for (const s of [f.seite, ...(f.auch || [])]) rang.set(s, Math.max(rang.get(s) || 0, r));
  }
  erg.treffer = roh.map(({ seite, s, stellen }) => {
    // Auszug an der Stelle, die wie eine Überschrift aussieht (Textstück beginnt mit dem Begriff), sonst die erste
    const [a, b] = stellen.find(([v]) => s.teile.some(t => t.von === v)) || stellen[0];
    const von = Math.max(0, a - 30), bis = Math.min(s.roh.length, b + 90);
    return { seite, stellen, teile: s.teile, rang: rang.get(seite) || 0,
      auszug: [(von ? '…' : '') + s.roh.slice(von, a), s.roh.slice(a, b), s.roh.slice(b, bis) + (bis < s.roh.length ? '…' : '')] };
  }).sort((a, b) => b.rang - a.rang || a.seite - b.seite);
  return erg;
}

// ---- PDF-Leser: liegt über der App, damit die angefangene Antwort stehen bleibt ----
const PdfLeser = (() => {
  let el = null, seite = 1, gross = false, lauf = 0, vorher = null;
  let suchtext = '', fund = null, nr = -1, suchLauf = 0, uhr = null; // fund = Trefferliste, nr = aufgeschlagener Treffer
  async function oeffne(s, suchen) {
    Sprache.stopp();
    seite = s || 1; gross = false; lauf++; suchLauf++;
    suchtext = ''; fund = null; nr = -1;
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
    await zeigeSeite();
    if (suchen && el) el.querySelector('#pdf-suche').focus();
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
      </div>
      <form class="pdf-suchzeile" role="search" data-pdf-suche>
        <input id="pdf-suche" type="search" enterkeyhint="search" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="🔎 Begriff suchen" aria-label="Begriff in der PDF suchen" value="${escText(suchtext)}">
        <button>Suchen</button>
      </form>
      ${fund && nr >= 0 ? `<div class="pdf-treffer">
        <button data-aktion="pdf-treffer" data-um="-1" ${nr <= 0 ? 'disabled' : ''} aria-label="Vorheriger Treffer">↑</button>
        <span>Treffer ${nr + 1} von ${fund.treffer.length}</span>
        <button data-aktion="pdf-treffer" data-um="1" ${nr >= fund.treffer.length - 1 ? 'disabled' : ''} aria-label="Nächster Treffer">↓</button>
        <button data-aktion="pdf-liste">☰ Alle</button>
      </div>` : ''}` : ''}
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
      const halter = document.createElement('div');
      halter.className = 'pdf-halter'; halter.style.width = breite + 'px';
      halter.append(c, ...markierungen());
      blatt.replaceChildren(halter);
      blatt.scrollTo(0, 0);
      const erste = halter.querySelector('mark');
      if (erste) blatt.scrollTo(Math.max(0, erste.offsetLeft - 60), Math.max(0, erste.offsetTop - blatt.clientHeight / 3));
      const { url } = await PdfSammlung.dokument(p);
      if (!el || meiner !== lauf) return;
      el.querySelector('.pdf-fuss').innerHTML = `<a href="${url}" target="_blank" rel="noopener">Original-PDF öffnen</a>`;
    } catch (e) {
      if (el && meiner === lauf) blatt.innerHTML = '<p class="meldung">Diese Seite konnte nicht geladen werden. Bitte prüfe deine Internetverbindung.</p>';
    }
  }
  // Fundstellen auf der Seite farbig hinterlegen
  function markierungen() {
    const t = fund && nr >= 0 ? fund.treffer[nr] : null;
    if (!t || t.seite !== seite) return [];
    return t.stellen.flatMap(([a, b]) => t.teile.filter(s => s.von < b && s.bis > a).map(s => {
      const n = s.bis - s.von, x = Math.max(0, a - s.von) / n, y = Math.min(n, b - s.von) / n;
      const m = document.createElement('mark');
      m.style.cssText = `left:${(s.x + s.b * x) * 100 - .3}%;top:${s.y * 100}%;width:${s.b * (y - x) * 100 + .6}%;height:${s.h * 100}%`;
      return m;
    }));
  }
  function zeigeListe() {
    lauf++; nr = -1;
    const leiste = el.querySelector('.pdf-treffer'); if (leiste) leiste.remove();
    el.querySelector('.pdf-fuss').textContent = '';
    const blatt = el.querySelector('.pdf-blatt');
    const t = fund.treffer, zusatz = (fund.ohneText ? `<p class="stats klein ls-hinweis">${fund.ohneText} ${fund.ohneText === 1 ? 'Seite enthält' : 'Seiten enthalten'} nur Bilder und können nicht durchsucht werden.</p>` : '')
      + (fund.fehler ? '<p class="stats klein ls-hinweis">Ein Teil der PDFs konnte nicht durchsucht werden.</p>' : '');
    blatt.innerHTML = `<div class="pdf-liste">${t.length
      ? `<p class="stats" role="status">„${escText(suchtext.trim())}“ steht auf ${t.length} ${t.length === 1 ? 'Seite' : 'Seiten'}. Tippe auf einen Treffer, um die Seite aufzuschlagen.</p>
        ${t.map((x, i) => `<button data-aktion="pdf-springe" data-nr="${i}"><strong>Seite ${x.seite}</strong>${x.rang ? '<span class="badge">💡 Hier erklärt</span>' : ''}
          <span class="auszug">${escText(x.auszug[0])}<mark>${escText(x.auszug[1])}</mark>${escText(x.auszug[2])}</span></button>`).join('')}`
      : `<p class="leer" role="status">„${escText(suchtext.trim())}“ wurde nicht gefunden. Versuche es mit einem kürzeren Wort oder nur dem Wortanfang.</p>`}${zusatz}</div>`;
    blatt.scrollTo(0, 0);
  }
  async function suche(text, aufschlagen) {
    clearTimeout(uhr);
    suchtext = text;
    const meiner = ++suchLauf;
    if (text.trim().length < 2) { const war = fund; fund = null; nr = -1; if (war) { zurSeite(); } return; }
    lauf++;
    el.querySelector('.pdf-blatt').innerHTML = '<p class="leer" role="status">Suche …</p>';
    const erg = await sucheInPdfs(text);
    if (!el || meiner !== suchLauf) return;
    fund = erg;
    if (aufschlagen && erg.treffer.length) springe(0); else zeigeListe();
  }
  // Suchfeld geleert: wieder die Seite zeigen und im Feld bleiben
  async function zurSeite() { await zeigeSeite(); const f = el && el.querySelector('#pdf-suche'); if (f) f.focus(); }
  function springe(i) { if (!fund || !fund.treffer[i]) return; nr = i; seite = fund.treffer[i].seite; zeigeSeite(); }
  document.addEventListener('input', e => {
    if (e.target.id !== 'pdf-suche') return;
    clearTimeout(uhr);
    const text = e.target.value;
    uhr = setTimeout(() => { if (el) suche(text); }, 350);
  });
  document.addEventListener('submit', e => {
    if (!e.target.matches('[data-pdf-suche]')) return;
    e.preventDefault();
    const feld = e.target.querySelector('input');
    feld.blur(); // Tastatur auf dem Handy schließen
    suche(feld.value, true);
  });
  function zu() {
    if (!el) return;
    lauf++; suchLauf++; clearTimeout(uhr); el.remove(); el = null; document.body.style.overflow = '';
    if (vorher && vorher.isConnected) vorher.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => {
    if (!el) return;
    if (e.key === 'Escape') return zu();
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowLeft' && seite > 1) blaettern(-1);
    if (e.key === 'ArrowRight' && seite < PdfSammlung.gesamt()) blaettern(1);
  });
  // Beim freien Blättern gilt der Treffer der neuen Seite, falls es dort einen gibt
  function gehe(s) { if (!el) return; seite = s; nr = fund ? fund.treffer.findIndex(t => t.seite === s) : -1; zeigeSeite(); }
  function blaettern(um) { gehe(seite + um); }
  return { oeffne, zu, gehe, blaettern, springe, weiter(um) { springe(nr + um); }, liste() { if (fund) zeigeListe(); }, groesse() { gross = !gross; zeigeSeite(); } };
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
      <div class="ls-hilfen"><button data-aktion="ls-lesen" data-seite="1">📖 PDF ansehen</button><button data-aktion="ls-lesen" data-seite="1" data-suchen="1">🔎 Begriff suchen</button><button data-aktion="ls-tab" data-wert="pdfs">➕ PDF oder Thema hinzufügen</button></div>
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
    case 'ls-lesen': PdfLeser.oeffne(Number(d.seite), d.suchen); break;
    case 'pdf-zu': PdfLeser.zu(); break;
    case 'pdf-blaettern': PdfLeser.blaettern(Number(d.um)); break;
    case 'pdf-springe': PdfLeser.springe(Number(d.nr)); break;
    case 'pdf-treffer': PdfLeser.weiter(Number(d.um)); break;
    case 'pdf-liste': PdfLeser.liste(); break;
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
