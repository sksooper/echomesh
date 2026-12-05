import colors from 'tailwindcss/colors';
import plugin from 'tailwindcss/plugin';

/*
 * Ciemny motyw bez zmieniania komponentów: kolory używane w interfejsie (white i rodziny poniżej) nie są
 * wpisane na sztywno, tylko czytane ze zmiennych CSS (--slate-100 itd.). W jasnym motywie zmienne mają zwykłe
 * wartości Tailwinda, a w ciemnym (klasa "dark" na <html>) skala jest ODWRACANA: 50 <-> 950, 100 <-> 900, …
 * Dzięki temu np. bg-white (karta) staje się ciemnym granatem, text-slate-900 — jasnym tekstem, a przycisk
 * bg-slate-900 text-white — jasnym przyciskiem z ciemnym napisem. Kontrast zostaje zachowany "z automatu".
 */
const FAMILIES = ['slate', 'red', 'orange', 'amber', 'green', 'blue', 'indigo', 'violet', 'pink'];
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

/** "#0f172a" -> "15 23 42" (format potrzebny do rgb(var(--x) / alfa), dzięki któremu działa np. bg-white/95). */
const rgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
};

/** Odcień w ciemnym motywie: lustrzany, ale 500 -> 400 (szary tekst pomocniczy byłby za ciemny na ciemnym tle). */
const darkShade = (shade) => (shade === 500 ? 400 : SHADES[SHADES.length - 1 - SHADES.indexOf(shade)]);

function cssVars(dark) {
  const vars = { '--white': dark ? rgb(colors.slate[900]) : '255 255 255' };
  for (const family of FAMILIES) {
    for (const shade of SHADES) vars[`--${family}-${shade}`] = rgb(colors[family][dark ? darkShade(shade) : shade]);
  }
  return vars;
}

// Klasy Tailwinda (bg-slate-100, text-red-600, …) odwołują się do zmiennych zamiast do stałych kolorów
const themed = Object.fromEntries(
  FAMILIES.map((family) => [family, Object.fromEntries(SHADES.map((s) => [s, `rgb(var(--${family}-${s}) / <alpha-value>)`]))]),
);

export default {
  darkMode: 'class', // ciemny motyw włączany klasą "dark" na <html> (src/theme.tsx)
  content: ['./index.html', './src/**/*.{ts,tsx}'], // Tailwind generuje tylko użyte klasy
  theme: {
    extend: {
      colors: { ...themed, white: 'rgb(var(--white) / <alpha-value>)' },
      // domyślny kolor ramek (border, divide-y) też z palety, żeby w ciemnym motywie nie świecił na jasnoszaro
      borderColor: { DEFAULT: 'rgb(var(--slate-200) / <alpha-value>)' },
    },
  },
  plugins: [plugin(({ addBase }) => addBase({ ':root': cssVars(false), '.dark': cssVars(true) }))],
};
