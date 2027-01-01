// Was der Hafen sagt. Schlüssel = Name hinter 'sag.', je Eintrag [Satz, Tempo, Aussprache für Pico, falls sie von der Schreibweise abweicht].
// Kurz und trocken. Einzelne Wörter langsam, sonst versteht man sie im Gefecht nicht.
export const LINES = {
  // Runde
  start: [['Moin. Hafen ist offen.', 130], ['Moin. Bitte nicht rennen.', 118]],
  minute: [['Noch eine Minute.', 122]],
  zehn: [['Noch zehn Sekunden.', 124]],
  vorn: [['Führung übernommen.', 116]],
  hinten: [['Führung verloren.', 122]],
  sieg: [['Feierabend. Gewonnen.', 118], ['Gewonnen. Gibt Fischbrötchen.', 122]],
  verloren: [['Feierabend. Morgen wieder.', 126], ['Schwamm drüber.', 106]],
  // Mehrere am Stück
  erster: [['Erste Ladung gelöscht.', 124]],
  doppelpack: [['Doppelpack.', 102], ['Noch einer.', 102]],
  dreierpack: [['Dreierpack.', 97], ['Mengenrabatt.', 106]],
  viererpack: [['Viererpack.', 96]],
  palette: [['Ganze Palette.', 102]],
  // Ohne zu sterben
  serie5: [['Akkordarbeit.', 102]],
  serie10: [['Überstunden.', 110]],
  serie15: [['Das geht zum Betriebsrat.', 130]],
  // Wie es passiert ist
  fern: [['Fernlieferung.', 112], ['Porto zahlt Empfänger.', 116]],
  luft: [['Luftfracht.', 100], ['Das war keine Möwe.', 116, 'Das war keine Möhwe.']],
  direkt: [['Direkt zugestellt.', 128], ['Frohes Neues.', 112]],
  blind: [['Blindflug.', 98]],
  zange: [['Handarbeit.', 104]],
  achtern: [['Von achtern.', 108], ['Schulterblick vergessen.', 126]],
  rache: [['Retoure.', 98], ['Zurück an Absender.', 124]],
  kopf: [['Kopf einziehen.', 112], ['Hier ist Helmpflicht.', 108]],
  haken: [['Vorsicht, schwebende Last.', 118]],
  wand: [['Über Bande.', 102]],
  slide: [['Frisch gewischt.', 104]],
  surf: [['Surfen am Arbeitsplatz.', 138, 'Sörfen am Arbeitsplatz.']],
  postraub: [['Postraub.', 96]],
  // Mir passiert
  nass: [['Mann über Bord.', 106], ['Nicht vom Beckenrand springen.', 138]],
  unfall: [['Arbeitsunfall.', 118]],
  rekord: [['Bestzeit.', 100]],
  tempo: [['Hier ist Tempo dreißig.', 138]],
  blitz: [['Geblitzt.', 92], ['Schönes Foto.', 104]],
  raser: [['Punkte in Flensburg.', 112], ['Einen Monat zu Fuß.', 116]],
  klecks: [['Das bringt Glück.', 96], ['Eins zu null für die Möwe.', 130, 'Eins zu null für die Möhwe.']],
  rausch: [['Hopfenrausch.', 100], ['Wer hat das genehmigt?', 122]],
  schein: [['Bestanden. Gilt nur im Hafen.', 114]],
  // Eilpaket: es fällt, ich liefere, ein anderer liefert, es platzt
  paket: [['Achtung, Luftpost.', 112], ['Eilpaket. Wer hat Zeit?', 118]],
  geliefert: [['Einmal unterschreiben, bitte.', 132], ['Pünktlich. Glaubt uns keiner.', 124]],
  nachbar: [['Abgegeben beim Nachbarn.', 126]],
  geplatzt: [['War wohl zerbrechlich.', 120], ['Annahme verweigert.', 106]],
  // Waffenleiter: letzte Stufe, gewonnen
  sprosse: [['Letzte Sprosse. Gut festhalten.', 126]],
  leiter: [['Gewonnen. Leiter bitte wegräumen.', 124]],
  // Silvester: Er zählt die Sekunden mit, jede Zahl muss in ihre Sekunde passen
  n10: [['Zehn.', 88]], n9: [['Neun.', 86]], n8: [['Acht.', 80]], n7: [['Sieben.', 92]], n6: [['Sechs.', 88]], n5: [['Fünf.', 80]], n4: [['Vier.', 82]], n3: [['Drei.', 84]], n2: [['Zwei.', 86]], n1: [['Eins.', 86]],
  neujahr: [['Frohes neues Jahr!', 94]],
};
