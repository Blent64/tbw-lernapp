'use strict';

// Synchronisiert den Lernfortschritt über Supabase zwischen allen Geräten eines Nutzers.
// Ohne Zugangsdaten in config.js (oder offline) bleibt alles lokal.
const Sync = (() => {
  const cfg = window.SYNC_CONFIG || {};
  const aktiv = !!(cfg.url && cfg.key && window.supabase);
  const client = aktiv ? window.supabase.createClient(cfg.url, cfg.key) : null;
  let nutzer = null;
  let status = aktiv ? 'Nicht angemeldet' : 'Synchronisierung nicht eingerichtet';
  let timer = null;
  let laeuft = false;
  let bereit = false;
  let eintrag; // Rangliste: undefined = unbekannt, null = nicht dabei, { name } = dabei

  // Wird am Ende von app.js aufgerufen, wenn Fortschritt und Ansichten existieren
  function start() {
    bereit = true;
    aktualisiereKopf();
    if (nutzer) { abgleichen(); aktualisiereAnsicht(); }
  }

  // Pro Karte gewinnt der neuere Eintrag; alles vor einem Zurücksetzen fällt weg.
  function zusammenfuehren(a, b) {
    a = a || {}; b = b || {};
    const reset = Math.max(a.reset || 0, b.reset || 0);
    const karten = {};
    for (const quelle of [a.karten || {}, b.karten || {}]) {
      for (const [id, e] of Object.entries(quelle)) {
        if ((e.t || 0) < reset) continue;
        if (!karten[id] || (e.t || 0) > (karten[id].t || 0)) karten[id] = e;
      }
    }
    // Tagesziel: die zuletzt geänderte Einstellung gilt
    const za = a.ziel || {}, zb = b.ziel || {};
    const ziel = (za.t || 0) >= (zb.t || 0) ? a.ziel : b.ziel;
    // Lernzeit: je Gerät und Tag zählt der größere Wert
    const lernzeit = {};
    for (const quelle of [a.lernzeit || {}, b.lernzeit || {}]) {
      for (const [geraet, tage] of Object.entries(quelle)) {
        lernzeit[geraet] = lernzeit[geraet] || {};
        for (const [tag, sek] of Object.entries(tage)) lernzeit[geraet][tag] = Math.max(lernzeit[geraet][tag] || 0, sek);
      }
    }
    const erg = { karten, reset };
    if (ziel) erg.ziel = ziel;
    if (Object.keys(lernzeit).length) erg.lernzeit = lernzeit;
    return erg;
  }

  function setzeStatus(s) { status = s; aktualisiereKopf(); }

  function aktualisiereKopf() {
    const b = document.getElementById('konto-btn');
    const r = document.getElementById('rangliste-btn');
    if (r) r.hidden = !aktiv;
    if (!b) return;
    b.hidden = !aktiv;
    b.textContent = nutzer ? '☁ Konto' : 'Anmelden';
    b.title = status;
  }

  // ---- Rangliste (freiwillig) ----
  async function ladeEintrag() {
    if (!nutzer) { eintrag = undefined; return; }
    const { data, error } = await client.from('rangliste').select('name').eq('user_id', nutzer.id).maybeSingle();
    eintrag = error ? undefined : data;
  }
  // Spalte "details" (Aufschlüsselung je Fach) gibt es erst, wenn sie in Supabase angelegt wurde.
  // Bis dahin wird ohne sie gespeichert, damit die Rangliste weiter funktioniert.
  let mitDetails = true;
  function ranglistenDaten() {
    const d = Object.assign({ aktualisiert: new Date().toISOString() }, ranglistenWerte());
    if (!mitDetails) delete d.details;
    return d;
  }
  const fehltDetails = e => e && /details/i.test(e.message || '');
  async function ranglisteSchreiben(baue) {
    let { error } = await baue(ranglistenDaten());
    if (fehltDetails(error) && mitDetails) { mitDetails = false; ({ error } = await baue(ranglistenDaten())); }
    return error;
  }
  async function ranglisteSpeichern(name) {
    if (!name || name.length < 2) return { message: 'Der Spitzname braucht mindestens 2 Zeichen.' };
    const error = await ranglisteSchreiben(daten => client.from('rangliste')
      .upsert(Object.assign({ user_id: nutzer.id, name: name.slice(0, 20) }, daten)));
    if (!error) eintrag = { name: name.slice(0, 20) };
    return error;
  }
  async function ranglisteVerlassen() {
    const { error } = await client.from('rangliste').delete().eq('user_id', nutzer.id);
    if (!error) eintrag = null;
    return error;
  }
  async function ranglisteLaden() {
    const lade = spalten => client.from('rangliste').select(spalten)
      .order('gelernt', { ascending: false }).order('sicher', { ascending: false });
    if (mitDetails) {
      const erg = await lade('user_id,name,sicher,gelernt,prozent,details');
      if (!fehltDetails(erg.error)) return erg;
      mitDetails = false;
    }
    return lade('user_id,name,sicher,gelernt,prozent');
  }

  // ---- Prüfungsergebnisse (lesen: alle Angemeldeten, schreiben: nur Verwalter) ----
  // Spalte „verlauf“ (frühere Punktzahlen) gibt es erst nach der SQL-Ergänzung – bis dahin ohne sie arbeiten
  let mitVerlauf = true;
  const fehltVerlauf = e => e && (e.code === '42703' || e.code === 'PGRST204' || /verlauf/i.test(e.message || ''));
  async function ergebnisseLaden() {
    const lade = spalten => client.from('pruefungsergebnisse').select(spalten)
      .order('jahr', { ascending: false }).order('fach').order('vorname');
    if (mitVerlauf) {
      const erg = await lade('vorname,jahr,fach,punkte,verlauf');
      if (!fehltVerlauf(erg.error)) return erg;
      mitVerlauf = false;
    }
    return lade('vorname,jahr,fach,punkte');
  }
  async function istVerwalter() {
    if (!nutzer) return false;
    const { data } = await client.from('app_admins').select('user_id').eq('user_id', nutzer.id).maybeSingle();
    return !!data;
  }
  // Ersetzt alle Einträge durch die neue Liste (so bleibt die App genau auf dem Stand der Excel-Tabelle)
  // Hat sich eine Punktzahl geändert (Prüfung erneut geschrieben), wandert der alte Wert in den Verlauf.
  async function ergebnisseErsetzen(zeilen) {
    let neu = zeilen.map(z => ({ vorname: z.vorname, jahr: z.jahr, fach: z.fach, punkte: z.punkte }));
    const { data: alt, error: e0 } = await ergebnisseLaden();
    if (e0) return e0;
    if (mitVerlauf) {
      const schluessel = r => [r.vorname, r.jahr, r.fach].join('|').toLowerCase();
      const bisher = new Map((alt || []).map(r => [schluessel(r), r]));
      const heute = new Date().toISOString().slice(0, 10);
      neu = neu.map(z => {
        const a = bisher.get(schluessel(z));
        const verlauf = a && Array.isArray(a.verlauf) ? a.verlauf.slice(-10) : [];
        if (a && typeof a.punkte === 'number' && a.punkte !== z.punkte) verlauf.push({ punkte: a.punkte, bis: heute });
        return Object.assign(z, { verlauf });
      });
    }
    const { error: e1 } = await client.from('pruefungsergebnisse').delete().gt('id', 0);
    if (e1) return e1;
    if (!neu.length) return null;
    const { error: e2 } = await client.from('pruefungsergebnisse').insert(neu);
    return e2;
  }

  // ---- Lernsammlung: PDFs im privaten Speicher, vorgemerkte Themen ----
  const LS = 'lernsammlung';
  function pdfListe() {
    return client.from('lern_pdfs').select('id,name,pfad,seiten,mutter,user_id,erstellt')
      .order('mutter', { ascending: false }).order('id');
  }
  async function pdfHochladen(datei, name, seiten, mutter) {
    const pfad = Date.now() + '-' + Math.random().toString(36).slice(2, 10) + '.pdf';
    const { error } = await client.storage.from(LS).upload(pfad, datei, { contentType: 'application/pdf' });
    if (error) return error;
    const { error: e2 } = await client.from('lern_pdfs').insert({ name: name.slice(0, 120), pfad, seiten, mutter: !!mutter });
    if (e2) await client.storage.from(LS).remove([pfad]); // keine verwaiste Datei zurücklassen
    return e2;
  }
  async function pdfLaden(pfad) {
    const { data, error } = await client.storage.from(LS).download(pfad);
    if (error) throw error;
    return data;
  }
  // Mit .select() fällt auf, wenn die Regeln das Löschen still verhindert haben
  async function pdfLoeschen(p) {
    const { data, error } = await client.from('lern_pdfs').delete().eq('id', p.id).select('id');
    if (error) return error;
    if (!data.length) return { message: 'Das darf nur, wer die PDF hochgeladen hat.' };
    await client.storage.from(LS).remove([p.pfad]);
    return null;
  }
  function themenListe() {
    return client.from('lernthemen').select('id,thema,bereich,notiz,user_id,erstellt').order('id', { ascending: false });
  }
  async function themaNeu(t) { const { error } = await client.from('lernthemen').insert(t); return error; }
  async function themaLoeschen(id) {
    const { data, error } = await client.from('lernthemen').delete().eq('id', id).select('id');
    return error || (data.length ? null : { message: 'Das darf nur, wer das Thema eingetragen hat.' });
  }

  async function abgleichen() {
    if (!bereit || !nutzer || laeuft) return;
    laeuft = true;
    try {
      setzeStatus('Synchronisiere …');
      const { data, error } = await client.from('fortschritt').select('daten').eq('user_id', nutzer.id).maybeSingle();
      if (error) { setzeStatus('Fehler beim Laden: ' + error.message); return; }
      const vorher = JSON.stringify(fortschritt);
      fortschritt = zusammenfuehren(fortschritt, data && data.daten);
      try { localStorage.setItem(SPEICHER_KEY, JSON.stringify(fortschritt)); } catch (e) { /* egal */ }
      if (JSON.stringify(fortschritt) !== vorher) aktualisiereAnsicht();
      const { error: fehler } = await client.from('fortschritt')
        .upsert({ user_id: nutzer.id, daten: fortschritt, aktualisiert: new Date().toISOString() });
      setzeStatus(fehler
        ? 'Fehler beim Speichern: ' + fehler.message
        : 'Zuletzt synchronisiert um ' + new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr');
      // Wer in der Rangliste ist, bekommt dort seine aktuellen Zahlen
      if (eintrag === undefined) await ladeEintrag();
      if (eintrag) await ranglisteSchreiben(daten => client.from('rangliste').update(daten).eq('user_id', nutzer.id));
    } catch (e) {
      setzeStatus('Offline – wird später synchronisiert');
    } finally {
      laeuft = false;
    }
  }

  function planeUpload() {
    if (!nutzer) return;
    clearTimeout(timer);
    timer = setTimeout(abgleichen, 1500);
  }

  async function anmelden(email, passwort) {
    const { error } = await client.auth.signInWithPassword({ email, password: passwort });
    return error;
  }
  async function registrieren(email, passwort) {
    const { data, error } = await client.auth.signUp({ email, password: passwort });
    if (error) return error;
    // Falls in Supabase "E-Mail bestätigen" noch aktiv ist, gibt es noch keine Sitzung
    if (!data.session) return { message: 'Bitte bestätige zuerst den Link in der E-Mail von Supabase und melde dich dann an.' };
    return null;
  }
  async function abmelden() { await client.auth.signOut(); }

  // KI-Bewertung über die Edge Function "bewerten" (Gemini). null = nicht verfügbar → Begriffsprüfung
  let kiAus = false;
  // Einfache Erklärung der Musterlösung. Ergebnis: Text, oder { fehler: '…' }
  async function kiErklaeren(frage, musterloesung) {
    if (!aktiv || !nutzer) return { fehler: 'anmelden' };
    try {
      const ablauf = new Promise(r => setTimeout(() => r({ error: { message: 'Zeitüberschreitung' } }), 30000));
      const { data, error } = await Promise.race([
        client.functions.invoke(cfg.kiFunktion || 'bewerten', { body: { modus: 'erklaeren', frage, musterloesung } }),
        ablauf,
      ]);
      if (error) {
        const status = error.context && error.context.status;
        let info = status ? 'Code ' + status : error.message || '';
        try { const d = await error.context.json(); info += ': ' + (d.fehler || '') + (d.details ? ' – ' + d.details : ''); } catch (e) { /* kein JSON */ }
        return { fehler: status === 400 ? 'veraltet' : 'fehler', info: info.slice(0, 300) };
      }
      return data && data.erklaerung ? data.erklaerung : { fehler: 'fehler', info: 'leere Antwort' };
    } catch (e) { return { fehler: 'fehler', info: String(e && e.message || e).slice(0, 300) }; }
  }

  async function kiBewerten(frage, musterloesung, antwort, einfach) {
    if (!aktiv || !nutzer || kiAus) return null;
    try {
      const ablauf = new Promise(r => setTimeout(() => r({ error: { message: 'Zeitüberschreitung' } }), 20000));
      const { data, error } = await Promise.race([
        client.functions.invoke(cfg.kiFunktion || 'bewerten', { body: { frage, musterloesung, antwort, einfach: !!einfach } }),
        ablauf,
      ]);
      if (error) {
        const status = error.context && error.context.status;
        if (status === 404 || status === 500) kiAus = true; // nicht eingerichtet → in dieser Sitzung nicht mehr versuchen
        return null;
      }
      return data && typeof data.punkte === 'number' ? data : null;
    } catch (e) { return null; }
  }

  if (aktiv) {
    client.auth.onAuthStateChange((event, session) => {
      const vorher = nutzer;
      nutzer = session ? session.user : null;
      if (!nutzer || (vorher && vorher.id !== nutzer.id)) eintrag = undefined;
      if (!nutzer) setzeStatus('Nicht angemeldet');
      aktualisiereKopf();
      // Bis app.js geladen ist (Sync.start), nur den Nutzer merken
      if (!bereit) return;
      // setTimeout: Supabase-Aufrufe nicht direkt im Callback ausführen
      if (nutzer && (!vorher || vorher.id !== nutzer.id)) setTimeout(abgleichen, 0);
      if (!!vorher !== !!nutzer) setTimeout(aktualisiereAnsicht, 0);
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') abgleichen(); });
    window.addEventListener('online', abgleichen);
  }

  return {
    aktiv,
    get nutzer() { return nutzer; },
    get status() { return status; },
    get ranglisteEintrag() { return eintrag; },
    start, planeUpload, abgleichen, anmelden, registrieren, abmelden, aktualisiereKopf, kiBewerten, kiErklaeren,
    ladeEintrag, ranglisteSpeichern, ranglisteVerlassen, ranglisteLaden,
    ergebnisseLaden, istVerwalter, ergebnisseErsetzen,
    pdfListe, pdfHochladen, pdfLaden, pdfLoeschen, themenListe, themaNeu, themaLoeschen,
  };
})();
