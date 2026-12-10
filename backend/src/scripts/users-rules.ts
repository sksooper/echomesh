/** Domena kont demonstracyjnych i testowych (testy integracyjne też zakładają konta *@echomesh.test). */
export const TEST_EMAIL_DOMAIN = '@echomesh.test';

/**
 * Zasady hasła dla kont tworzonych z serwera (create-admin / password) — ostrzejsze niż minimum przy rejestracji,
 * bo chodzi m.in. o konto administratora. Zwraca opis problemu albo null.
 */
export function passwordProblem(password: string, email: string): string | null {
  if (password.length < 12) return 'Hasło musi mieć co najmniej 12 znaków.';
  if (password.length > 100) return 'Hasło może mieć najwyżej 100 znaków.';
  if (!/[a-ząćęłńóśźż]/.test(password) || !/[A-ZĄĆĘŁŃÓŚŹŻ]/.test(password) || !/\d/.test(password)) {
    return 'Hasło musi zawierać małą i wielką literę oraz cyfrę.';
  }
  if (password.toLowerCase().includes(email.split('@')[0].toLowerCase())) return 'Hasło nie może zawierać nazwy z adresu e-mail.';
  return null;
}
