/**
 * German UI texts. Active when Home Assistant's language (<html lang>) or, failing that, the browser
 * language is German. Texts without an entry stay as they are, so nothing breaks when a string is missing.
 */
const DE: Record<string, string> = {
  // Navigation and card titles
  'Overview': 'Übersicht', 'Rooms': 'Räume', 'Listening': 'Wiedergabe', 'Weather': 'Wetter', 'Lights': 'Lichter',
  'Climate': 'Klima', 'Coffee': 'Kaffee', 'Dishwasher': 'Geschirrspüler', 'Car': 'Auto', 'Robot vacuum': 'Saugroboter',
  '3D printer': '3D-Drucker', 'Network': 'Netzwerk', 'Energy': 'Energie', 'Camera': 'Kamera',
  'Living room': 'Wohnzimmer', 'Kitchen': 'Küche', 'Bedroom': 'Schlafzimmer', 'Hallway': 'Flur', 'Studio': 'Arbeitszimmer',
  'Bathroom': 'Bad', 'Dining room': 'Esszimmer', 'Office': 'Büro', 'Garden': 'Garten',
  // Status and general
  'Unavailable': 'Nicht verfügbar', 'Unknown': 'Unbekannt', 'Off': 'Aus', 'On': 'An', 'Idle': 'Bereit',
  'All quiet': 'Alles ruhig', 'Quiet': 'Ruhig', 'All lights are off': 'Alle Lichter sind aus',
  'No lights on': 'Keine Lichter an', 'Now': 'Jetzt', 'Today': 'Heute', 'Tomorrow': 'Morgen',
  'Disconnected': 'Getrennt',
  'Home Assistant is disconnected. Controls are unavailable.': 'Home Assistant ist getrennt. Die Steuerung ist nicht verfügbar.',
  'Check the Home Assistant connection': 'Verbindung zu Home Assistant prüfen',
  'Nothing connected here yet': 'Hier ist noch nichts verbunden',
  'Nothing to control here yet': 'Hier gibt es noch nichts zu steuern',
  'Devices assigned to this room will appear as we add them.': 'Dem Raum zugewiesene Geräte erscheinen hier, sobald sie ergänzt sind.',
  // Weather
  'Sunny': 'Sonnig', 'Clear': 'Klar', 'Clear night': 'Klare Nacht', 'Cloudy': 'Bewölkt', 'Partly cloudy': 'Teils bewölkt',
  'Rain': 'Regen', 'Rainy': 'Regen', 'Heavy rain': 'Starkregen', 'Pouring': 'Starkregen', 'Thunderstorms': 'Gewitter',
  'Snow': 'Schnee', 'Snowy': 'Schnee', 'Sleet': 'Schneeregen', 'Windy': 'Windig', 'Fog': 'Nebel', 'Hail': 'Hagel',
  'Exceptional': 'Außergewöhnlich',
  // Dishwasher: states
  'Ready': 'Bereit', 'Delayed start': 'Startverzögerung', 'Washing': 'Spült', 'Paused': 'Pausiert',
  'Needs attention': 'Achtung erforderlich', 'Finished': 'Fertig', 'Error': 'Fehler', 'Stopping': 'Stoppt',
  'Running': 'Läuft', 'Start': 'Start', 'Stop': 'Stopp', 'Tap to stop': 'Zum Stoppen tippen',
  'Ready to unload': 'Bereit zum Ausräumen',
  'Turn on Remote Start on the dishwasher to start it from here': 'Aktiviere RemoteStart am Geschirrspüler, um ihn von hier zu starten',
  'Pick a program first.': 'Bitte zuerst ein Programm wählen.',
  'Door open': 'Tür offen', 'Door closed': 'Tür geschlossen', 'Locked': 'Verriegelt',
  'Salt needs refilling': 'Salz nachfüllen', 'Rinse aid needs refilling': 'Klarspüler nachfüllen',
  // Dishwasher: programs and options
  'Intensive 70°': 'Intensiv 70°', 'Auto 35-45°': 'Auto 35-45°', 'Auto 65-75°': 'Auto 65-75°', 'Eco 50°': 'Eco 50°',
  'Pre-rinse': 'Vorspülen', 'Quick 65°': 'Schnell 65°', 'Quick 45°': 'Schnell 45°', 'Short 60°': 'Kurz 60°',
  'Machine care': 'Maschinenpflege', 'Glass 40°': 'Glas 40°', 'Silence': 'Leise', 'Mixed Load': 'Mischbeladung',
  'Extra dry': 'Extra trocken', 'Intensive zone': 'Intensivzone',
};

const count = (c: number, one: string, many: string) => (c === 1 ? one : many);
const GREETING: Record<string, string> = { morning: 'Guten Morgen', afternoon: 'Guten Tag', evening: 'Guten Abend' };

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Good (morning|afternoon|evening)(?:, (.+))?\.$/, (m) => `${GREETING[m[1]]}${m[2] ? `, ${m[2]}` : ''}.`],
  [/^(\d+) lights? (?:is|are) on$/, (m) => `${m[1]} ${count(+m[1], 'Licht ist', 'Lichter sind')} an`],
  [/^(\d+) lights?, all off$/, (m) => `${m[1]} ${count(+m[1], 'Licht', 'Lichter')}, alle aus`],
  [/^(\d+) lights?, (\d+) on$/, (m) => `${m[1]} ${count(+m[1], 'Licht', 'Lichter')}, ${m[2]} an`],
  [/^(\d+) lights?$/, (m) => `${m[1]} ${count(+m[1], 'Licht', 'Lichter')}`],
  [/^(\d+) on$/, (m) => `${m[1]} an`],
  [/^(\d+) speakers? (?:or|and) screens?$/, (m) => `${m[1]} ${count(+m[1], 'Lautsprecher oder Bildschirm', 'Lautsprecher und Bildschirme')}`],
  [/^(.+) left$/, (m) => `noch ${m[1]}`],
  [/^done at (.+)$/, (m) => `fertig um ${m[1]}`],
  [/^Heating to (.+)$/, (m) => `Heizt auf ${m[1]}`],
  [/^Cooling to (.+)$/, (m) => `Kühlt auf ${m[1]}`],
  [/^Auto to (.+)$/, (m) => `Auto auf ${m[1]}`],
  [/^H (-?\d[\d.,]*°?)\s+L (-?\d[\d.,]*°?)$/, (m) => `Max ${m[1]} Min ${m[2]}`],
  [/^H (-?\d[\d.,]*°?)$/, (m) => `Max ${m[1]}`],
  [/^L (-?\d[\d.,]*°?)$/, (m) => `Min ${m[1]}`],
  [/^The dishwasher didn't respond: (.+)$/, (m) => `Der Geschirrspüler antwortet nicht: ${m[1]}`],
];

export function isGerman(): boolean {
  const lang = (document.documentElement.lang || navigator.language || '').toLowerCase();
  return lang.startsWith('de');
}

/** Translates one UI text; returns it unchanged when the UI is not German or no entry matches. */
export function t(text: string): string {
  if (!text || !isGerman()) return text;
  const hit = DE[text];
  if (hit !== undefined) return hit;
  for (const [re, fn] of PATTERNS) {
    const m = text.match(re);
    if (m) return fn(m);
  }
  if (text.includes(' · ')) return text.split(' · ').map(t).join(' · ');
  return text;
}
