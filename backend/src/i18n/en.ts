// Słownik: angielski. Klucz = tekst polski z kodu backendu (tr / tk). Kompletność sprawdza test i18n.test.ts.
const en: Record<string, string> = {
  'alarm lub syrena': 'alarm or siren',
  'Czujnik': 'Sensor',
  'Godzina (UTC)': 'Hour (UTC)',
  'głośna muzyka': 'loud music',
  'hałas': 'noise',
  'hałas uliczny': 'street noise',
  'huki i petardy': 'bangs and firecrackers',
  'krzyki': 'shouting',
  'Liczba pomiarów': 'Number of measurements',
  'Maks. hałas (dB)': 'Max. noise (dB)',
  'prace budowlane': 'construction work',
  'Przekroczono próg {threshold} dB: {level} dB': 'Threshold of {threshold} dB exceeded: {level} dB',
  'Przekroczono próg {threshold} dB: {level} dB (w pobliżu trwa wydarzenie: {event})': 'Threshold of {threshold} dB exceeded: {level} dB (an event is taking place nearby: {event})',
  'szczekanie': 'barking',
  'Zgłoszenie mieszkańca: {type}': 'Resident\'s report: {type}',
  'Średni hałas (dB)': 'Average noise (dB)',
};

export default en;
