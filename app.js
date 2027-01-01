'use strict';

// ---- Rechenaufgaben werden komplett ausgeblendet ----
// Die App soll Theoriewissen für unterwegs abfragen. Die Aufgaben bleiben in den Dateien (art: 'rechnen'),
// erscheinen aber nirgends.
for (let i = FRAGEN.length - 1; i >= 0; i--) {
  if (FRAGEN[i].art === 'rechnen') FRAGEN.splice(i, 1);
}

// Schaubilder automatisch zu passenden Themen in der Lösung zeigen
const THEMENBILDER = {
  "mpa|Incoterms": "bilder/incoterms.svg",
  "mpa|Produktlebenszyklus": "bilder/produktlebenszyklus.svg",
  "mpa|ABC-/XYZ-Analyse": "bilder/abc-xyz-matrix.svg",
  "pm|Arbeitsrecht": "bilder/pm-rangfolge.png",
  "pm|Führungsstile": "bilder/pm-verhaltensgitter.png",
  "pm|Gruppen und Teams": "bilder/pm-teamphasen.png",
  "pm|Motivation nach Maslow": "bilder/pm-maslow.png",
  "pm|Personalbedarf": "bilder/pm-personalbedarf.png",
  "pm|Personalentwicklung": "bilder/pm-personalentwicklung.png",
  "pm|Soziogramm": "bilder/pm-soziogramm.png",
  "uf|Aufbauorganisation": "bilder/uf-leitungssysteme.png",
  "uf|Balanced Scorecard": "bilder/uf-balanced-scorecard.png",
  "uf|GAP-Analyse": "bilder/uf-gap.png",
  "uf|Leitbild und Vision": "bilder/uf-zielpyramide.png",
  "uf|Netzplan und Gantt": "bilder/uf-netzplan.png",
  "uf|Projekt-Grundlagen": "bilder/uf-magisches-dreieck.png",
  "uf|Regelkreise und Phasenmodelle": "bilder/uf-regelkreise.png",
  "uf|SWOT-Analyse": "bilder/uf-swot.png",
  "uf|Szenario-Technik": "bilder/uf-szenario.png",
  "uf|Veränderung nach Lewin": "bilder/uf-lewin.png",
  "iuk|Cloud Computing": "bilder/iuk-cloud.png",
  "iuk|Datensicherung": "bilder/iuk-datensicherung.png",
  "iuk|ERP und CRM": "bilder/iuk-erp.png",
  "iuk|Netzwerke": "bilder/iuk-netzformen.png",
  "iuk|Softwareeinführung": "bilder/iuk-softwareeinfuehrung.png",
  "iuk|Softwareentwicklung": "bilder/iuk-vorgehensmodelle.png",
  "iuk|VPN": "bilder/iuk-vpn.png",
};
for (const f of FRAGEN) {
  const b = THEMENBILDER[f.fach + "|" + f.thema];
  if (b && !f.antwortBild && f.bild !== b) f.antwortBild = b;
}

// ---- Einstellungen ----------------------------------------------------
const PRUEFUNGEN = [
  { name: 'Teil 1', datum: '2027-02-24', faecher: ['vwl', 'rewe', 'fi', 'mpa'] },
  { name: 'Teil 2', datum: '2027-03-03', faecher: ['pm', 'uf', 'iuk'] },
];
const FAECHER = {
  vwl: 'Volkswirtschaftslehre',
  rewe: 'Rechnungswesen',
  fi: 'Finanzierung und Investition',
  mpa: 'Material-, Produktions- und Absatzwirtschaft',
  pm: 'Personalmanagement',
  uf: 'Unternehmensführung',
  iuk: 'Informations- und Kommunikationstechniken',
};
// Wiederholungsabstand in Tagen je Lernstufe (Karteikasten-Prinzip)
const INTERVALLE = [0, 1, 2, 4, 8, 16];
const SPEICHER_KEY = 'tbw-fortschritt-v2';
const FILTER_KEY = 'tbw-filter-v1';

const app = document.getElementById('app');

// ---- Speichern & Datum ------------------------------------------------
// Aufbau: { karten: { [frageId]: { box, faellig, t } }, reset: Zeitstempel }
function ladeFortschritt() {
  try {
    const d = JSON.parse(localStorage.getItem(SPEICHER_KEY));
    if (d && d.karten) return d;
  } catch (e) { /* kaputte Daten ignorieren */ }
  return { karten: {}, reset: 0 };
}
function speichereFortschritt() {
  try { localStorage.setItem(SPEICHER_KEY, JSON.stringify(fortschritt)); } catch (e) { /* z. B. privater Modus */ }
  Sync.planeUpload();
}
let fortschritt = ladeFortschritt();

// Auswahl: Lernform (Karteikarten / Multiple Choice / Fachbegriffe)
let filter = { form: 'alle', art: 'alle', eingabe: 'an', erklaer: 'fach', querbeet: 'alle', qteil: 'alle', lsBereich: 'alle', lsArt: 'alle' };
try { filter = Object.assign(filter, JSON.parse(localStorage.getItem(FILTER_KEY)) || {}); } catch (e) { /* egal */ }
filter.art = 'alle'; // Rechnen-Auswahl gibt es nicht mehr
// Querbeet: Frageart und Prüfungsteil, unabhängig von der Auswahl oben
function passtQuerbeet(f) {
  const teil = PRUEFUNGEN.find(p => p.name === filter.qteil);
  return (!teil || teil.faecher.includes(f.fach)) && (filter.querbeet === 'alle' || f.typ === filter.querbeet);
}
function speichereFilter() { try { localStorage.setItem(FILTER_KEY, JSON.stringify(filter)); } catch (e) { /* egal */ } }

// Aktuelle Ansicht neu zeichnen, z. B. wenn neue Daten vom Server kommen
let ansicht = null;
function aktualisiereAnsicht() { if (!sitzung && ansicht) ansicht(); }

