import { FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { tk, useI18n } from '../i18n';

const MIN_LENGTH = 8;

/** Ocena siły hasła 0–4 (długość, małe i wielkie litery, cyfry, znaki specjalne) — tylko podpowiedź dla użytkownika. */
export function passwordScore(password: string): number {
  if (password.length < MIN_LENGTH) return 0;
  let score = 1;
  if (password.length >= 12) score++;
  if (/[a-ząćęłńóśźżа-яіїєґ]/.test(password) && /[A-ZĄĆĘŁŃÓŚŹŻА-ЯІЇЄҐ]/.test(password)) score++;
  if (/\d/.test(password) && /[^\p{L}\d]/u.test(password)) score++;
  return Math.min(score, 4);
}

const STRENGTH = [
  { label: tk('Za krótkie'), bar: 'bg-red-500' },
  { label: tk('Słabe'), bar: 'bg-red-500' },
  { label: tk('Średnie'), bar: 'bg-amber-400' },
  { label: tk('Dobre'), bar: 'bg-green-500' },
  { label: tk('Silne'), bar: 'bg-green-600' },
];

type Props = { onClose: () => void };

/**
 * Okno zmiany hasła: obecne hasło + nowe dwa razy, wskaźnik siły, pokazywanie haseł.
 * Po zmianie serwer unieważnia wszystkie wcześniejsze sesje (także na innych urządzeniach), a ta dostaje nowy token.
 */
export default function ChangePasswordDialog({ onClose }: Props) {
  const { t } = useI18n();
  const { changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const score = passwordScore(next);
  const mismatch = repeat.length > 0 && repeat !== next;
  const sameAsCurrent = next.length > 0 && next === current;
  const canSubmit = current.length > 0 && next.length >= MIN_LENGTH && next === repeat && !sameAsCurrent && !busy;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      setDone(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 400) setError(t('Obecne hasło jest nieprawidłowe.'));
      else if (err instanceof ApiError && err.status === 429) setError(t('Zbyt wiele nieudanych prób. Spróbuj ponownie za kilka minut.'));
      else setError(t('Nie udało się zmienić hasła. Spróbuj ponownie.'));
    } finally {
      setBusy(false);
    }
  };

  const input = 'w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm [@media(max-height:500px)]:py-1.5';
  const type = show ? 'text' : 'password';

  return (
    // tło przewija się, a okno ma m-auto: gdy się mieści — jest na środku, gdy nie (telefon poziomo) — można je przewinąć
    <div
      className={`fixed inset-0 z-[1100] flex overflow-y-auto bg-slate-900/50 p-4 [@media(max-height:500px)]:p-2`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className={`m-auto w-full max-w-sm rounded-lg bg-white p-5 shadow-xl [@media(max-height:500px)]:max-w-xl [@media(max-height:500px)]:p-4`}
      >
        <h2 id="change-password-title" className={`mb-3 text-lg font-semibold [@media(max-height:500px)]:mb-2 [@media(max-height:500px)]:text-base`}>
          {t('Zmień hasło')}
        </h2>

        {done ? (
          <div className="space-y-4 text-sm">
            <p className="text-green-700">{t('Hasło zostało zmienione. Na innych urządzeniach trzeba zalogować się ponownie.')}</p>
            <button type="button" onClick={onClose} className="w-full rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-800">
              {t('Zamknij')}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className={`space-y-3 text-sm [@media(max-height:500px)]:space-y-2`}>
            <label className="block">
              <span className="mb-1 block text-slate-600">{t('Obecne hasło')}</span>
              <input ref={first} className={input} type={type} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
            </label>

            {/* telefon poziomo: nowe hasło i powtórzenie obok siebie, żeby okno było niższe */}
            <div className="space-y-3 [@media(max-height:500px)]:grid [@media(max-height:500px)]:grid-cols-2 [@media(max-height:500px)]:gap-3 [@media(max-height:500px)]:space-y-0">
              <div className="space-y-3 [@media(max-height:500px)]:space-y-2">
                <label className="block">
                  <span className="mb-1 block text-slate-600">{t('Nowe hasło')}</span>
                  <input className={input} type={type} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} required minLength={MIN_LENGTH} maxLength={100} />
                </label>
                {/* wskaźnik siły: 4 odcinki, kolor zależny od oceny */}
                <div aria-live="polite">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((i) => (
                      <span key={i} className={`h-1.5 flex-1 rounded ${next && score >= i ? STRENGTH[score].bar : 'bg-slate-200'}`} />
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {next ? t(STRENGTH[score].label) : t('Co najmniej {n} znaków; najlepiej 12+ z wielkimi literami, cyframi i symbolami.', { n: MIN_LENGTH })}
                  </p>
                </div>
              </div>
              <div className="space-y-3 [@media(max-height:500px)]:space-y-2">
                <label className="block">
                  <span className="mb-1 block text-slate-600">{t('Powtórz nowe hasło')}</span>
                  <input className={input} type={type} autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
                </label>
                {mismatch && <p className="text-xs text-red-600">{t('Hasła się różnią.')}</p>}
                {sameAsCurrent && <p className="text-xs text-red-600">{t('Nowe hasło musi być inne niż obecne.')}</p>}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-slate-600">
              <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
              {t('Pokaż hasła')}
            </label>

            {error && <p className="text-red-600">{error}</p>}

            <div className="flex gap-2 pt-1">
              <button type="button" onClick={onClose} className="flex-1 rounded border border-slate-300 px-4 py-2 hover:bg-slate-50">
                {t('Anuluj')}
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="flex-1 rounded bg-slate-900 px-4 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? t('Chwileczkę…') : t('Zmień hasło')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
