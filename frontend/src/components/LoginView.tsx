import { FormEvent, useState } from 'react';
import { ApiError } from '../api';
import { useAuth } from '../auth';
import { t, tk, useI18n } from '../i18n';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeToggle from './ThemeToggle';

type Mode = 'login' | 'register';

// Konta demonstracyjne (tworzone przy SEED_DEMO_USERS=true) — pokazane jako tekst do przepisania
const DEMO_ACCOUNTS = [
  { role: tk('Mieszkaniec'), email: 'mieszkaniec@echomesh.test', password: 'Mieszkaniec123!' },
  { role: tk('Analityk'), email: 'analityk@echomesh.test', password: 'Analityk123!' },
  { role: tk('Administrator'), email: 'admin@echomesh.test', password: 'Admin123!' },
];

/** Komunikat dla użytkownika wybrany po kodzie odpowiedzi — bez technicznych szczegółów. */
function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return t('Nieprawidłowy e-mail lub hasło.');
    if (error.status === 429) return t('Zbyt wiele nieudanych prób logowania. Spróbuj ponownie za kilka minut.');
    if (error.status === 409) return t('Konto z tym adresem e-mail już istnieje.');
    if (error.status === 400) return t('Sprawdź dane: poprawny e-mail i hasło (min. 8 znaków).');
  }
  return t('Nie udało się połączyć z serwerem. Spróbuj ponownie.');
}

export default function LoginView() {
  const { login, register } = useAuth();
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  // trzymamy błąd, a nie gotowy tekst — po zmianie języka komunikat przetłumaczy się sam
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); // bez tego przeglądarka przeładowałaby stronę
    setBusy(true);
    setError(null);
    try {
      if (mode === 'login') await login(email, password);
      else await register(name, email, password);
      // po sukcesie AuthProvider ustawia użytkownika, a App pokazuje dashboard
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  const tab = (value: Mode, label: string) => (
    <button
      type="button"
      onClick={() => {
        setMode(value);
        setError(null);
      }}
      className={`flex-1 whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${
        mode === value ? 'border-slate-900 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-700'
      }`}
    >
      {label}
    </button>
  );

  const input = 'w-full rounded border border-slate-300 px-3 py-2 text-sm';

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="absolute right-4 top-4 flex items-center gap-2">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>
      <div className="w-full max-w-sm rounded-lg bg-white p-6 shadow">
        <h1 className="mb-1 whitespace-nowrap text-2xl font-semibold">EchoMesh</h1>
        <p className="mb-4 text-sm text-slate-500">{t('Monitoring hałasu miejskiego')}</p>

        <div className="mb-4 flex border-b">
          {tab('login', t('Logowanie'))}
          {tab('register', t('Rejestracja'))}
        </div>

        <form onSubmit={submit} className="space-y-3">
          {mode === 'register' && (
            <label className="block text-sm">
              <span className="mb-1 block text-slate-600">{t('Imię i nazwisko')}</span>
              <input className={input} value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">{t('E-mail')}</span>
            <input
              className={input}
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">{t('Hasło')}</span>
            <input
              className={input}
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={mode === 'register' ? 8 : undefined}
            />
          </label>

          {error !== null && <p className="text-sm text-red-600">{describeError(error)}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full whitespace-nowrap rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
          >
            {busy ? t('Chwileczkę…') : mode === 'login' ? t('Zaloguj się') : t('Utwórz konto')}
          </button>
        </form>

        {mode === 'login' && (
          <div className="mt-5 space-y-1 border-t pt-4 text-xs text-slate-500">
            <div className="font-medium text-slate-600">{t('Konta demonstracyjne')}</div>
            {DEMO_ACCOUNTS.map((a) => (
              <div key={a.email} className="font-mono">
                {t(a.role)}: {a.email} / {a.password}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