function heute() { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
function isoLokal(d) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function plusTage(n) { const d = heute(); d.setDate(d.getDate() + n); return d; }
function ausIso(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); }
function tageBis(iso) { return Math.round((ausIso(iso) - heute()) / 86400000); }
function formatDatum(iso) {
  return ausIso(iso).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

// ---- Hilfsfunktionen --------------------------------------------------
function esc(s) {
  return String(s)
    .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
    .replace(/\n/g, '<br>');
}
// Für Textfelder: escapen ohne Zeilenumbrüche in <br> zu verwandeln
function escText(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---- Eigene Antwort prüfen (Schlüsselbegriffe) ------------------------
const STOPPWOERTER = new Set(('aber alle allem allen aller alles also andere anderen anderer anderes auch auf aus bei beim bzw dabei damit dann darf dass dadurch daher dem den denen der des dessen die dies diese diesem diesen dieser dieses doch durch eine einem einen einer eines etwa gegen hier ihre ihren immer jede jedem jeden jeder jedes kann keine keinen mehr muss nach nicht noch nur oder ohne sehr sich sind sobald soll sowie ueber unter usw viel vom von vor wenn werden wird weil welche welcher welches wie zum zur zwischen haben hat ist sein seine seiner bleibt gibt beispiel beispiele also etwa wieder werden wurde jeweils sowie insbesondere ebenso z.b entsteht entstehen wenig weniger selbst schafft schaffen ueberlassen bleiben sollen sollte laesst lassen machen macht liegt liegen kommt kommen gehen geht stehen steht werden zuerst danach dafuer davon darf duerfen koennen moeglich moeglichst gleich gleiche ganze ganzen einzelne einzelnen bestimmte bestimmten genau grossen kleine kleinen hohe hoher hohen').split(' '));
function normal(s) {
  return s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
}
function zerlege(s) {
  return s.split(/[^A-Za-zÄÖÜäöüß0-9.,]+/)
    .map(w => w.replace(/^[.,]+|[.,]+$/g, ''))
    .filter(Boolean)
    .map(w => /^\d/.test(w) ? { roh: w, n: w.replace(/\.(?=\d{3}\b)/g, '') } : { roh: w, n: normal(w) });
}
// Nur die wichtigsten Begriffe: Fachwörter (Großschreibung, lang) und Zahlen, höchstens 8
const MAX_BEGRIFFE = 8;
function schluesselbegriffe(antwort) {
  const gesehen = new Map();
  zerlege(antwort).forEach(({ roh, n }, pos) => {
    const zahl = /^\d/.test(n);
    if (zahl ? n.replace(/\D/g, '').length < 2 : (n.length < 5 || STOPPWOERTER.has(n))) return;
    const stamm = zahl ? n : n.slice(0, 6);
    if (gesehen.has(stamm)) { gesehen.get(stamm).anzahl++; return; }
    const gewicht = (zahl ? 6 : 0) + (/^[A-ZÄÖÜ]/.test(roh) ? 4 : 0) + Math.min(roh.length, 14) / 2;
    gesehen.set(stamm, { stamm, wort: roh, n, pos, gewicht, anzahl: 1 });
  });
  return [...gesehen.values()]
    .sort((a, b) => (b.gewicht + b.anzahl * 2) - (a.gewicht + a.anzahl * 2))
    .slice(0, MAX_BEGRIFFE)
    .sort((a, b) => a.pos - b.pos);
}
function pruefeAntwort(eingabe, antwort) {
  const begriffe = schluesselbegriffe(antwort);
  const meine = zerlege(eingabe).map(w => w.n);
  const treffer = begriffe.map(b => Object.assign({}, b, {
    ok: /^\d/.test(b.stamm)
      ? meine.includes(b.n)
      : meine.some(w => w.startsWith(b.stamm.slice(0, 5)) || (w.length >= 5 && b.n.includes(w))),
  }));
  const gefunden = treffer.filter(t => t.ok).length;
  // Großzügig: Wer gut 40 % der Schlüsselbegriffe trifft, hat meist den Kern – das gibt die volle Punktzahl
  const noetig = Math.max(2, Math.ceil(treffer.length * 0.4));
  const prozent = treffer.length ? Math.min(100, Math.round(gefunden / noetig * 100)) : 0;
  const stufe = prozent >= 65 ? 'gut' : prozent >= 40 ? 'mittel' : 'schwach';
  const titel = { gut: '👍 Sieht gut aus', mittel: '🤏 Teilweise richtig', schwach: '✗ Da fehlt noch einiges' }[stufe];
  return { treffer, gefunden, gesamt: treffer.length, prozent, stufe, titel, vorschlag: stufe === 'gut' };
}

// Notenschlüssel der IHK (100-Punkte-Skala)
function ihkNote(p) {
  if (p >= 92) return { note: 1, text: 'sehr gut' };
  if (p >= 81) return { note: 2, text: 'gut' };
  if (p >= 67) return { note: 3, text: 'befriedigend' };
  if (p >= 50) return { note: 4, text: 'ausreichend' };
  if (p >= 30) return { note: 5, text: 'mangelhaft' };
  return { note: 6, text: 'ungenügend' };
}
function noteText(p) { const n = ihkNote(p); return `<span class="note note-${n.note}">${p} % · Note ${n.note} (${n.text})</span>`; }
// Urteil der KI großzügig aus den Punkten ableiten (ab 65 % gilt die Antwort als richtig)
function kiUrteil(k) { return k.punkte >= 65 ? 'richtig' : k.punkte >= 40 ? 'teilweise' : 'falsch'; }

// ---- Spracheingabe (falls der Browser sie unterstützt) ----------------
const Sprache = (() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null;
  function stopp() { if (rec) rec.stop(); }
  function umschalten(feld, knopf) {
    if (rec) return stopp();
    rec = new SR();
    rec.lang = 'de-DE'; rec.continuous = true; rec.interimResults = true;
    const basis = feld.value.trim();
    rec.onresult = e => {
      let t = '';
      for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript + ' ';
      feld.value = (basis ? basis + ' ' : '') + t.trim();
      if (sitzung) sitzung.eingabe = feld.value;
    };
    rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') alert('Bitte erlaube der Seite den Zugriff aufs Mikrofon – oder nutze das 🎤 auf deiner Tastatur.'); };
    rec.onend = () => { rec = null; knopf.textContent = '🎤 Sprechen'; knopf.classList.remove('aktiv'); };
    try { rec.start(); knopf.textContent = '⏹ Stopp'; knopf.classList.add('aktiv'); }
    catch (e) { rec = null; }
  }
  return { verfuegbar: !!SR, umschalten, stopp };
})();

// ---- Vorlesen (Sprachausgabe des Browsers, kostenlos) -----------------
const Vorlesen = (() => {
  const syn = window.speechSynthesis;
  const verfuegbar = !!syn && 'SpeechSynthesisUtterance' in window;
  let aktiv = null;
  const GUT = /google|premium|enhanced|natural|online|neural|siri/i;
  let gewaehlt = '', tempo = 1;
  try { gewaehlt = localStorage.getItem('tbw-stimme') || ''; tempo = Number(localStorage.getItem('tbw-tempo')) || 1; } catch (e) { /* egal */ }
  // Deutsche Stimmen, die natürlich klingenden zuerst
  function stimmen() {
    if (!verfuegbar) return [];
    const de = syn.getVoices().filter(v => /^de/i.test(v.lang));
    return de.sort((a, b) => (GUT.test(b.name) - GUT.test(a.name)) || a.name.localeCompare(b.name));
  }
  function stimme() {
    const alle = stimmen();
    return alle.find(v => v.name === gewaehlt) || alle[0] || null;
  }
  function waehle(name) { gewaehlt = name; try { localStorage.setItem('tbw-stimme', name); } catch (e) { /* egal */ } }
  function setzeTempo(t) { tempo = t; try { localStorage.setItem('tbw-tempo', String(t)); } catch (e) { /* egal */ } }
  // Zeichen und Abkürzungen so umschreiben, dass sie gut vorgelesen werden
  function aufbereiten(t) {
    return t
      .replace(/z\.\s?B\./g, 'zum Beispiel').replace(/bzw\./g, 'beziehungsweise').replace(/ggf\./g, 'gegebenenfalls')
      .replace(/d\.\s?h\./g, 'das heißt').replace(/u\.\s?a\./g, 'unter anderem').replace(/usw\./g, 'und so weiter')
      .replace(/inkl\./g, 'inklusive').replace(/max\./g, 'maximal').replace(/mind\./g, 'mindestens').replace(/ca\./g, 'circa')
      .replace(/÷/g, ' geteilt durch ').replace(/×/g, ' mal ').replace(/ − /g, ' minus ').replace(/ \+ /g, ' plus ')
      .replace(/ = /g, ' gleich ').replace(/→/g, ', also ').replace(/≥/g, ' mindestens ').replace(/≤/g, ' höchstens ')
      .replace(/(\d)\s?%/g, '$1 Prozent').replace(/€/g, ' Euro').replace(/\^/g, ' hoch ');
  }
  // In kurze Stücke teilen: manche Browser brechen lange Texte sonst ab
  function stuecke(t) {
    return aufbereiten(t).split(/\n+/).flatMap(z => z.match(/[^.!?;:]+[.!?;:]*/g) || []).map(s => s.trim()).filter(Boolean);
  }
  function knoepfe() {
    document.querySelectorAll('[data-aktion="vorlesen"]').forEach(b => {
      const an = b.dataset.ziel === aktiv;
      b.textContent = an ? '⏹ Stopp' : '🔊 Vorlesen';
      b.classList.toggle('aktiv', an);
    });
  }
  function stopp() { if (!verfuegbar) return; aktiv = null; syn.cancel(); knoepfe(); }
  function sprich(ziel, text) {
    if (!verfuegbar) return;
    if (aktiv === ziel) return stopp();
    syn.cancel();
    aktiv = ziel;
    const teile = stuecke(text), v = stimme();
    teile.forEach((teil, i) => {
      const u = new SpeechSynthesisUtterance(teil);
      u.lang = 'de-DE'; if (v) u.voice = v; u.rate = tempo;
      if (i === teile.length - 1) u.onend = () => { if (aktiv === ziel) { aktiv = null; knoepfe(); } };
      u.onerror = () => { if (aktiv === ziel) { aktiv = null; knoepfe(); } };
      syn.speak(u);
    });
    knoepfe();
  }
  function knopf(ziel) {
    if (!verfuegbar) return '';
    const an = aktiv === ziel;
    return `<button class="vorlesen ${an ? 'aktiv' : ''}" data-aktion="vorlesen" data-ziel="${ziel}">${an ? '⏹ Stopp' : '🔊 Vorlesen'}</button>`;
  }
  if (verfuegbar) {
    syn.getVoices();
    // Stimmen kommen oft erst verzögert → Startseite neu zeichnen, damit die Auswahl vollständig ist
    syn.addEventListener && syn.addEventListener('voiceschanged', () => { if (ansicht === zeigeStart) aktualisiereAnsicht(); });
  }
  return {
    verfuegbar, sprich, stopp, knopf, stimmen, waehle, setzeTempo,
    get stimmeName() { const v = stimme(); return v ? v.name : ''; },
    get tempo() { return tempo; },
    istGut: v => GUT.test(v.name),
  };
})();

// ---- Einfach erklärt (KI schreibt die Lösung in einfacher Sprache) ----
const EINFACH_KEY = 'tbw-einfach-v2'; // v2 = kurze Erklärungen
try { localStorage.removeItem('tbw-einfach-v1'); } catch (e) { /* egal */ }
let einfachSpeicher = {};
try { einfachSpeicher = JSON.parse(localStorage.getItem(EINFACH_KEY)) || {}; } catch (e) { /* egal */ }
const einfachLaeuft = new Set();
const einfachFehler = {};
const einfachInfo = {};
function kurzHash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
// Fragen der Fächer und der Lernsammlung (eigene Liste, zählt nicht in Fächer, Querbeet und Rangliste)
function frageMitId(id) { return FRAGEN.find(x => x.id === id) || SAMMLUNG.find(x => x.id === id); }
function fachName(f) { return f.fach === 'ls' ? '📚 ' + f.bereich : FAECHER[f.fach]; }
function musterVon(f) {
  return f.typ === 'mc' ? 'Richtige Antwort: ' + f.optionen[f.richtig] + (f.erklaerung ? '\nErklärung: ' + f.erklaerung : '') : f.antwort;
}
function frageVon(f) { return f.typ === 'begriff' ? `Erkläre den Fachbegriff „${f.frage}“ in eigenen Worten.` : f.frage; }
function einfachText(f) {
  const e = einfachSpeicher[f.id];
  return e && e.h === kurzHash(musterVon(f)) ? e.text : null;
}
function holeEinfach(f) {
  if (einfachText(f) || einfachLaeuft.has(f.id) || einfachFehler[f.id] || !Sync.nutzer) return;
  einfachLaeuft.add(f.id);
  Sync.kiErklaeren(frageVon(f), musterVon(f)).then(r => {
    einfachLaeuft.delete(f.id);
    if (typeof r === 'string') {
      einfachSpeicher[f.id] = { h: kurzHash(musterVon(f)), text: r };
      try { localStorage.setItem(EINFACH_KEY, JSON.stringify(einfachSpeicher)); } catch (e) { /* egal */ }
    } else { einfachFehler[f.id] = r.fehler; einfachInfo[f.id] = r.info || ''; }
    if (sitzung && sitzung.warteschlange[sitzung.pos] === f.id) { const y = window.scrollY; zeigeKarte(); window.scrollTo(0, y); }
  });
}
// Schaubilder: f.bild erscheint bei der Frage, f.antwortBild zusammen mit der Lösung
function bildHtml(src, titel) {
  if (!src) return '';
  return `<a class="schaubild" href="${escText(src)}" target="_blank" rel="noopener" title="Bild vergrößern">
    <img src="${escText(src)}" alt="${escText(titel || 'Schaubild')}" loading="lazy">
    <span>🔍 Zum Vergrößern antippen</span></a>`;
}
function einfachBlock(f) {
  if (filter.erklaer !== 'einfach') return '';
  const t = einfachText(f);
  if (t) return `<div class="antwort einfach">${Vorlesen.knopf('einfach-' + f.id)}<strong>🧸 Einfach erklärt</strong><br>${esc(t)}</div>`;
  if (!Sync.nutzer) return `<p class="stats klein">🧸 Für einfache Erklärungen bitte zuerst anmelden (oben rechts).</p>`;
  const fe = einfachFehler[f.id];
  if (fe === 'veraltet') return `<p class="meldung">🧸 „Einfach erklärt“ ist noch nicht fertig eingerichtet: Die KI-Funktion bei Supabase muss noch aktualisiert werden.</p>`;
  if (fe) return `<p class="stats klein">🧸 Die einfache Erklärung hat gerade nicht geklappt. <button class="link-neutral" data-aktion="einfach-nochmal">Nochmal versuchen</button>${einfachInfo[f.id] ? `<br><small>(${escText(einfachInfo[f.id])})</small>` : ''}</p>`;
  return `<div class="pruefergebnis">🧸 Die KI schreibt eine einfache Erklärung …</div>`;
}
// Fachliche Lösung: im Einfach-Modus eingeklappt, sobald die einfache Erklärung da ist
function fachlich(f, html) {
  return filter.erklaer === 'einfach' && einfachText(f)
    ? `<details class="fachlich"><summary>🎓 Fachliche Lösung anzeigen</summary>${html}</details>` : html;
}

function vorleseText(f) {
  if (f.typ === 'mc') return 'Richtige Antwort: ' + f.optionen[f.richtig] + '.\n' + (f.erklaerung || '');
  return f.antwort;
}

function mische(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function box(f) { const p = fortschritt.karten[f.id]; return p ? p.box : -1; }
function istFaellig(f) { const p = fortschritt.karten[f.id]; return !p || p.faellig <= isoLokal(heute()); }
// Zuletzt falsch beantwortet = schon gelernt, aber zurück auf Stufe 0
function istFehler(f) { const p = fortschritt.karten[f.id]; return !!p && p.box === 0; }
function artVon(f) { return f.art === 'rechnen' ? 'rechnen' : 'theorie'; }
function passtFilter(f) {
  return (filter.form === 'alle' || f.typ === filter.form) && (filter.art === 'alle' || artVon(f) === filter.art);
}
function fragenVon(fach) { return FRAGEN.filter(f => f.fach === fach); }
// Prozent: unter 10 % mit einer Nachkommastelle (z. B. „0,5“), sonst ganzzahlig
function pz(teil, ganz) {
  if (!ganz) return '0';
  const p = teil / ganz * 100;
  return p > 0 && p < 10 ? p.toFixed(1).replace('.', ',').replace(/,0$/, '') : String(Math.round(p));
}
function statistik(liste) {
  const sicher = liste.filter(f => box(f) >= 1).length;
  const gelernt = liste.filter(f => fortschritt.karten[f.id]).length;
  return {
    gesamt: liste.length,
    faellig: liste.filter(istFaellig).length,
    fehler: liste.filter(istFehler).length,
    beantwortet: pz(gelernt, liste.length),   // Anteil schon beantworteter Fragen
    sicherQuote: pz(sicher, gelernt),          // davon sicher
    balken: liste.length ? gelernt / liste.length * 100 : 0,
  };
}
function quoteText(s) { return `${s.beantwortet} % beantwortet · davon ${s.sicherQuote} % sicher`; }
// Werte für die Rangliste (über alle Fächer)
function ranglistenWerte() {
  const sicher = FRAGEN.filter(f => box(f) >= 1).length;
  const gelernt = FRAGEN.filter(f => fortschritt.karten[f.id]).length;
  // Aufschlüsselung für die Rangliste: je Fach und Frageart [beantwortet, zuletzt richtig]
  const details = {};
  for (const f of FRAGEN) {
    const p = fortschritt.karten[f.id];
    if (!p) continue;
    const fach = details[f.fach] = details[f.fach] || {};
    const z = fach[f.typ] = fach[f.typ] || [0, 0];
    z[0]++; if (p.box >= 1) z[1]++;
  }
  return { sicher, gelernt, prozent: FRAGEN.length ? Math.round(sicher / FRAGEN.length * 100) : 0, details };
}
// ---- Tagesziel (freiwillig, nur wer es selbst einschaltet) ------------
// Lernzeit wird je Gerät gespeichert: fortschritt.lernzeit[geraet][JJJJ-MM-TT] = Sekunden
const GERAET = (() => {
  try {
    let g = localStorage.getItem('tbw-geraet');
    if (!g) { g = Math.random().toString(36).slice(2, 10); localStorage.setItem('tbw-geraet', g); }
    return g;
  } catch (e) { return 'geraet'; }
})();
let letzteAktivitaet = 0;
function zielMinuten() { return fortschritt.ziel && fortschritt.ziel.min > 0 ? fortschritt.ziel.min : 0; }
function lernMinutenHeute() {
  const tag = isoLokal(heute());
  let sek = 0;
  for (const tage of Object.values(fortschritt.lernzeit || {})) sek += tage[tag] || 0;
  return Math.floor(sek / 60);
}
// Zeit seit der letzten Antwort zählt als Lernzeit (höchstens 3 Minuten je Frage, damit Pausen nicht mitzählen)
function zaehleLernzeit() {
  const jetzt = Date.now();
  if (letzteAktivitaet) {
    const sek = Math.min((jetzt - letzteAktivitaet) / 1000, 180);
    const tag = isoLokal(heute());
    fortschritt.lernzeit = fortschritt.lernzeit || {};
    const meine = fortschritt.lernzeit[GERAET] = fortschritt.lernzeit[GERAET] || {};
    meine[tag] = Math.round((meine[tag] || 0) + sek);
    // nur die letzten 14 Tage behalten
    const grenze = isoLokal(plusTage(-14));
    for (const t of Object.keys(meine)) if (t < grenze) delete meine[t];
  }
  letzteAktivitaet = jetzt;
}
function setzeZiel(min) {
  fortschritt.ziel = { min, t: Date.now() };
  speichereFortschritt();
}
function zielBereich() {
  const ziel = zielMinuten();
  if (!ziel) return '';
  const min = lernMinutenHeute();
  const fertig = min >= ziel;
  return `<section class="pruefung tagesziel ${fertig ? 'geschafft' : 'offen'}">
    <p class="ziel-titel">${fertig ? '✅ Tagesziel geschafft!' : '⏰ Erinnerung: Heute schon gelernt?'}</p>
    <p class="stats">${min} von ${ziel} Minuten heute gelernt${fertig ? ' – stark! 💪' : ` – noch ${ziel - min} Minuten.`}</p>
    <div class="balken"><span style="width:${Math.min(100, Math.round(min / ziel * 100))}%"></span></div>
  </section>`;
}
function zielEinstellung() {
  const ziel = zielMinuten();
  const knopf = (m, text) => `<button class="seg ${ziel === m ? 'aktiv' : ''}" data-aktion="ziel" data-wert="${m}" aria-pressed="${ziel === m}">${text}</button>`;
  return `<h2 class="abschnitt">🎯 Tägliches Lernziel</h2>
    <p class="stats">Wenn du ein Ziel einstellst, erinnert dich die Startseite jeden Tag daran, bis du es geschafft hast. Gilt nur für dein Konto.</p>
    <div class="segmente vier" role="group" aria-label="Tägliches Lernziel">
      ${knopf(0, 'Aus')}${knopf(20, '20 Min.')}${knopf(30, '30 Min.')}${knopf(45, '45 Min.')}
    </div>`;
}

function bewerte(id, gewusst) {
  const alt = fortschritt.karten[id] ? fortschritt.karten[id].box : -1;
  const neu = gewusst ? Math.min(Math.max(alt, 0) + 1, INTERVALLE.length - 1) : 0;
  fortschritt.karten[id] = { box: neu, faellig: isoLokal(plusTage(gewusst ? INTERVALLE[neu] : 0)), t: Date.now() };
  speichereFortschritt();
}
function zeige(html) { app.innerHTML = html; window.scrollTo(0, 0); fuelleSkizzen(); }

// ---- Ansichten --------------------------------------------------------
function filterLeiste() {
  const seg = (gruppe, wert, text) =>
    `<button class="seg ${filter[gruppe] === wert ? 'aktiv' : ''}" data-aktion="filter" data-gruppe="${gruppe}" data-wert="${wert}" aria-pressed="${filter[gruppe] === wert}">${text}</button>`;
  return `<div class="filter">
    <div class="segmente vier" role="group" aria-label="Lernform">
      ${seg('form', 'karte', '🗂 Karteikarten')}${seg('form', 'mc', '✅ Multiple Choice')}${seg('form', 'begriff', '🔤 Fachbegriffe')}${seg('form', 'alle', 'Alles')}
    </div>
    <div class="segmente zwei" role="group" aria-label="Karteikarten selbst beantworten">
      ${seg('eingabe', 'an', '✍️ Erst selbst antworten')}${seg('eingabe', 'aus', '👀 Nur aufdecken')}
    </div>
    <div class="segmente zwei" role="group" aria-label="Erklärungen">
      ${seg('erklaer', 'fach', '🎓 Fachlich erklärt')}${seg('erklaer', 'einfach', '🧸 Einfach erklärt')}
    </div>
    ${filter.erklaer === 'einfach' ? '<p class="stats klein">🧸 Die KI erklärt jede Lösung zusätzlich in ganz einfachen Worten (braucht Anmeldung und Internet).</p>' : ''}
  </div>`;
}

function lernKnoepfe(liste, daten) {
  const s = statistik(liste);
  if (!s.gesamt) return `<p class="leer">Für diese Auswahl gibt es hier noch keine Fragen.</p>`;
  return `<div class="knoepfe">
    ${s.faellig
      ? `<button class="primaer" data-aktion="lerne" data-modus="faellig" ${daten}>Fällige lernen (${s.faellig})</button>`
      : `<button class="primaer" data-aktion="lerne" data-modus="alle" ${daten}>🔄 0 fällig – trotzdem nochmal üben</button>`}
    <button data-aktion="lerne" data-modus="fehler" ${daten} ${s.fehler ? '' : 'disabled'}>🔁 Fehler wiederholen (${s.fehler})</button>
    <button data-aktion="lerne" data-modus="alle" ${daten}>Alle üben (${s.gesamt})</button>
  </div>`;
}

function zeigeStart() {
  ansicht = zeigeStart;
  let html = zielBereich() + `<section class="pruefung">
    <h2 class="abschnitt">Was möchtest du lernen?</h2>
    ${filterLeiste()}
  </section>`;
  const qb = statistik(FRAGEN.filter(passtQuerbeet));
  const qseg = (wert, text, gruppe = 'querbeet') =>
    `<button class="seg ${filter[gruppe] === wert ? 'aktiv' : ''}" data-aktion="filter" data-gruppe="${gruppe}" data-wert="${wert}" aria-pressed="${filter[gruppe] === wert}">${text}</button>`;
  html += `<section class="pruefung querbeet">
    <h2 class="abschnitt">🎲 Querbeet – Fächer bunt gemischt</h2>
    <p class="stats klein">Fragen bunt gemischt – wähle hier Prüfungsteil und Art (unabhängig von der Auswahl oben). Noch nie gestellte Fragen kommen zuerst.</p>
    <div class="filter"><div class="segmente" role="group" aria-label="Querbeet-Prüfungsteil">
      ${PRUEFUNGEN.map(p => qseg(p.name, p.name, 'qteil')).join('')}${qseg('alle', 'Beide Teile', 'qteil')}
    </div><div class="segmente vier" role="group" aria-label="Querbeet-Lernform">
      ${qseg('karte', '🗂 Karteikarten')}${qseg('mc', '✅ Multiple Choice')}${qseg('begriff', '🔤 Fachbegriffe')}${qseg('alle', 'Alles')}
    </div></div>
    <div class="knoepfe">
      <button class="primaer" data-aktion="lerne" data-querbeet="1" data-modus="${qb.faellig ? 'faellig' : 'alle'}" data-anzahl="25">${qb.faellig ? '25 Fragen querbeet' : '🔄 0 fällig – 25 Fragen nochmal üben'}</button>
      <button data-aktion="lerne" data-querbeet="1" data-modus="faellig" ${qb.faellig ? '' : 'disabled'}>Alle fälligen (${qb.faellig})</button>
      <button data-aktion="lerne" data-querbeet="1" data-modus="fehler" ${qb.fehler ? '' : 'disabled'}>🔁 Alle Fehler (${qb.fehler})</button>
      <button data-aktion="lerne" data-querbeet="1" data-modus="alle">Alles üben (${qb.gesamt})</button>
    </div>
  </section>`;
  html += sammlungKachel();
  for (const p of PRUEFUNGEN) {
    const t = tageBis(p.datum);
    const liste = FRAGEN.filter(f => p.faecher.includes(f.fach) && passtFilter(f));
    const s = statistik(liste);
    html += `<section class="pruefung">
      <div class="countdown">
        <span class="zahl">${Math.max(t, 0)}</span>
        <span class="was">${t === 1 ? 'Tag' : 'Tage'} bis ${p.name}</span>
        <small>${formatDatum(p.datum)}</small>
      </div>
      <div class="fachliste">${p.faecher.map(fachKachel).join('')}</div>
      ${s.gesamt ? `<div class="knoepfe oben">
        ${s.faellig ? `<button class="primaer" data-aktion="lerne" data-modus="faellig" data-pruefung="${p.name}">Alle fälligen aus ${p.name} (${s.faellig})</button>`
          : `<button class="primaer" data-aktion="lerne" data-modus="alle" data-pruefung="${p.name}">🔄 0 fällig – ${p.name} trotzdem nochmal üben</button>`}
        ${s.fehler ? `<button data-aktion="lerne" data-modus="fehler" data-pruefung="${p.name}">🔁 Fehler aus ${p.name} wiederholen (${s.fehler})</button>` : ''}
      </div>` : ''}
    </section>`;
  }
  const speicherText = Sync.nutzer
    ? 'Dein Lernfortschritt wird mit deinem Konto auf allen Geräten synchronisiert.'
    : 'Dein Lernfortschritt wird nur auf diesem Gerät gespeichert.'
      + (Sync.aktiv ? ' <button class="link-neutral" data-aktion="konto">Anmelden zum Synchronisieren</button>' : '');
  html += stimmenBereich();
  html += `<footer class="fuss">
    <p>${speicherText}</p>
    <button class="link" data-aktion="reset">Fortschritt zurücksetzen</button>
  </footer>`;
  zeige(html);
}

const PROBE_TEXT = 'Hallo! So klinge ich, wenn ich dir die Lösungen vorlese. Viel Erfolg beim Lernen!';
function stimmenTipp() {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return 'Natürlichere Stimmen: Einstellungen → Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch → eine Stimme mit „Premium“ oder „Erweitert“ laden (z. B. Anna). Danach die App neu öffnen.';
  if (/Android/.test(ua))
    return 'Natürlichere Stimmen: Einstellungen → Text-in-Sprache-Ausgabe → Google-Sprachausgabe → Sprachdaten Deutsch installieren.';
  if (/Edg\//.test(ua)) return 'Tipp: Die Stimmen mit „Online (Natural)“ klingen am natürlichsten.';
  if (/Windows/.test(ua)) return 'Tipp: Am PC klingen die Stimmen im Browser Microsoft Edge viel natürlicher („Online (Natural)“). Öffne die App dafür einfach in Edge.';
  return '';
}
function stimmenBereich() {
  const st = Vorlesen.stimmen();
  if (!st.length) return '';
  const opts = st.map(v => `<option value="${escText(v.name)}" ${v.name === Vorlesen.stimmeName ? 'selected' : ''}>${Vorlesen.istGut(v) ? '⭐ ' : ''}${escText(v.name)}</option>`).join('');
  const tseg = (w, t) => `<button class="seg ${Vorlesen.tempo === w ? 'aktiv' : ''}" data-aktion="tempo" data-wert="${w}" aria-pressed="${Vorlesen.tempo === w}">${t}</button>`;
  const tipp = stimmenTipp();
  return `<section class="pruefung">
    <h2 class="abschnitt">🔊 Vorlese-Stimme</h2>
    <div class="stimme-zeile">
      <select id="stimme" class="auswahl" aria-label="Stimme">${opts}</select>
      <button data-aktion="stimme-probe">▶ Probe</button>
    </div>
    <div class="segmente" role="group" aria-label="Tempo">${tseg(0.85, '🐢 Langsam')}${tseg(1, 'Normal')}${tseg(1.15, '🐇 Schnell')}</div>
    <p class="stats klein">⭐ = klingt natürlicher.${tipp ? ' ' + escText(tipp) : ''}</p>
  </section>`;
}

function fachKachel(fach) {
  const alle = fragenVon(fach);
  const s = statistik(alle);
  const gefiltert = alle.filter(passtFilter);
  const sf = statistik(gefiltert);
  const info = !s.gesamt ? 'Noch keine Fragen'
    : (filter.form === 'alle' && filter.art === 'alle')
      ? `${s.gesamt} Fragen · ${s.faellig} fällig<br>${quoteText(s)}`
      : `${sf.gesamt} passend · ${sf.faellig} fällig<br>${quoteText(s)}`;
  return `<button class="kachel" data-aktion="fach" data-fach="${fach}">
    <span class="kachel-titel">${esc(FAECHER[fach])}</span>
    <span class="kachel-info">${info}</span>
    <span class="balken"><span style="width:${s.balken}%"></span></span>
  </button>`;
}

function zeigeFach(fach) {
  ansicht = () => zeigeFach(fach);
  const alle = fragenVon(fach);
  const s = statistik(alle);
  const n = (bed) => alle.filter(bed).length;
  zeige(`<button class="zurueck" data-aktion="start">← Übersicht</button>
    <h1>${esc(FAECHER[fach])}</h1>
    <p class="stats">${s.gesamt} Fragen · ${s.faellig} fällig · ${quoteText(s)}</p>
    ${s.gesamt ? `<p class="stats klein">🗂 ${n(f => f.typ === 'karte')} Karteikarten · ✅ ${n(f => f.typ === 'mc')} Multiple Choice · 🔤 ${n(f => f.typ === 'begriff')} Fachbegriffe</p>
      ${filterLeiste()}
      ${lernKnoepfe(alle.filter(passtFilter), `data-fach="${fach}"`)}`
    : `<p class="leer">Für dieses Fach gibt es noch keine Fragen.</p>`}`);
}

// ---- Rangliste --------------------------------------------------------
const ARTNAMEN = { karte: '🗂 Karten', mc: '✅ MC', begriff: '🔤 Begriffe' };
const FACHKURZ = { vwl: 'VWL', rewe: 'ReWe', fi: 'FI', mpa: 'MPA', pm: 'PM', uf: 'UF', iuk: 'IuK' };
function rangDetails(r) {
  const d = r.details;
  if (!d || !Object.keys(d).length) {
    return `<p class="stats klein">${r.gelernt} Fragen beantwortet · ${r.sicher} richtig · ${r.gelernt - r.sicher} falsch.<br>Die Aufschlüsselung je Fach erscheint, sobald diese Person die App in der neuen Version geöffnet hat.</p>`;
  }
  const zeile = (titel, b, ri, klasse) => `<tr class="${klasse}"><td>${titel}</td><td>${b}</td><td class="ok">${ri}</td><td class="nok">${b - ri}</td></tr>`;
  let rows = '';
  for (const fach of Object.keys(FAECHER)) {
    const arten = d[fach];
    if (!arten) continue;
    let b = 0, ri = 0;
    for (const [bb, rr] of Object.values(arten)) { b += bb; ri += rr; }
    rows += zeile(`<strong title="${esc(FAECHER[fach])}">${FACHKURZ[fach] || esc(FAECHER[fach])}</strong>`, b, ri, 'fach');
    for (const typ of ['karte', 'mc', 'begriff']) if (arten[typ]) rows += zeile(ARTNAMEN[typ], arten[typ][0], arten[typ][1], 'art');
  }
  return `<table class="detail-tabelle">
    <thead><tr><th></th><th>Beantw.</th><th>✓ Richtig</th><th>✗ Falsch</th></tr></thead>
    <tbody>${rows}${zeile('<strong>Gesamt</strong>', r.gelernt, r.sicher, 'summe')}</tbody>
  </table>
  <p class="stats klein">Richtig/Falsch = wie die Frage beim letzten Mal beantwortet wurde.</p>`;
}

async function zeigeRangliste(meldung) {
  const meine = ansicht = () => zeigeRangliste();
  const kopf = `<button class="zurueck" data-aktion="start">← Übersicht</button><h1>🏆 Rangliste</h1>`;
  if (!Sync.nutzer) {
    return zeige(`${kopf}<p>Melde dich an, um die Rangliste zu sehen und mitzumachen.</p>
      <button class="primaer breit" data-aktion="konto">Anmelden</button>`);
  }
  zeige(`${kopf}<p class="leer">Lade …</p>`);
  const [{ data, error }, , erg] = await Promise.all([Sync.ranglisteLaden(), Sync.ladeEintrag(),
    Promise.resolve().then(() => Sync.ergebnisseLaden()).catch(() => ({ error: true }))]);
  if (ansicht !== meine) return; // inzwischen woanders hingeklickt
  const pruefBlock = erg && !erg.error ? `<section class="pruefung">
      <h2>📝 Übungsprüfungen</h2>
      ${erg.data && erg.data.length ? ergebnisMatrix(erg.data) : '<p class="leer">Noch keine Prüfungsergebnisse eingetragen.</p>'}
      <button class="breit" data-aktion="ergebnisse">Alle Einzelergebnisse ansehen</button>
    </section>` : '';
  if (error) {
    return zeige(`${kopf}<p class="meldung">Die Rangliste ist noch nicht eingerichtet oder gerade nicht erreichbar.</p>`);
  }
  const ich = Sync.nutzer.id;
  const zeilen = (data || []).map((r, i) => `<tr class="${r.user_id === ich ? 'ich' : ''}">
      <td>${i + 1}.</td><td><button class="link-name" data-aktion="rang-details" data-nr="${i}" aria-expanded="false">${esc(r.name)} ▸</button></td><td>${pz(r.gelernt, FRAGEN.length)} %</td><td>${pz(r.sicher, r.gelernt)} %</td>
    </tr>
    <tr class="rang-details" id="rang-details-${i}" hidden><td colspan="4">${rangDetails(r)}</td></tr>`).join('');
  const eintrag = Sync.ranglisteEintrag;
  const teilnahme = eintrag
    ? `<p>Du bist dabei als <strong>${esc(eintrag.name)}</strong>.</p>
       <form data-form="rangliste" class="formular">
         <input name="name" maxlength="20" minlength="2" required value="${esc(eintrag.name)}" aria-label="Spitzname">
         <button>Spitznamen ändern</button>
       </form>
       <p><button class="link" data-aktion="rangliste-verlassen">Aus der Rangliste austreten</button></p>`
    : `<p>Mach mit, dann sehen die anderen deinen Spitznamen und wie viele Fragen du schon sicher kannst.</p>
       <form data-form="rangliste" class="formular">
         <input name="name" maxlength="20" minlength="2" required placeholder="Dein Spitzname (2–20 Zeichen)" aria-label="Spitzname">
         <button class="primaer breit">Mitmachen</button>
       </form>`;
  zeige(`${kopf}
    ${meldung ? `<p class="meldung">${esc(meldung)}</p>` : ''}
    ${zeilen ? `<div class="tabelle-rahmen"><table class="rangliste">
      <thead><tr><th>#</th><th>Name</th><th>Beantwortet</th><th>Davon sicher</th></tr></thead>
      <tbody>${zeilen}</tbody></table></div>
      <p class="stats klein">👆 Tippe auf einen Namen, um die Zahlen je Fach zu sehen.</p>
      <p class="stats klein">Beantwortet = Anteil aller ${FRAGEN.length} Fragen der App, die schon mindestens einmal beantwortet wurden (egal ob richtig oder falsch). Davon sicher = Anteil der beantworteten Fragen, die beim letzten Mal richtig beantwortet wurden (falsch beantwortet = zählt wieder nicht).</p>`
    : '<p class="leer">Noch niemand in der Rangliste. Sei die erste Person!</p>'}
    ${pruefBlock}
    <section class="pruefung">${teilnahme}
      <p class="stats klein">Sichtbar für alle angemeldeten Nutzer: nur Spitzname und die Zahlen oben (auch je Fach und Frageart). Keine E-Mail, keine einzelnen Antworten.</p>
    </section>`);
}

// ---- Prüfungsergebnisse (Übungsprüfungen der Gruppe, nur für Angemeldete) ----
let ergebnisse = { daten: null, fach: 'alle', verwalter: false };

// Liest die Excel-Tabelle im Gruppen-Layout: je Person ein Block mit Zelle „Jahr“,
// darüber der Name (z. B. „Lukas  Fach“), rechts daneben die Fächer, darunter die Prüfungen (F2017, H2024 …).
// „Durchschnitt“, „Anzahl“ und leere Zellen werden ignoriert.
function liesPruefungsTabelle(rows) {
  const text = v => String(v === undefined || v === null ? '' : v).trim();
  const zeilen = [];
  for (let r = 1; r < rows.length; r++) {
    const zeile = rows[r] || [];
    for (let c = 0; c < zeile.length; c++) {
      if (text(zeile[c]).toLowerCase() !== 'jahr') continue;
      const kopf = rows[r - 1] || [];
      const name = text(kopf[c]).replace(/\s*fach\s*$/i, '').replace(/\s+/g, ' ').trim();
      if (!name) continue;
      const faecher = [];
      for (let cc = c + 1; cc < kopf.length; cc++) {
        const h = text(kopf[cc]);
        if (!h || text(zeile[cc]).toLowerCase() === 'jahr') break;
        faecher.push([cc, h]);
      }
      for (let rr = r + 1; rr < rows.length; rr++) {
        const z = rows[rr] || [];
        const jahr = text(z[c]).replace(/\s+/g, '').toUpperCase();
        if (/^durchschnitt|^anzahl|^jahr/i.test(jahr)) break;
        if (!/^[FH]\d{4}$/.test(jahr)) continue;
        for (const [cc, fach] of faecher) {
          const v = z[cc];
          const punkte = typeof v === 'number' ? v : parseFloat(text(v).replace(',', '.'));
          if (Number.isFinite(punkte)) zeilen.push({ vorname: name.slice(0, 40), jahr, fach: fach.slice(0, 60), punkte });
        }
      }
    }
  }
  return zeilen;
}

// Excel-Leser (SheetJS) erst laden, wenn er gebraucht wird
let excelLeser = null;
function ladeExcelLeser() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!excelLeser) excelLeser = new Promise((ok, fehler) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    s.onload = () => ok(window.XLSX);
    s.onerror = () => { excelLeser = null; fehler(new Error('Excel-Leser konnte nicht geladen werden (Internet?)')); };
    document.head.appendChild(s);
  });
  return excelLeser;
}

