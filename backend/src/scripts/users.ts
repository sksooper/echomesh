/*
 * Zarządzanie kontami z poziomu serwera (tylko dla kogoś, kto ma dostęp do serwera przez SSH):
 *   docker compose exec backend npm run users -- list
 *   docker compose exec backend npm run users -- create-admin <email> "<Imię Nazwisko>"
 *   docker compose exec backend npm run users -- promote <email>          # istniejące konto -> administrator
 *   docker compose exec backend npm run users -- password <email>         # nowe hasło (np. dla kont demo)
 *   docker compose exec backend npm run users -- delete-demo              # usuwa konta *@echomesh.test
 * (na serwerze: docker compose -f docker-compose.prod.yml exec backend npm run users -- …)
 * Hasło wpisuje się ukryte (bez echa na ekranie), więc nie trafia do historii poleceń ani do logów.
 * Dzięki temu nie ma na stronie żadnej "furtki" do tworzenia administratora.
 */
import { Pool } from 'pg';
import { hashPassword } from '../auth/password';
import { DEMO_USERS } from '../users/demo-users';
import { passwordProblem, TEST_EMAIL_DOMAIN } from './users-rules';

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const q = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await pool.query(sql, params)).rows as T[];

// Bez terminala (np. hasło przekazane potokiem) czytamy kolejne linie ze stdin — wszystkie naraz, potem po jednej
let pipedLines: Promise<string[]> | null = null;
function nextPipedLine(): Promise<string> {
  pipedLines ??= new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk: string) => (data += chunk));
    process.stdin.on('end', () => resolve(data.split(/\r?\n/)));
  });
  return pipedLines.then((lines) => lines.shift() ?? '');
}

/** Pyta o hasło bez wyświetlania wpisywanych znaków (w terminalu). */
async function askHidden(question: string): Promise<string> {
  const stdin = process.stdin;
  process.stdout.write(question);
  if (!stdin.isTTY) {
    const line = await nextPipedLine();
    process.stdout.write('\n');
    return line;
  }
  return new Promise((resolve) => {
    let value = '';
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') process.exit(130); // Ctrl+C
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1); // Backspace
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

/** Nowe hasło wpisane dwa razy i sprawdzone tymi samymi zasadami co w aplikacji. */
async function askNewPassword(email: string): Promise<string> {
  const password = await askHidden('Nowe hasło: ');
  const problem = passwordProblem(password, email);
  if (problem) throw new Error(problem);
  if ((await askHidden('Powtórz hasło: ')) !== password) throw new Error('Hasła się różnią.');
  return password;
}

async function findUser(email: string) {
  const [user] = await q<{ id: number; role: string; name: string }>('SELECT id, role, name FROM users WHERE email = $1', [email]);
  return user ?? null;
}

const commands: Record<string, (args: string[]) => Promise<void>> = {
  async list() {
    const rows = await q<{ id: number; email: string; name: string; role: string }>('SELECT id, email, name, role FROM users ORDER BY role, email');
    for (const r of rows) console.log(`${String(r.id).padStart(4)}  ${r.role.padEnd(8)}  ${r.email}  (${r.name})`);
  },

  async 'create-admin'([email, name]) {
    if (!email || !name) throw new Error('Użycie: npm run users -- create-admin <email> "<Imię Nazwisko>"');
    email = email.trim().toLowerCase();
    if (email.endsWith(TEST_EMAIL_DOMAIN)) throw new Error(`Adres ${TEST_EMAIL_DOMAIN} jest zarezerwowany dla kont demo i testów.`);
    if (await findUser(email)) throw new Error('Takie konto już istnieje — użyj "promote" albo "password".');
    const hash = await hashPassword(await askNewPassword(email));
    await q("INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'admin')", [name.trim(), email, hash]);
    console.log(`Utworzono administratora ${email}.`);
  },

  async promote([email]) {
    const user = email ? await findUser(email.trim().toLowerCase()) : null;
    if (!user) throw new Error('Nie ma takiego konta. Użycie: npm run users -- promote <email>');
    await q("UPDATE users SET role = 'admin' WHERE id = $1", [user.id]);
    console.log(`${email}: rola ${user.role} -> admin.`);
  },

  async password([email]) {
    email = (email ?? '').trim().toLowerCase();
    const user = email ? await findUser(email) : null;
    if (!user) throw new Error('Nie ma takiego konta. Użycie: npm run users -- password <email>');
    const hash = await hashPassword(await askNewPassword(email));
    // password_changed_at: wszystkie dotychczasowe sesje tego konta wygasają
    await q('UPDATE users SET password_hash = $2, password_changed_at = now() WHERE id = $1', [user.id, hash]);
    console.log(`Zmieniono hasło: ${email} (stare sesje wylogowane).`);
  },

  async 'delete-demo'() {
    // nie zostawiamy systemu bez administratora
    const [{ admins }] = await q<{ admins: number }>(
      "SELECT count(*)::int AS admins FROM users WHERE role = 'admin' AND email NOT LIKE '%' || $1",
      [TEST_EMAIL_DOMAIN],
    );
    if (admins === 0) {
      throw new Error('Najpierw utwórz własnego administratora (create-admin), inaczej nikt nie zarządzałby systemem.');
    }
    const deleted = await q<{ email: string }>("DELETE FROM users WHERE email LIKE '%' || $1 RETURNING email", [TEST_EMAIL_DOMAIN]);
    console.log(`Usunięto kont: ${deleted.length} (${deleted.map((d) => d.email).join(', ') || '—'}).`);
    console.log('Zgłoszenia tych kont usunięto razem z nimi. Ustaw SEED_DEMO_USERS=false, żeby nie wróciły po restarcie.');
    if (process.env.SEED_DEMO_USERS === 'true') {
      console.log(`Uwaga: SEED_DEMO_USERS=true — konta ${DEMO_USERS.map((d) => d.email).join(', ')} wrócą po restarcie backendu.`);
    }
  },
};

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const run = command ? commands[command] : undefined;
  if (!run) {
    console.log('Polecenia: list | create-admin <email> "<Imię Nazwisko>" | promote <email> | password <email> | delete-demo');
    process.exitCode = command ? 1 : 0;
    return;
  }
  await run(args);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
