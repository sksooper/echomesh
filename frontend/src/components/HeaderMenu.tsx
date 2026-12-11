import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import Icon from './Icon';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeToggle from './ThemeToggle';

type NavItem<V extends string> = { id: V; label: string };

type Props<V extends string> = {
  navItems: NavItem<V>[];
  view: V;
  onView: (view: V) => void;
  /** "Jan Kowalski · Analityk" */
  userLabel: string | null;
  statusText: string;
  ok: boolean;
  onLogout: () => void;
  onChangePassword: () => void;
};

/**
 * Menu nagłówka na wąskich ekranach (telefon): przycisk ☰ rozwija listę z widokami, stanem systemu,
 * językiem, motywem i wylogowaniem. Na szerszych ekranach te elementy są widoczne w nagłówku (Dashboard).
 */
export default function HeaderMenu<V extends string>({
  navItems,
  view,
  onView,
  userLabel,
  statusText,
  ok,
  onLogout,
  onChangePassword,
}: Props<V>) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  // zamykanie kliknięciem poza menu i klawiszem Escape
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t('Menu')}
        className="rounded border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100"
      >
        <Icon name={open ? 'close' : 'menu'} />
      </button>

      {open && (
        <div className="absolute right-0 top-11 z-50 w-64 space-y-3 rounded-lg bg-white p-3 text-sm shadow-lg ring-1 ring-slate-200">
          {userLabel && <div className="truncate font-medium">{userLabel}</div>}
          <div className="flex items-center gap-2 text-slate-600">
            <span className={`h-2.5 w-2.5 rounded-full ${ok ? 'bg-green-500' : 'bg-red-500'}`} />
            {statusText}
          </div>

          <nav className="grid gap-1 border-t pt-3">
            {navItems.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onView(n.id);
                  setOpen(false);
                }}
                className={`rounded px-3 py-2 text-left font-medium ${
                  view === n.id ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                {n.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center justify-between gap-2 border-t pt-3">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>

          <div className="grid gap-2">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onChangePassword();
              }}
              className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded border border-slate-300 px-3 py-2 hover:bg-slate-50"
            >
              <Icon name="key" size={16} />
              {t('Zmień hasło')}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full whitespace-nowrap rounded border border-slate-300 px-3 py-2 hover:bg-slate-50"
            >
              {t('Wyloguj')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