async function liesExcelDatei(datei) {
  const XLSX = await ladeExcelLeser();
  const mappe = XLSX.read(await datei.arrayBuffer(), { type: 'array' });
  for (const name of mappe.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(mappe.Sheets[name], { header: 1, raw: true, defval: '' });
    const zeilen = liesPruefungsTabelle(rows);
    if (zeilen.length) return zeilen;
  }
  return [];
}

// Prüfungen chronologisch: Jahr, dann F (Frühjahr) vor H (Herbst)
function pruefungsSchluessel(jahr) { return String(jahr).slice(1) + (String(jahr)[0] === 'H' ? '2' : '1'); }

// Fächer in der Reihenfolge der Excel-Tabelle
const FACH_REIHENFOLGE = ["VWL", "REWE", "FI", "MPA", "SA1", "SA2"];
function fachRang(f) { const i = FACH_REIHENFOLGE.indexOf(String(f).toUpperCase()); return i < 0 ? 99 : i; }

// Erster Versuch einer Prüfung (bei Wiederholung steht der alte Wert im Verlauf)
function erstWert(r) { return Array.isArray(r.verlauf) && r.verlauf.length ? r.verlauf[0].punkte : r.punkte; }
function trendText(diff) {
  if (!diff) return '';
  return `<span class="trend ${diff > 0 ? 'auf' : 'ab'}">${diff > 0 ? '▲ +' : '▼ '}${diff}</span>`;
}
function verlaufText(r) {
  if (!Array.isArray(r.verlauf) || !r.verlauf.length) return '';
  const kette = [...r.verlauf.map(v => v.punkte), r.punkte].map(p => String(p).replace('.', ',')).join(' → ');
  return `<div class="verlauf">${kette} ${trendText(Math.round(r.punkte - erstWert(r)))}</div>`;
}

