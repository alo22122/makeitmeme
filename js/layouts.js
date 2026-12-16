// Passgenaue Textbox-Layouts für Meme-Vorlagen (Koordinaten in % des Bildes)
// Wenn eine Vorlage keinen speziellen Eintrag hat, wird das klassische Oben/Unten-Layout verwendet.

export const DEFAULT_BOXES = [
  { label: "Oberer Text", placeholder: "Wenn der Lehrer sagt...", x: 4, y: 4, w: 92, h: 24, color: "#FFFFFF", stroke: true },
  { label: "Unterer Text", placeholder: "Ich warte bis es leise ist", x: 4, y: 72, w: 92, h: 24, color: "#FFFFFF", stroke: true },
];

const TWO_PANEL_RIGHT = (l1, l2, p1, p2) => [
  { label: l1, placeholder: p1, x: 51, y: 5, w: 46, h: 40, color: "#18181B", stroke: false },
  { label: l2, placeholder: p2, x: 51, y: 55, w: 46, h: 40, color: "#18181B", stroke: false },
];

const FOUR_ROW_LEFT = [
  { label: "Stufe 1 (Klein)", placeholder: "Selber lernen", x: 3, y: 3, w: 45, h: 20, color: "#18181B", stroke: false },
  { label: "Stufe 2 (Normal)", placeholder: "Zusammenfassung lesen", x: 3, y: 28, w: 45, h: 20, color: "#18181B", stroke: false },
  { label: "Stufe 3 (Groß)", placeholder: "Kurz vor der Stunde fragen", x: 3, y: 53, w: 45, h: 20, color: "#18181B", stroke: false },
  { label: "Stufe 4 (Galaxie-Gehirn)", placeholder: "Einfach raten & hoffen", x: 3, y: 78, w: 45, h: 20, color: "#18181B", stroke: false },
];

