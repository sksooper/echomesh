import { LANGS, useI18n } from '../i18n';

/** Przełącznik języka PL / EN / UA — zmiana działa od razu, bez przeładowania strony (wybór zapamiętuje przeglądarka). */
export default function LanguageSwitcher() {
  const { lang, setLang, t } = useI18n();

  return (
    <div role="group" aria-label={t('Język')} className="flex overflow-hidden rounded border border-slate-300 text-xs font-medium">
      {LANGS.map((l) => (
        <button
          key={l.code}
          type="button"
          onClick={() => setLang(l.code)}
          aria-pressed={lang === l.code}
          title={l.name}
          lang={l.code}
          className={`px-2 py-1 ${lang === l.code ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