// Kompakte Übersicht Person × Fach (Ø Punkte und Anzahl) – für Rangliste und Ergebnisseite
function ergebnisMatrix(daten) {
  const faecher = [];
  for (const r of daten) if (!faecher.includes(r.fach)) faecher.push(r.fach);
  faecher.sort((a, b) => fachRang(a) - fachRang(b));
  const personen = [...new Set(daten.map(r => r.vorname))];
  if (!personen.length) return '';
  const zelle = (name, fach) => {
    const rs = daten.filter(r => r.vorname === name && (fach === null || r.fach === fach));
    if (!rs.length) return '<td class="leise">–</td>';
    const mittel = w => w.reduce((a, b) => a + b, 0) / w.length;
    const avg = Math.round(mittel(rs.map(r => r.punkte)));
    const diff = Math.round(mittel(rs.map(r => r.punkte)) - mittel(rs.map(erstWert)));
    return `<td><span class="note note-${ihkNote(avg).note}">${avg}</span><small> (${rs.length})</small>${trendText(diff)}</td>`;
  };
  return `<div class="tabelle-rahmen"><table class="rangliste matrix">
    <thead><tr><th>Name</th>${faecher.map(f => `<th>${esc(f)}</th>`).join('')}<th>Gesamt</th></tr></thead>
    <tbody>${personen.map(p => `<tr><td>${esc(p)}</td>${faecher.map(f => zelle(p, f)).join('')}${zelle(p, null)}</tr>`).join('')}</tbody>
  </table></div>
  <p class="stats klein">Ø Punkte je Fach, in Klammern die Anzahl der Prüfungen. Farbe = Note nach IHK-Schlüssel (100 Punkte). ▲/▼ = besser bzw. schlechter als beim ersten Versuch (wenn Prüfungen wiederholt wurden).</p>`;
}