export const TEMPLATE_BOXES = {
  // 2-Panel Rechts
  "drake-hotline-bling": TWO_PANEL_RIGHT("Ablehnen (Oben rechts)", "Zustimmen (Unten rechts)", "Hausaufgaben machen", "MemeKlasse spielen"),
  "tuxedo-winnie-the-pooh": TWO_PANEL_RIGHT("Normal (Oben rechts)", "Edel / Schick (Unten rechts)", "Normales Wort", "Schlaues Fremdwort"),
  "panik-kalm-panik": [
    { label: "1. Panik (Oben)", placeholder: "Morgen ist Mathe-Test", x: 4, y: 4, w: 46, h: 27, color: "#18181B", stroke: false },
    { label: "2. Kalm (Mitte)", placeholder: "Es ist nur Bruchrechnen", x: 4, y: 36, w: 46, h: 27, color: "#18181B", stroke: false },
    { label: "3. PANIK (Unten)", placeholder: "Du hast keinen Taschenrechner", x: 4, y: 69, w: 46, h: 27, color: "#18181B", stroke: false },
  ],
  "clown-applying-makeup": [
    { label: "Stufe 1", placeholder: "Ich fange heute früh an", x: 4, y: 3, w: 46, h: 21, color: "#18181B", stroke: false },
    { label: "Stufe 2", placeholder: "Erstmal 10 Min Pause", x: 4, y: 27, w: 46, h: 21, color: "#18181B", stroke: false },
    { label: "Stufe 3", placeholder: "Morgen früh reicht auch", x: 4, y: 52, w: 46, h: 21, color: "#18181B", stroke: false },
    { label: "Stufe 4 (Voller Clown)", placeholder: "Es im Bus abschreiben", x: 4, y: 77, w: 46, h: 21, color: "#18181B", stroke: false },
  ],

  // 4-Row Brain
  "expanding-brain": FOUR_ROW_LEFT,
  "gb": FOUR_ROW_LEFT,

  // Knöpfe & Entscheidungen
  "two-buttons": [
    { label: "Linker Knopf", placeholder: "Für Mathe lernen", x: 6, y: 8, w: 38, h: 22, color: "#18181B", stroke: false },
    { label: "Rechter Knopf", placeholder: "Noch eine Runde zocken", x: 46, y: 4, w: 42, h: 22, color: "#18181B", stroke: false },
    { label: "Schwitzende Person (Unten)", placeholder: "Ich vor der Klassenarbeit", x: 10, y: 76, w: 80, h: 20, color: "#FFFFFF", stroke: true },
  ],
  "ds": [
    { label: "Linker Knopf", placeholder: "Option 1", x: 6, y: 8, w: 38, h: 22, color: "#18181B", stroke: false },
    { label: "Rechter Knopf", placeholder: "Option 2", x: 46, y: 4, w: 42, h: 22, color: "#18181B", stroke: false },
    { label: "Schwitzende Person", placeholder: "Ich", x: 10, y: 76, w: 80, h: 20, color: "#FFFFFF", stroke: true },
  ],

  // Beziehungen & Gruppen-Labels
  "distracted-boyfriend": [
    { label: "Neue Ablenkung (Links)", placeholder: "Handy / TikTok", x: 4, y: 68, w: 32, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Ich / Person (Mitte)", placeholder: "Ich", x: 42, y: 44, w: 24, h: 20, color: "#FFFFFF", stroke: true },
    { label: "Eigentliche Aufgabe (Rechts)", placeholder: "Hausaufgaben", x: 66, y: 56, w: 32, h: 24, color: "#FFFFFF", stroke: true },
  ],
  "dg": [
    { label: "Neue Ablenkung (Links)", placeholder: "Neue Serie", x: 4, y: 68, w: 32, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Person (Mitte)", placeholder: "Ich", x: 42, y: 44, w: 24, h: 20, color: "#FFFFFF", stroke: true },
    { label: "Aufgabe (Rechts)", placeholder: "Schlafen", x: 66, y: 56, w: 32, h: 24, color: "#FFFFFF", stroke: true },
  ],
  "woman-yelling-at-cat": [
    { label: "Schreiende Frau (Links)", placeholder: "Lehrer: Ihr hattet 2 Wochen Zeit!", x: 4, y: 6, w: 44, h: 28, color: "#FFFFFF", stroke: true },
    { label: "Verwirrte Katze (Rechts)", placeholder: "Ich, der gestern angefangen hat", x: 52, y: 6, w: 44, h: 28, color: "#FFFFFF", stroke: true },
  ],
  "three-headed-dragon": [
    { label: "Linker Drache (Ernst)", placeholder: "Mathe", x: 4, y: 68, w: 28, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Mittlerer Drache (Ernst)", placeholder: "Deutsch", x: 36, y: 68, w: 28, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Rechter Drache (Quatsch)", placeholder: "Kunst", x: 68, y: 68, w: 28, h: 24, color: "#FFFFFF", stroke: true },
  ],
  "spider-man-triple": [
    { label: "Spider-Man Links", placeholder: "Ich", x: 4, y: 12, w: 28, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Spider-Man Mitte", placeholder: "Mein Freund", x: 36, y: 8, w: 28, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Spider-Man Rechts", placeholder: "Google", x: 68, y: 12, w: 28, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "epic-handshake": [
    { label: "Linke Person", placeholder: "Streber", x: 4, y: 12, w: 34, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Rechte Person", placeholder: "Faulenzer", x: 62, y: 12, w: 34, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Gemeinsamkeit (Mitte)", placeholder: "Ferien wollen", x: 28, y: 66, w: 44, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "two-paths": [
    { label: "Schöner Weg (Links)", placeholder: "Hausaufgaben direkt machen", x: 4, y: 60, w: 40, h: 26, color: "#FFFFFF", stroke: true },
    { label: "Gruseliger Weg (Rechts)", placeholder: "Alles bis Sonntag 22 Uhr schieben", x: 56, y: 60, w: 40, h: 26, color: "#FFFFFF", stroke: true },
  ],

  // 4-Panel & Story Memes
  "gru-s-plan": [
    { label: "1. Plan-Idee (Oben links)", placeholder: "Früh schlafen gehen", x: 26, y: 8, w: 23, h: 38, color: "#18181B", stroke: false },
    { label: "2. Ausführung (Oben rechts)", placeholder: "Um 21 Uhr im Bett liegen", x: 75, y: 8, w: 23, h: 38, color: "#18181B", stroke: false },
    { label: "3. Plötzliches Problem (Unten links)", placeholder: "Nur kurz aufs Handy schauen", x: 26, y: 56, w: 23, h: 38, color: "#18181B", stroke: false },
    { label: "4. Realisation (Unten rechts)", placeholder: "Es ist 03:30 Uhr", x: 75, y: 56, w: 23, h: 38, color: "#18181B", stroke: false },
  ],
  "anakin-padme-4-panel": [
    { label: "Anakin (Oben links)", placeholder: "Wir schreiben morgen keinen Test.", x: 4, y: 36, w: 44, h: 14, color: "#FFFFFF", stroke: true },
    { label: "Padmé hofft (Oben rechts)", placeholder: "Oder? Einen unangekündigten?", x: 52, y: 36, w: 44, h: 14, color: "#FFFFFF", stroke: true },
    { label: "Padmé schockiert (Unten rechts)", placeholder: "Wir schreiben doch keinen Test, oder?!", x: 52, y: 82, w: 44, h: 15, color: "#FFFFFF", stroke: true },
  ],
  "sad-pablo-escobar": [
    { label: "Oben (Warten)", placeholder: "Ich nach Abgabe des Tests...", x: 4, y: 4, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Mitte", placeholder: "Warten auf die Note...", x: 4, y: 42, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Unten", placeholder: "Endlich Wochenende", x: 4, y: 74, w: 92, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "bike-fall": [
    { label: "Oben (Fahren)", placeholder: "Ich lerne nicht", x: 6, y: 6, w: 48, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Mitte (Stock)", placeholder: "Unangekündigter Test", x: 6, y: 40, w: 48, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Unten (Sturz)", placeholder: "Warum passiert mir das?!", x: 6, y: 74, w: 60, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "boardroom-meeting-suggestion": [
    { label: "Chef-Frage (Oben)", placeholder: "Wie machen wir den Unterricht spannender?", x: 4, y: 4, w: 92, h: 18, color: "#18181B", stroke: false },
    { label: "Idee 1 (Links)", placeholder: "Mehr Tests!", x: 4, y: 34, w: 28, h: 20, color: "#18181B", stroke: false },
    { label: "Idee 2 (Mitte)", placeholder: "Mehr Hausaufgaben!", x: 36, y: 34, w: 28, h: 20, color: "#18181B", stroke: false },
    { label: "Gute Idee / Rauswurf (Rechts)", placeholder: "Weniger Hausaufgaben", x: 68, y: 34, w: 28, h: 20, color: "#18181B", stroke: false },
  ],
  "scooby-doo-mask-reveal": [
    { label: "Verdächtiger (Oben)", placeholder: "Schwere Mathe-Aufgabe", x: 4, y: 4, w: 46, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Echte Identität (Unten)", placeholder: "Plus und Minus rechnen", x: 4, y: 54, w: 46, h: 24, color: "#FFFFFF", stroke: true },
  ],
  "reveal": [
    { label: "Verdächtiger (Oben)", placeholder: "Schwere Aufgabe", x: 4, y: 4, w: 46, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Echte Identität (Unten)", placeholder: "Einfache Formel", x: 4, y: 54, w: 46, h: 24, color: "#FFFFFF", stroke: true },
  ],

  // Schilder, Karten & Dialoge
  "uno-draw-25-cards": [
    { label: "Bedingung auf der Karte (Links)", placeholder: "Gib zu, dass du nicht gelernt hast", x: 10, y: 26, w: 36, h: 34, color: "#18181B", stroke: false },
    { label: "Spieler mit 25 Karten (Rechts)", placeholder: "Ich:", x: 55, y: 8, w: 40, h: 18, color: "#FFFFFF", stroke: true },
  ],
  "change-my-mind": [
    { label: "Text auf dem Schild", placeholder: "Freitags sollte schulfrei sein", x: 34, y: 54, w: 44, h: 24, color: "#18181B", stroke: false },
  ],
  "trade-offer": [
    { label: "Ich bekomme (Links)", placeholder: "Deine Hausaufgaben", x: 4, y: 26, w: 42, h: 36, color: "#FFFFFF", stroke: true },
    { label: "Du bekommst (Rechts)", placeholder: "Ein Dankeschön", x: 54, y: 26, w: 42, h: 36, color: "#FFFFFF", stroke: true },
  ],
  "always-has-been": [
    { label: "Astronaut 1 (Links)", placeholder: "Moment, das kommt alles im Test dran?", x: 6, y: 18, w: 42, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Astronaut 2 (Rechts)", placeholder: "War schon immer so.", x: 54, y: 8, w: 40, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "astronaut": [
    { label: "Astronaut 1 (Links)", placeholder: "Moment, das kommt im Test?", x: 6, y: 18, w: 42, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Astronaut 2 (Rechts)", placeholder: "War schon immer so.", x: 54, y: 8, w: 40, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "left-exit-12-off-ramp": [
    { label: "Geradeaus (Linkes Schild)", placeholder: "Vernünftig lernen", x: 18, y: 10, w: 30, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Ausfahrt (Rechtes Schild)", placeholder: "Prokrastinieren", x: 56, y: 10, w: 32, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Auto (Unten)", placeholder: "Ich", x: 36, y: 74, w: 28, h: 16, color: "#FFFFFF", stroke: true },
  ],
  "mother-ignoring-kid-drowning-in-a-pool": [
    { label: "Lieblingskind (Links oben)", placeholder: "Mathe & Deutsch", x: 4, y: 8, w: 38, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Kind im Wasser (Rechts)", placeholder: "Kunst & Musik", x: 56, y: 18, w: 38, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Skelett unter Wasser (Unten)", placeholder: "Mein Schlafrhythmus", x: 24, y: 74, w: 52, h: 20, color: "#FFFFFF", stroke: true },
  ],
  "running-away-balloon": [
    { label: "Person (Links)", placeholder: "Ich", x: 4, y: 42, w: 28, h: 20, color: "#18181B", stroke: false },
    { label: "Ballon (Oben rechts)", placeholder: "Gute Noten", x: 58, y: 10, w: 36, h: 20, color: "#18181B", stroke: false },
    { label: "Pinkes Monster (Mitte)", placeholder: "Müdigkeit", x: 34, y: 58, w: 36, h: 20, color: "#18181B", stroke: false },
  ],
  "balloon": [
    { label: "Person (Links)", placeholder: "Ich", x: 4, y: 42, w: 28, h: 20, color: "#18181B", stroke: false },
    { label: "Ballon (Oben rechts)", placeholder: "Gute Noten", x: 58, y: 10, w: 36, h: 20, color: "#18181B", stroke: false },
    { label: "Pinkes Monster (Mitte)", placeholder: "Müdigkeit", x: 34, y: 58, w: 36, h: 20, color: "#18181B", stroke: false },
  ],
  "is-this-a-pigeon": [
    { label: "Mann (Links)", placeholder: "Ich", x: 6, y: 34, w: 30, h: 18, color: "#FFFFFF", stroke: true },
    { label: "Schmetterling (Rechts)", placeholder: "5 Minuten Pause", x: 60, y: 10, w: 36, h: 20, color: "#FFFFFF", stroke: true },
    { label: "Untertitel (Unten)", placeholder: "Ist das schon Wochenende?", x: 10, y: 80, w: 80, h: 16, color: "#FFFFFF", stroke: true },
  ],
  "batman-slapping-robin": [
    { label: "Robin (Links)", placeholder: "Ich mag Montag!", x: 4, y: 6, w: 42, h: 22, color: "#18181B", stroke: false },
    { label: "Batman (Rechts)", placeholder: "Halt stopp!", x: 54, y: 6, w: 42, h: 22, color: "#18181B", stroke: false },
  ],
  "buff-doge-vs-cheems": [
    { label: "Starker Doge (Links)", placeholder: "Ich in der 5. Klasse", x: 4, y: 6, w: 42, h: 22, color: "#18181B", stroke: false },
    { label: "Kleiner Cheems (Rechts)", placeholder: "Ich heute vor einem Test", x: 54, y: 6, w: 42, h: 22, color: "#18181B", stroke: false },
  ],
  "they-re-the-same-picture": [
    { label: "Linkes Bild (Oben links)", placeholder: "Montag", x: 4, y: 10, w: 38, h: 26, color: "#18181B", stroke: false },
    { label: "Rechtes Bild (Oben rechts)", placeholder: "Dienstag", x: 48, y: 10, w: 38, h: 26, color: "#18181B", stroke: false },
  ],
  "flex-tape": [
    { label: "Schaden / Problem (Oben)", placeholder: "Schlechte Mathe-Note", x: 4, y: 4, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Flex Tape / Lösung (Unten)", placeholder: "Mündliche Mitarbeit", x: 4, y: 74, w: 92, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "bell-curve": [
    { label: "Anfänger (Links)", placeholder: "Einfach raten", x: 4, y: 55, w: 28, h: 26, color: "#18181B", stroke: false },
    { label: "Mittelmaß (Mitte)", placeholder: "3 Stunden Formeln lernen", x: 34, y: 14, w: 34, h: 24, color: "#18181B", stroke: false },
    { label: "Genie (Rechts)", placeholder: "Einfach raten", x: 70, y: 55, w: 28, h: 26, color: "#18181B", stroke: false },
  ],
  "midwit": [
    { label: "Anfänger (Links)", placeholder: "Einfach raten", x: 4, y: 55, w: 28, h: 26, color: "#18181B", stroke: false },
    { label: "Mittelmaß (Mitte)", placeholder: "Alles auswendig lernen", x: 34, y: 14, w: 34, h: 24, color: "#18181B", stroke: false },
    { label: "Genie (Rechts)", placeholder: "Einfach raten", x: 70, y: 55, w: 28, h: 26, color: "#18181B", stroke: false },
  ],
  "soldier-protecting-sleeping-child": [
    { label: "Gefahren / Pfeile (Oben)", placeholder: "Unangekündigte Tests", x: 4, y: 6, w: 46, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Soldat (Mitte)", placeholder: "Unser Lieblingslehrer", x: 48, y: 12, w: 46, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Kind (Unten)", placeholder: "Die ganze Klasse", x: 36, y: 74, w: 54, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "gus-fring-we-are-not-the-same": [
    { label: "Du (Oben)", placeholder: "Du lernst für eine 1.", x: 4, y: 6, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Ich (Mitte)", placeholder: "Ich hoffe auf eine 4.", x: 4, y: 38, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Abschluss (Unten)", placeholder: "Wir sind nicht gleich.", x: 4, y: 76, w: 92, h: 20, color: "#FFFFFF", stroke: true },
  ],
  "say-the-line-bart-simpsons": [
    { label: "Klasse (Oben)", placeholder: "Sag deinen Spruch, Bart!", x: 4, y: 4, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Bart (Mitte)", placeholder: "Hatten wir Hausaufgaben auf?", x: 4, y: 40, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Reaktion (Unten)", placeholder: "ALLE JUBELN", x: 4, y: 74, w: 92, h: 22, color: "#FFFFFF", stroke: true },
  ],
  "who-killed-hannibal": [
    { label: "Aktion (Oben)", placeholder: "Ich: mache keine Hausaufgaben", x: 4, y: 4, w: 92, h: 24, color: "#FFFFFF", stroke: true },
    { label: "Frage (Unten)", placeholder: "Warum habe ich eine 5?!", x: 4, y: 72, w: 92, h: 24, color: "#FFFFFF", stroke: true },
  ],
  "friends": [
    { label: "Person 1 (Links)", placeholder: "Mathe", x: 4, y: 8, w: 42, h: 20, color: "#FFFFFF", stroke: true },
    { label: "Person 2 (Rechts)", placeholder: "Physik", x: 54, y: 8, w: 42, h: 20, color: "#FFFFFF", stroke: true },
    { label: "Antwort (Unten)", placeholder: "Nein!", x: 10, y: 78, w: 80, h: 18, color: "#FFFFFF", stroke: true },
  ],
  "home": [
    { label: "Kind fragt (Oben)", placeholder: "Können wir Make it Meme spielen?", x: 4, y: 4, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Mutter (Mitte)", placeholder: "Wir haben Spiele zu Hause!", x: 4, y: 40, w: 92, h: 22, color: "#FFFFFF", stroke: true },
    { label: "Zu Hause (Unten)", placeholder: "Mathe-Lernspiel", x: 4, y: 74, w: 92, h: 22, color: "#FFFFFF", stroke: true },
  ],
};

export function getTemplateBoxes(templateId) {
  return TEMPLATE_BOXES[templateId] || DEFAULT_BOXES;
}
