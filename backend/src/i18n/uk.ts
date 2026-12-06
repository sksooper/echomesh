// Słownik: ukraiński. Klucz = tekst polski z kodu backendu (tr / tk). Kompletność sprawdza test i18n.test.ts.
const uk: Record<string, string> = {
  'alarm lub syrena': 'сигналізація або сирена',
  'Czujnik': 'Датчик',
  'Godzina (UTC)': 'Година (UTC)',
  'głośna muzyka': 'гучна музика',
  'hałas': 'шум',
  'hałas uliczny': 'вуличний шум',
  'huki i petardy': 'вибухи й петарди',
  'krzyki': 'крики',
  'Liczba pomiarów': 'Кількість вимірювань',
  'Maks. hałas (dB)': 'Макс. шум (dB)',
  'prace budowlane': 'будівельні роботи',
  'Przekroczono próg {threshold} dB: {level} dB': 'Перевищено поріг {threshold} dB: {level} dB',
  'Przekroczono próg {threshold} dB: {level} dB (w pobliżu trwa wydarzenie: {event})': 'Перевищено поріг {threshold} dB: {level} dB (поруч триває подія: {event})',
  'szczekanie': 'гавкіт',
  'Zgłoszenie mieszkańca: {type}': 'Звернення мешканця: {type}',
  'Średni hałas (dB)': 'Середній шум (dB)',
};

export default uk;