function punkteText(p) {
  if (p === null || p === undefined) return '–';
  const n = ihkNote(Math.round(p));
  return `<span class="note note-${n.note}">${String(p).replace('.', ',')} · Note ${n.note}</span>`;
}

async function zeigeErgebnisse(meldung, neuLaden = true) {
  const meine = ansicht = () => zeigeErgebnisse();
  const kopf = `<button class="zurueck" data-aktion="start">← Übersicht</button><h1>📝 Prüfungsergebnisse</h1>`;
  if (!Sync.nutzer) {
    return zeige(`${kopf}<p>Melde dich an, um die Prüfungsergebnisse der Gruppe zu sehen.</p>
      <button class="primaer breit" data-aktion="konto">Anmelden</button>`);
  }
  if (neuLaden || !ergebnisse.daten) {
    zeige(`${kopf}<p class="leer">Lade …</p>`);
    const [{ data, error }, verwalter] = await Promise.all([Sync.ergebnisseLaden(), Sync.istVerwalter()]);
    if (ansicht !== meine) return;
    if (error) return zeige(`${kopf}<p class="meldung">Die Prüfungsergebnisse sind noch nicht eingerichtet oder gerade nicht erreichbar.</p>`);
    ergebnisse.daten = (data || []).sort((a, b) => pruefungsSchluessel(b.jahr).localeCompare(pruefungsSchluessel(a.jahr)));
    ergebnisse.verwalter = verwalter;
    excelLink.verwalter = verwalter;
    if (verwalter) await excelLinkLaden();
    if (ansicht !== meine) return;
  }
  const alle = ergebnisse.daten;
  const faecher = [];
  for (const r of alle) if (!faecher.includes(r.fach)) faecher.push(r.fach);
  faecher.sort((a, b) => fachRang(a) - fachRang(b));
  if (ergebnisse.fach !== 'alle' && !faecher.includes(ergebnisse.fach)) ergebnisse.fach = 'alle';
  const liste = ergebnisse.fach === 'alle' ? alle : alle.filter(r => r.fach === ergebnisse.fach);

  const filter = faecher.length > 1 ? `<div class="fach-chips" role="group" aria-label="Fach">
      ${['alle', ...faecher].map(f => `<button class="${ergebnisse.fach === f ? 'aktiv' : ''}" aria-pressed="${ergebnisse.fach === f}" data-aktion="erg-fach" data-fach="${esc(f)}">${f === 'alle' ? 'Alle Fächer' : esc(f)}</button>`).join('')}
    </div>` : '';

  const schnittTabelle = alle.length ? `<h2>Übersicht</h2>${ergebnisMatrix(alle)}` : '';

  const wiederholt = liste.filter(r => Array.isArray(r.verlauf) && r.verlauf.length)
    .sort((a, b) => (b.punkte - erstWert(b)) - (a.punkte - erstWert(a)));
  const verbesserungen = wiederholt.length ? `<h2>📈 Wiederholte Prüfungen</h2>
    <div class="tabelle-rahmen"><table class="rangliste ergebnisse">
      <thead><tr><th>Name</th><th>Prüfung</th><th>Fach</th><th>Verlauf</th></tr></thead>
      <tbody>${wiederholt.map(r => `<tr><td>${esc(r.vorname)}</td><td>${esc(r.jahr)}</td><td>${esc(r.fach)}</td><td>${verlaufText(r)}</td></tr>`).join('')}</tbody>
    </table></div>` : '';

  const tabelle = liste.length ? `<h2>Alle Ergebnisse</h2>
    <div class="tabelle-rahmen"><table class="rangliste ergebnisse">
      <thead><tr><th>Name</th><th>Prüfung</th><th>Fach</th><th>Punkte</th></tr></thead>
      <tbody>${liste.map(r => `<tr><td>${esc(r.vorname)}</td><td>${esc(r.jahr)}</td><td>${esc(r.fach)}</td><td>${punkteText(r.punkte)}${verlaufText(r)}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="stats klein">Note nach IHK-Schlüssel bei 100 möglichen Punkten (ab 92 = 1, ab 81 = 2, ab 67 = 3, ab 50 = 4, ab 30 = 5).</p>`
    : '<p class="leer">Noch keine Ergebnisse eingetragen.</p>';

  const verwaltung = !ergebnisse.verwalter ? ''
    : excelLinkMoeglich ? `<section class="pruefung">
      <h2>✏️ Ergebnisse aktualisieren (nur du)</h2>
      <p class="stats klein">Änderungen machst du nur in deiner Excel-Tabelle – die App übernimmt sie.</p>
      ${excelLinkBlock()}
    </section>`
    : '<p class="stats klein">✏️ Die Ergebnisse aktualisierst du an deinem PC (App in Chrome oder Edge öffnen, Excel-Datei verknüpfen).</p>';

  zeige(`${kopf}
    ${meldung ? `<p class="meldung${meldung.startsWith('✅') ? ' ok' : ''}">${esc(meldung)}</p>` : ''}
    ${filter}${schnittTabelle}${verbesserungen}${tabelle}${verwaltung}
    <p class="stats klein">🔒 Nur für angemeldete Mitglieder der App sichtbar, nicht öffentlich im Internet.</p>`);
}

// ---- Lernsitzung ------------------------------------------------------
let sitzung = null;

// Noch nie beantwortete Fragen kommen zuerst (gemischt), danach die schon bekannten (gemischt)
function reihenfolge(liste) {
  const neu = liste.filter(f => !fortschritt.karten[f.id]).map(f => f.id);
  const bekannt = liste.filter(f => fortschritt.karten[f.id]).map(f => f.id);
  return [...mische(neu), ...mische(bekannt)];
}

function starteSitzung(liste, zurueck) {
  if (!liste.length) return;
  sitzung = {
    zurueck, warteschlange: reihenfolge(liste), pos: 0,
    verlauf: [], blick: 0, // die zuletzt beantworteten Fragen zum Zurückblättern
    richtig: 0, falsch: 0, nochmal: new Set(),
    aufgedeckt: false, gewaehlt: null, optionen: null,
  };
  letzteAktivitaet = Date.now();
  zeigeKarte();
}

// Rückblick: eine der letzten (bis zu 3) beantworteten Fragen noch einmal ansehen – ohne neue Bewertung
const MAX_ZURUECK = 3;
function zurueckMoeglich(s) { return Math.min(MAX_ZURUECK, s.verlauf.length); }
function zeigeRueckblick() {
  const s = sitzung;
  const v = s.verlauf[s.verlauf.length - s.blick];
  const f = frageMitId(v.id);
  let inhalt;
  if (f.typ === 'mc') {
    inhalt = `<div class="optionen">${v.optionen.map((o, i) =>
      `<button class="option ${o.richtig ? 'richtig' : (i === v.gewaehlt ? 'falsch' : '')}" disabled>${esc(o.text)}</button>`).join('')}</div>
      ${f.erklaerung ? `<div class="antwort">${Vorlesen.knopf(f.id)}${esc(f.erklaerung)}</div>${bildHtml(f.antwortBild, f.frage)}` : ''}`;
  } else {
    inhalt = `${v.eingabe ? `<details><summary>Deine Antwort</summary><p>${esc(v.eingabe)}</p></details>` : ''}
      <div class="antwort">${Vorlesen.knopf(f.id)}<strong>Musterlösung</strong><br>${esc(f.antwort)}</div>${bildHtml(f.antwortBild, f.frage)}${sammlungLoesung(f)}`;
  }
  const weiterZurueck = s.blick < zurueckMoeglich(s);
  zeige(`<div class="sitzung-kopf">
      <button class="zurueck" data-aktion="abbrechen">← Beenden</button>
      <span>Rückblick ${s.blick} von ${zurueckMoeglich(s)}</span>
    </div>
    <article class="karte rueckblick">
      <div class="karte-meta">${esc(fachName(f))}${f.thema ? ' · ' + esc(f.thema) : ''}
        <span class="badge ${v.gewusst ? 'gut' : 'schlecht'}">${v.gewusst ? '✓ Gewusst' : '✗ Nicht gewusst'}</span></div>
      <h2 class="frage ${f.typ === 'begriff' ? 'begriff' : ''}">${esc(f.frage)}</h2>
      ${bildHtml(f.bild, f.frage)}
      ${inhalt}
      <div class="rueck-knoepfe">
        ${weiterZurueck ? '<button data-aktion="rueck">↩ Noch eine zurück</button>' : ''}
        <button class="primaer" data-aktion="rueck-vor">${s.blick > 1 ? 'Eine vor →' : 'Zur aktuellen Frage →'}</button>
      </div>
    </article>`);
}

function zeigeKarte() {
  const s = sitzung;
  if (s.blick > 0) return zeigeRueckblick();
  if (s.zwischenlob) return zeigeZwischenlob();
  if (s.beendet || s.pos >= s.warteschlange.length) return zeigeEnde();
  const f = frageMitId(s.warteschlange[s.pos]);
  if (filter.erklaer === 'einfach') holeEinfach(f); // schon vorab laden, damit sie beim Aufdecken bereit ist
  let inhalt;
  if (f.typ === 'mc') {
    if (!s.optionen) s.optionen = mische(f.optionen.map((text, i) => ({ text, richtig: i === f.richtig })));
    const beantwortet = s.gewaehlt !== null;
    inhalt = `<div class="optionen">${s.optionen.map((o, i) => {
      let kl = '';
      if (beantwortet) kl = o.richtig ? 'richtig' : (i === s.gewaehlt ? 'falsch' : '');
      return `<button class="option ${kl}" data-aktion="waehle" data-i="${i}" ${beantwortet ? 'disabled' : ''}>${esc(o.text)}</button>`;
    }).join('')}</div>
    ${beantwortet ? `${einfachBlock(f)}${f.erklaerung ? fachlich(f, `<div class="antwort">${Vorlesen.knopf(f.id)}${esc(f.erklaerung)}</div>${bildHtml(f.antwortBild, f.frage)}`) : ''}
      <button class="primaer breit" data-aktion="weiter">Weiter</button>` : ''}`;
  } else if (s.aufgedeckt) {
    const p = s.pruefung;
    const k = s.ki;
    const liste = (titel, a) => a && a.length ? `<p class="ki-liste"><strong>${titel}</strong><br>${a.map(x => '• ' + escText(x)).join('<br>')}</p>` : '';
    const ergebnis = s.kiLaeuft ? `<div class="pruefergebnis">🤖 Die KI prüft deine Antwort …</div>`
      : k ? `<div class="pruefergebnis ${k.urteil === 'richtig' ? 'gut' : k.urteil === 'teilweise' ? 'mittel' : 'schwach'}">
        <strong>🤖 ${k.urteil === 'richtig' ? '👍 Richtig' : k.urteil === 'teilweise' ? '🤏 Teilweise richtig' : '✗ Noch nicht richtig'}</strong><br>${noteText(k.punkte)}
        <p>${escText(k.feedback)}</p>
        ${liste('Es fehlt:', k.fehlt)}${liste('Nicht korrekt:', k.falsch)}
        <details><summary>Deine Antwort</summary><p>${esc(s.eingabe)}</p></details>
      </div>`
      : p ? `<div class="pruefergebnis ${p.stufe}">
        <strong>${p.titel}</strong><br>${noteText(p.prozent)} <small>(${p.gefunden} von ${p.gesamt} Stichworten erkannt)</small>
        <div class="chips">${p.treffer.map(t => `<span class="chip ${t.ok ? 'ok' : 'fehlt'}">${t.ok ? '✓' : '✗'} ${escText(t.wort)}</span>`).join('')}</div>
        <details><summary>Deine Antwort</summary><p>${esc(s.eingabe)}</p></details>
      </div>` : '';
    const gut = k ? k.urteil === 'richtig' : p && p.vorschlag;
    const vorschlagJa = (k || p) && gut, vorschlagNein = (k || p) && !gut;
    inhalt = `${ergebnis}
      ${einfachBlock(f)}
      ${fachlich(f, `<div class="antwort">${Vorlesen.knopf(f.id)}<strong>Musterlösung</strong><br>${esc(f.antwort)}</div>${bildHtml(f.antwortBild, f.frage)}${sammlungLoesung(f)}`)}
      ${k ? '<p class="stats klein">Bewertet von KI (Google Gemini) – sie kann sich irren. Entscheide am Ende selbst.</p>'
        : p ? '<p class="stats klein">Die Prüfung vergleicht nur Schlüsselbegriffe – entscheide am Ende selbst ehrlich.</p>' : ''}
      <div class="bewertung">
        <button class="nein ${vorschlagNein ? 'vorschlag' : ''}" data-aktion="bewerte" data-gewusst="0">Nicht gewusst</button>
        <button class="ja ${vorschlagJa ? 'vorschlag' : ''}" data-aktion="bewerte" data-gewusst="1">Gewusst</button>
      </div>`;
  } else if (filter.eingabe === 'an') {
    inhalt = `<textarea id="eingabe" class="eingabe" rows="5" placeholder="${f.typ === 'begriff' ? 'Erkläre den Begriff in eigenen Worten' : 'Deine Antwort'} … (tippen${Sprache.verfuegbar ? ' oder 🎤 sprechen' : ''})">${escText(s.eingabe || '')}</textarea>
      <div class="eingabe-knoepfe">
        ${Sprache.verfuegbar ? '<button data-aktion="sprechen" id="mic">🎤 Sprechen</button>' : ''}
        <button class="primaer" data-aktion="pruefen">Antwort prüfen</button>
      </div>
      ${Sprache.verfuegbar ? '' : '<p class="stats klein">Tipp: Zum Sprechen das 🎤 auf deiner Tastatur antippen.</p>'}
      <p><button class="link-neutral" data-aktion="aufdecken">Weiß ich nicht – Lösung zeigen</button></p>`;
  } else {
    inhalt = `<button class="primaer breit" data-aktion="aufdecken">${artVon(f) === 'rechnen' ? 'Lösungsweg zeigen' : f.typ === 'begriff' ? 'Erklärung zeigen' : 'Antwort zeigen'}</button>`;
  }
  const marken = [
    f.typ === 'begriff' ? '<span class="badge">🔤 Fachbegriff</span>' : '',
    artVon(f) === 'rechnen' ? '<span class="badge rechnen">🧮 Rechnen</span>' : '',
    f.quelle === 'beispiel' ? '<span class="badge">Beispiel – bitte prüfen</span>' : '',
    f.quelle === 'claude' ? '<span class="badge">Übung von Claude</span>' : '',
    s.nochmal.has(f.id) ? '<span class="badge">🔁 Nochmal</span>' : '',
  ].join('');
  zeige(`<div class="sitzung-kopf">
      <button class="zurueck" data-aktion="abbrechen">← Beenden</button>
      ${zurueckMoeglich(s) ? '<button class="zurueck" data-aktion="rueck" title="Die letzten Fragen noch einmal ansehen">↩ Vorherige</button>' : ''}
      <span>${s.pos + 1} / ${s.warteschlange.length}</span>
    </div>
    <div class="balken gross"><span style="width:${Math.round(s.pos / s.warteschlange.length * 100)}%"></span></div>
    <article class="karte">
      <div class="karte-meta">${esc(fachName(f))}${f.thema ? ' · ' + esc(f.thema) : ''}${marken}</div>
      ${f.typ === 'begriff' ? '<p class="begriff-hinweis">Erkläre in eigenen Worten:</p>' : ''}
      <h2 class="frage ${f.typ === 'begriff' ? 'begriff' : ''}">${esc(f.frage)}</h2>
      ${bildHtml(f.bild, f.frage)}
      ${s.aufgedeckt ? '' : sammlungVorher(f)}
      ${inhalt}
    </article>`);
}

function naechste(gewusst) {
  const s = sitzung;
  const id = s.warteschlange[s.pos];
  Vorlesen.stopp();
  zaehleLernzeit();
  bewerte(id, gewusst);
  s.verlauf.push({ id, gewusst, optionen: s.optionen, gewaehlt: s.gewaehlt, eingabe: s.eingabe || '' });
  // Prozentwert selbst formulierter Antworten für die Note am Ende merken
  const wert = s.ki ? s.ki.punkte : s.pruefung ? s.pruefung.prozent : null;
  if (wert !== null) (s.noten = s.noten || []).push(wert);
  if (s.verlauf.length > MAX_ZURUECK) s.verlauf.shift();
  if (gewusst) s.richtig++;
  else {
    s.falsch++;
    // Falsch beantwortete Fragen kommen in dieser Runde einmal wieder, an zufälliger Stelle (frühestens 2 Fragen später)
    if (!s.nochmal.has(id)) {
      s.nochmal.add(id);
      const frueh = Math.min(s.pos + 3, s.warteschlange.length);
      const stelle = frueh + Math.floor(Math.random() * (s.warteschlange.length - frueh + 1));
      s.warteschlange.splice(stelle, 0, id);
    }
  }
  // Alle 25 beantworteten Fragen gibt es einen kleinen Motivationsschub
  const anzahl = s.richtig + s.falsch;
  if (anzahl % ZWISCHENLOB_ALLE === 0 && s.pos + 1 < s.warteschlange.length) s.zwischenlob = anzahl;
  s.pos++; s.aufgedeckt = false; s.gewaehlt = null; s.optionen = null; s.eingabe = ''; s.pruefung = null; s.ki = null; s.kiLaeuft = false;
  zeigeKarte();
}

// Aufmunternde Worte zum Abschluss – je nach Ergebnis
const LOB = {
  super: [
    'Stark! Du hast richtig was drauf – so kann die Prüfung kommen. 💪',
    'Wow, das sitzt! Dein Fleiß zahlt sich sichtbar aus. 🌟',
    'Hervorragend! Mit dieser Leistung bist du auf einem sehr guten Weg. 🏆',
    'Klasse gemacht! Du kannst richtig stolz auf dich sein. 👏',
  ],
  gut: [
    'Gut gemacht! Der größte Teil sitzt schon – der Rest kommt mit der Wiederholung. 👍',
    'Starke Runde! Jede Frage bringt dich der Prüfung ein Stück näher. 🚀',
    'Weiter so! Du merkst bestimmt selbst, wie viel du schon weißt. 😊',
    'Prima! Dranbleiben lohnt sich – das zeigt dein Ergebnis. ✨',
  ],
  ueben: [
    'Gut, dass du drangeblieben bist! Genau beim Üben der schweren Fragen lernst du am meisten. 🌱',
    'Fehler sind die besten Lehrer – beim nächsten Mal sitzt schon mehr. 💡',
    'Respekt fürs Durchziehen! Jede Wiederholung macht dich sicherer. 💪',
    'Nicht aufgeben – Lernen ist ein Marathon, und du bist mitten im Rennen. 🏃',
  ],
};
function lobText(richtig, falsch) {
  const quote = richtig / Math.max(1, richtig + falsch);
  const topf = quote >= 0.85 ? LOB.super : quote >= 0.6 ? LOB.gut : LOB.ueben;
  return topf[Math.floor(Math.random() * topf.length)];
}

const ZWISCHENLOB_ALLE = 25;
function zeigeZwischenlob() {
  const s = sitzung;
  const a = s.zwischenlob;
  // Ergebnis der letzten 25 Fragen
  const vorher = s.blockStart || { richtig: 0, falsch: 0 };
  const r = s.richtig - vorher.richtig, f = s.falsch - vorher.falsch;
  if (!s.zwischenText) s.zwischenText = lobText(r, f);
  zeige(`<div class="sitzung-kopf">
      <button class="zurueck" data-aktion="abbrechen">← Beenden</button>
      <span>${s.pos} / ${s.warteschlange.length}</span>
    </div>
    <article class="karte ende zwischenlob">
      <h1>🎉 ${a} Fragen geschafft!</h1>
      <p>Bei den letzten ${r + f}: <span class="zahl">${r}</span> richtig · <span class="zahl">${f}</span> falsch</p>
      <p class="lob">${s.zwischenText}</p>
      <p class="leer">Noch ${s.warteschlange.length - s.pos} Fragen in dieser Runde. Kurz durchatmen – und weiter geht's!</p>
      <button class="primaer breit" data-aktion="zwischenlob-weiter">Weiter geht's →</button>
    </article>`);
}

function zeigeEnde() {
  const s = sitzung;
  s.beendet = true;
  if (!s.lob) s.lob = lobText(s.richtig, s.falsch);
  zeige(`<article class="karte ende">
    <h1>${s.pos >= s.warteschlange.length ? "Geschafft! 🎉" : "Training beendet 🎉"}</h1>
    <p><span class="zahl">${s.richtig}</span> richtig · <span class="zahl">${s.falsch}</span> falsch</p>
    <p class="lob">${s.lob}</p>
    ${s.noten && s.noten.length ? `<p class="notenschnitt">✍️ Deine selbst formulierten Antworten (${s.noten.length}): ${noteText(Math.round(s.noten.reduce((a, b) => a + b, 0) / s.noten.length))}</p>` : ''}
    <p class="leer">Nicht gewusste Fragen findest du unter „Fehler wiederholen“. Sichere kommen erst in ein paar Tagen wieder.</p>
    ${zurueckMoeglich(s) ? '<button data-aktion="rueck">↩ Letzte Fragen nochmal ansehen</button>' : ''}
    ${s.nochEine ? '<button class="primaer breit" data-aktion="ls-runde">Noch fünf Fragen →</button>' : ''}
    <button class="${s.nochEine ? '' : 'primaer '}breit" data-aktion="abbrechen">Zurück</button>
  </article>`);
}

// ---- Konto & Synchronisierung -----------------------------------------
let kontoModus = 'anmelden'; // oder 'neu'

function zeigeKonto(meldung) {
  ansicht = () => zeigeKonto();
  let inhalt;
  if (!Sync.aktiv) {
    inhalt = `<p class="leer">Die Synchronisierung ist noch nicht eingerichtet (oder du bist gerade offline).</p>`;
  } else if (Sync.nutzer) {
    inhalt = `<p>Angemeldet als <strong>${esc(Sync.nutzer.email)}</strong></p>
      <p class="stats">${esc(Sync.status)}</p>
      <div class="knoepfe">
        <button data-aktion="sync-jetzt">Jetzt synchronisieren</button>
        <button data-aktion="rangliste">🏆 Zur Rangliste</button>
        <button data-aktion="ergebnisse">📝 Prüfungsergebnisse</button>
        <button data-aktion="abmelden">Abmelden</button>
      </div>
      ${zielEinstellung()}`;
  } else {
    const neu = kontoModus === 'neu';
    inhalt = `<p>${neu
        ? 'Leg dir einmalig ein Konto an. Danach meldest du dich auf jedem Gerät mit denselben Daten an.'
        : 'Melde dich an, dann ist dein Lernfortschritt auf PC, iPad und Handy gleich.'}</p>
      <form data-form="${neu ? 'registrieren' : 'anmelden'}" class="formular">
        <input name="email" type="email" autocomplete="email" placeholder="E-Mail-Adresse" required>
        <input name="passwort" type="password" autocomplete="${neu ? 'new-password' : 'current-password'}" placeholder="Passwort${neu ? ' (mind. 6 Zeichen)' : ''}" minlength="6" required>
        <button class="primaer breit">${neu ? 'Konto erstellen' : 'Anmelden'}</button>
      </form>
      <p><button class="link-neutral" data-aktion="konto-modus">${neu ? 'Ich habe schon ein Konto' : 'Noch kein Konto? Hier erstellen'}</button></p>`;
  }
  zeige(`<button class="zurueck" data-aktion="start">← Übersicht</button>
    <h1>Konto &amp; Synchronisierung</h1>
    ${meldung ? `<p class="meldung">${esc(meldung)}</p>` : ''}
    ${inhalt}`);
}

// ---- Verknüpfte Excel-Datei: am PC einmal verknüpfen, danach übernimmt die App Änderungen automatisch ----
// (File System Access API – Chrome/Edge am Computer; der Datei-„Griff“ liegt nur lokal in diesem Browser)
const EXCEL_DB = 'tbw-excel', EXCEL_ZEIT_KEY = 'tbw-excel-stand';
const excelLink = { handle: null, erlaubt: false, geprueft: false, verwalter: null, laeuft: false };
const excelLinkMoeglich = 'showOpenFilePicker' in window && 'indexedDB' in window;

function excelDb(modus, aktion) {
  return new Promise((ok, fehler) => {
    const req = indexedDB.open(EXCEL_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('griffe');
    req.onerror = () => fehler(req.error);
    req.onsuccess = () => {
      const tx = req.result.transaction('griffe', modus);
      const r = aktion(tx.objectStore('griffe'));
      tx.oncomplete = () => ok(r && r.result);
      tx.onerror = () => fehler(tx.error);
    };
  });
}
async function excelLinkLaden() {
  if (!excelLinkMoeglich || excelLink.geprueft) return;
  excelLink.geprueft = true;
  try { excelLink.handle = await excelDb('readonly', s => s.get('pruefungen')) || null; } catch (e) { excelLink.handle = null; }
  if (excelLink.handle) excelLink.erlaubt = (await excelLink.handle.queryPermission({ mode: 'read' })) === 'granted';
}

// Prüft die verknüpfte Datei; geändert → einlesen und hochladen (ohne Nachfrage). Gibt eine Meldung zurück oder ''.
async function excelAbgleich(erzwingen) {
  if (!excelLinkMoeglich || !Sync.nutzer || excelLink.laeuft) return '';
  await excelLinkLaden();
  if (!excelLink.handle) return '';
  if (excelLink.verwalter === null) excelLink.verwalter = await Sync.istVerwalter();
  if (!excelLink.verwalter) return '';
  excelLink.erlaubt = (await excelLink.handle.queryPermission({ mode: 'read' })) === 'granted';
  if (!excelLink.erlaubt) return '';
  excelLink.laeuft = true;
  try {
    const datei = await excelLink.handle.getFile();
    const stand = String(datei.lastModified) + '|' + datei.size;
    if (!erzwingen && localStorage.getItem(EXCEL_ZEIT_KEY) === stand) return '';
    const zeilen = await liesExcelDatei(datei);
    if (!zeilen.length) return ''; // z. B. gerade beim Speichern – beim nächsten Mal wieder versuchen
    const fehler = await Sync.ergebnisseErsetzen(zeilen);
    if (fehler) return 'Automatische Aktualisierung hat nicht geklappt: ' + fehler.message;
    localStorage.setItem(EXCEL_ZEIT_KEY, stand);
    return `✅ Prüfungsergebnisse automatisch aus „${datei.name}“ aktualisiert (${zeilen.length} Ergebnisse).`;
  } catch (e) {
    return ''; // Datei gerade gesperrt oder verschoben – später erneut
  } finally { excelLink.laeuft = false; }
}

async function excelAbgleichImHintergrund() {
  const meldung = await excelAbgleich(false);
  if (!meldung) return;
  if (ansicht && /zeigeErgebnisse|zeigeRangliste/.test(String(ansicht))) {
    if (String(ansicht).includes('zeigeErgebnisse')) zeigeErgebnisse(meldung); else zeigeRangliste();
  }
}
if (excelLinkMoeglich) {
  setInterval(() => { if (document.visibilityState === 'visible') excelAbgleichImHintergrund(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') excelAbgleichImHintergrund(); });
  setTimeout(excelAbgleichImHintergrund, 4000);
}

function excelLinkBlock() {
  if (!excelLinkMoeglich) {
    return '<p class="stats klein">💡 Automatisch aktualisieren (Datei verknüpfen) geht am Computer mit Chrome oder Edge.</p>';
  }
  if (!excelLink.handle) {
    return `<button class="breit" data-aktion="excel-verknuepfen">🔗 Excel-Datei verknüpfen – automatisch aktualisieren</button>
      <p class="stats klein">Einmal verknüpfen: Danach übernimmt die App deine gespeicherten Änderungen von selbst, sobald sie auf diesem PC geöffnet ist (Prüfung alle 30 Sekunden).</p>`;
  }
  return excelLink.erlaubt
    ? `<p class="meldung ok">🔗 Verknüpft mit „${esc(excelLink.handle.name)}“ – Änderungen werden automatisch übernommen.</p>
       <div class="knoepfe"><button data-aktion="excel-jetzt">Jetzt aktualisieren</button><button data-aktion="excel-trennen">Verknüpfung lösen</button></div>`
    : `<p class="stats">🔗 Verknüpft mit „${esc(excelLink.handle.name)}“. Der Browser möchte nach dem Neustart einmal kurz die Erlaubnis zum Lesen.</p>
       <div class="knoepfe"><button class="primaer" data-aktion="excel-freigeben">Lesen erlauben</button><button data-aktion="excel-trennen">Verknüpfung lösen</button></div>`;
}

async function excelAktion(aktion) {
  try {
    if (aktion === 'excel-verknuepfen') {
      const [griff] = await window.showOpenFilePicker({
        types: [{ description: 'Excel-Tabelle', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx', '.xlsm'], 'application/vnd.ms-excel': ['.xls'] } }],
        multiple: false,
      });
      await excelDb('readwrite', s => s.put(griff, 'pruefungen'));
      excelLink.handle = griff; excelLink.erlaubt = true; excelLink.geprueft = true;
      localStorage.removeItem(EXCEL_ZEIT_KEY);
    } else if (aktion === 'excel-freigeben') {
      excelLink.erlaubt = (await excelLink.handle.requestPermission({ mode: 'read' })) === 'granted';
    } else if (aktion === 'excel-trennen') {
      if (!confirm('Verknüpfung lösen? Die Ergebnisse in der App bleiben erhalten.')) return;
      await excelDb('readwrite', s => s.delete('pruefungen'));
      excelLink.handle = null; excelLink.erlaubt = false;
      return zeigeErgebnisse('Verknüpfung gelöst.', false);
    }
  } catch (e) {
    if (e && e.name === 'AbortError') return; // Auswahl abgebrochen
    return zeigeErgebnisse('Das hat nicht geklappt: ' + (e && e.message || e), false);
  }
  const meldung = await excelAbgleich(true);
  zeigeErgebnisse(meldung || 'Die verknüpfte Datei enthält keine erkennbaren Ergebnisse.');
}

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  if (form.dataset.form === 'ls-thema') return sammlungThemaNeu(form);
  form.querySelector('button').disabled = true;
  if (form.dataset.form === 'rangliste') {
    const fehler = await Sync.ranglisteSpeichern(form.name.value.trim());
    return zeigeRangliste(fehler ? 'Das hat nicht geklappt: ' + fehler.message : '');
  }
  const email = form.email.value.trim();
  const passwort = form.passwort.value;
  const fehler = form.dataset.form === 'registrieren'
    ? await Sync.registrieren(email, passwort)
    : await Sync.anmelden(email, passwort);
  if (fehler) {
    const text = /invalid login credentials/i.test(fehler.message)
      ? 'E-Mail-Adresse oder Passwort stimmt nicht.'
      : /already registered/i.test(fehler.message)
        ? 'Für diese E-Mail-Adresse gibt es schon ein Konto. Melde dich einfach an.'
        : 'Das hat nicht geklappt: ' + fehler.message;
    return zeigeKonto(text);
  }
  zeigeKonto();
});

document.addEventListener('change', e => {
  if (e.target.id === 'stimme') { Vorlesen.waehle(e.target.value); Vorlesen.sprich('probe', PROBE_TEXT); }
  if (e.target.id === 'ls-datei') sammlungHochladen(e.target);
  if (e.target.id === 'ls-bereich') { filter.lsBereich = e.target.value; speichereFilter(); ansicht(); }
  if (e.target.id === 'pdf-seite') PdfLeser.gehe(Number(e.target.value));
});

document.addEventListener('input', e => {
  if (e.target.id === 'eingabe' && sitzung) sitzung.eingabe = e.target.value;
});

// ---- Klicks -----------------------------------------------------------
document.addEventListener('click', e => {
  const b = e.target.closest('[data-aktion]');
  if (!b || b.disabled) return;
  const d = b.dataset;
  if (d.aktion !== 'vorlesen') Vorlesen.stopp();
  if (/^(ls|pdf)-/.test(d.aktion)) return sammlungAktion(d, b);
  switch (d.aktion) {
    case 'vorlesen': {
      const einfach = d.ziel.startsWith('einfach-');
      const f = frageMitId(d.ziel.replace(/^(einfach|frage)-/, ''));
      const text = f && (d.ziel.startsWith('frage-') ? frageVon(f) : einfach ? einfachText(f) : vorleseText(f));
      if (text) Vorlesen.sprich(d.ziel, text);
      break;
    }
    case 'stimme-probe': Vorlesen.sprich('probe', PROBE_TEXT); break;
    case 'tempo': {
      Vorlesen.setzeTempo(Number(d.wert));
      const y = window.scrollY; if (ansicht) ansicht(); window.scrollTo(0, y);
      Vorlesen.sprich('probe', PROBE_TEXT);
      break;
    }
    case 'einfach-nochmal': {
      const f = frageMitId(sitzung.warteschlange[sitzung.pos]);
      delete einfachFehler[f.id];
      zeigeKarte();
      break;
    }
    case 'start': sitzung = null; zeigeStart(); break;
    case 'fach': zeigeFach(d.fach); break;
    case 'ziel': setzeZiel(Number(d.wert)); if (ansicht) ansicht(); break;
    case 'filter':
      filter[d.gruppe] = d.wert; speichereFilter();
      { const y = window.scrollY; if (ansicht) ansicht(); window.scrollTo(0, y); }
      break;
    case 'lerne': {
      if (d.querbeet) {
        let liste = FRAGEN.filter(passtQuerbeet);
        if (d.modus === 'faellig') liste = liste.filter(istFaellig);
        if (d.modus === 'fehler') liste = liste.filter(istFehler);
        if (d.anzahl) { const ids = new Set(reihenfolge(liste).slice(0, Number(d.anzahl))); liste = liste.filter(f => ids.has(f.id)); }
        starteSitzung(liste, zeigeStart);
        break;
      }
      // Grundmenge: ein Fach oder alle Fächer einer Prüfung, jeweils passend zur Auswahl
      const p = d.pruefung ? PRUEFUNGEN.find(x => x.name === d.pruefung) : null;
      let liste = (p ? FRAGEN.filter(f => p.faecher.includes(f.fach)) : fragenVon(d.fach)).filter(passtFilter);
      if (d.modus === 'faellig') liste = liste.filter(istFaellig);
      if (d.modus === 'fehler') liste = liste.filter(istFehler);
      starteSitzung(liste, p ? zeigeStart : () => zeigeFach(d.fach));
      break;
    }
    case 'aufdecken': Sprache.stopp(); sitzung.pruefung = null; sitzung.aufgedeckt = true; zeigeKarte(); break;
    case 'sprechen': Sprache.umschalten(document.getElementById('eingabe'), b); break;
    case 'pruefen': {
      Sprache.stopp();
      const feld = document.getElementById('eingabe');
      const text = (feld ? feld.value : '').trim();
      if (!text) { if (feld) { feld.focus(); feld.placeholder = 'Schreib oder sprich zuerst deine Antwort …'; } break; }
      const s = sitzung;
      const id = s.warteschlange[s.pos];
      const f = frageMitId(id);
      s.eingabe = text;
      s.pruefung = pruefeAntwort(text, f.antwort);
      s.ki = null;
      s.aufgedeckt = true;
      s.kiLaeuft = !!Sync.nutzer;
      zeigeKarte();
      if (s.kiLaeuft) {
        Sync.kiBewerten(frageVon(f), f.antwort, text, filter.erklaer === 'einfach').then(ergebnis => {
          // Nur anzeigen, wenn noch dieselbe Karte offen ist
          if (sitzung !== s || s.warteschlange[s.pos] !== id || !s.aufgedeckt) return;
          if (ergebnis) ergebnis.urteil = kiUrteil(ergebnis);
          s.kiLaeuft = false; s.ki = ergebnis;
          const y = window.scrollY; zeigeKarte(); window.scrollTo(0, y);
        });
      }
      break;
    }
    case 'bewerte': naechste(d.gewusst === '1'); break;
    case 'waehle':
      sitzung.gewaehlt = Number(d.i);
      sitzung.letzteRichtig = sitzung.optionen[sitzung.gewaehlt].richtig;
      zeigeKarte();
      break;
    case 'weiter': naechste(sitzung.letzteRichtig); break;
    case 'zwischenlob-weiter':
      sitzung.zwischenlob = 0; sitzung.zwischenText = '';
      sitzung.blockStart = { richtig: sitzung.richtig, falsch: sitzung.falsch };
      zeigeKarte(); window.scrollTo(0, 0);
      break;
    case 'rueck':
      if (sitzung.blick < zurueckMoeglich(sitzung)) sitzung.blick++;
      zeigeKarte(); window.scrollTo(0, 0);
      break;
    case 'rueck-vor': sitzung.blick = Math.max(0, sitzung.blick - 1); zeigeKarte(); window.scrollTo(0, 0); break;
    case 'abbrechen': {
      // Wer mittendrin beendet, sieht zuerst noch die Zusammenfassung mit ein paar netten Worten
      if (!sitzung.beendet && sitzung.richtig + sitzung.falsch > 0) { sitzung.beendet = true; sitzung.blick = 0; sitzung.zwischenlob = 0; zeigeEnde(); window.scrollTo(0, 0); break; }
      const z = sitzung.zurueck; sitzung = null; z(); break;
    }
    case 'konto': sitzung = null; zeigeKonto(); break;
    case 'konto-modus': kontoModus = kontoModus === 'neu' ? 'anmelden' : 'neu'; zeigeKonto(); break;
    case 'sync-jetzt': Sync.abgleichen().then(() => zeigeKonto()); break;
    case 'abmelden': Sync.abmelden(); break;
    case 'rangliste': sitzung = null; zeigeRangliste(); break;
    case 'ergebnisse': sitzung = null; zeigeErgebnisse(); break;
    case 'excel-verknuepfen': case 'excel-freigeben': case 'excel-trennen': case 'excel-jetzt': excelAktion(d.aktion); break;
    case 'erg-fach': { const y = window.scrollY; ergebnisse.fach = d.fach; zeigeErgebnisse('', false); window.scrollTo(0, y); break; }
    case 'rang-details': {
      const zeile = document.getElementById('rang-details-' + d.nr);
      if (!zeile) break;
      zeile.hidden = !zeile.hidden;
      b.setAttribute('aria-expanded', String(!zeile.hidden));
      b.textContent = b.textContent.replace(/[▸▾]$/, zeile.hidden ? '▸' : '▾');
      break;
    }
    case 'rangliste-verlassen':
      if (confirm('Wirklich aus der Rangliste austreten? Dein Eintrag wird gelöscht, dein Lernfortschritt bleibt.')) {
        Sync.ranglisteVerlassen().then(fehler => zeigeRangliste(fehler ? 'Das hat nicht geklappt: ' + fehler.message : ''));
      }
      break;
    case 'reset': {
      const wo = Sync.nutzer ? 'auf allen deinen Geräten' : 'auf diesem Gerät';
      if (confirm(`Wirklich den gesamten Lernfortschritt ${wo} löschen?`)) {
        fortschritt = { karten: {}, reset: Date.now() }; speichereFortschritt(); zeigeStart();
      }
      break;
    }
  }
});

zeigeStart();
Sync.start();
