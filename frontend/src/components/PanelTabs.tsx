import Icon, { IconName } from './Icon';

export type PanelTab<T extends string> = { id: T; label: string; icon: IconName; badge?: number };

type Props<T extends string> = {
  tabs: PanelTab<T>[];
  active: T | null;
  onSelect: (id: T) => void;
  /** top = nagłówek panelu bocznego (komputer), bottom = dolny pasek nawigacji (telefon). */
  placement: 'top' | 'bottom';
  className?: string;
};

/**
 * Zakładki panelu jako siatka "ikona + podpis": wszystkie mieszczą się naraz, bez przewijania w poziomie.
 * Podpis nie jest ucinany ("Zgłosze…"): dłuższy przechodzi do drugiej linii (z dzieleniem wyrazów w języku strony).
 * Zakładka ma stałą wysokość (ikona + dwie linie tekstu), a zawartość jest w niej wyśrodkowana w pionie: krótki
 * podpis nie zostawia pustej linii nad paskiem zaznaczenia, a wysokość paska — i rozmiar mapy — nie zmienia się
 * przy zmianie języka ani roli (zakładka "Moderacja"). Liczba przy ikonie (badge) zastępuje dopisek "(3)" w nazwie.
 */
export default function PanelTabs<T extends string>({ tabs, active, onSelect, placement, className = '' }: Props<T>) {
  return (
    <nav
      className={`grid bg-white ${placement === 'top' ? 'border-b' : 'border-t'} ${className}`}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelect(tab.id)}
            aria-pressed={selected}
            title={tab.label}
            className={`relative flex h-[3.75rem] min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] font-medium ${
              selected ? 'text-slate-900' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {/* pasek zaznaczenia: pod zakładką u góry panelu, nad zakładką w dolnej nawigacji */}
            {selected && (
              <span className={`absolute inset-x-2 h-0.5 rounded bg-slate-900 ${placement === 'top' ? 'bottom-0' : 'top-0'}`} />
            )}
            <span className="relative">
              <Icon name={tab.icon} />
              {tab.badge !== undefined && tab.badge > 0 && (
                <span className="absolute -right-2.5 -top-1.5 min-w-[1.1rem] rounded-full bg-red-600 px-1 text-center text-[10px] leading-4 text-white">
                  {tab.badge > 99 ? '99+' : tab.badge}
                </span>
              )}
            </span>
            {/* do dwóch linii, wyśrodkowany */}
            <span className="line-clamp-2 w-full hyphens-auto break-words text-center leading-[1.25]">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
