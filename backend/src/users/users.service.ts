import { ConflictException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { hashPassword } from '../auth/password';
import { DbService } from '../db/db.service';
import { DEMO_USERS } from './demo-users';
import { Role, User, UserWithHash } from './user.types';

const PUBLIC_COLUMNS = `id, name, email, role, created_at AS "createdAt"`;

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly log = new Logger(UsersService.name);

  constructor(private db: DbService) {}

  // Hook cyklu życia NestJS: wykonuje się raz, po zainicjowaniu modułu
  async onModuleInit() {
    // baza sprzed v2: kolumna na datę zmiany hasła (świeża baza ma ją już z init.sql)
    await this.db.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ');
    if (process.env.SEED_DEMO_USERS !== 'true') return;
    for (const demo of DEMO_USERS) {
      if (await this.findByEmail(demo.email)) continue; // nie nadpisujemy istniejących kont
      await this.create({
        name: demo.name,
        email: demo.email,
        passwordHash: await hashPassword(demo.password),
        role: demo.role,
      });
      this.log.log(`Utworzono konto demonstracyjne: ${demo.email} (${demo.role})`);
    }
  }

  async findById(id: number): Promise<User | null> {
    const rows = await this.db.query<User>(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
    return rows[0] ?? null;
  }

  findAll(): Promise<User[]> {
    return this.db.query<User>(`SELECT ${PUBLIC_COLUMNS} FROM users ORDER BY id`);
  }

  /** Zmiana roli użytkownika; null, gdy użytkownik nie istnieje. */
  async setRole(id: number, role: Role): Promise<User | null> {
    const rows = await this.db.query<User>(`UPDATE users SET role = $2 WHERE id = $1 RETURNING ${PUBLIC_COLUMNS}`, [id, role]);
    return rows[0] ?? null;
  }

  /**
   * Dane potrzebne strażnikowi uwierzytelniania: użytkownik i (w ms od 1970) moment ostatniej zmiany hasła —
   * token wystawiony wcześniej jest już nieważny (np. ktoś znał stare hasło i był zalogowany).
   */
  async findForAuth(id: number): Promise<{ user: User; passwordChangedAt: number | null } | null> {
    const rows = await this.db.query<User & { changedAt: number | null }>(
      `SELECT ${PUBLIC_COLUMNS}, (extract(epoch FROM password_changed_at) * 1000)::float8 AS "changedAt" FROM users WHERE id = $1`,
      [id],
    );
    if (!rows[0]) return null;
    const { changedAt, ...user } = rows[0];
    return { user, passwordChangedAt: changedAt };
  }

  async findWithHashById(id: number): Promise<UserWithHash | null> {
    const rows = await this.db.query<UserWithHash>(
      `SELECT ${PUBLIC_COLUMNS}, password_hash AS "passwordHash" FROM users WHERE id = $1`,
      [id],
    );
    return rows[0] ?? null;
  }

  /** Nowe hasło (już jako skrót) i moment zmiany — od niego starsze tokeny są odrzucane. */
  async setPassword(id: number, passwordHash: string, changedAt: Date): Promise<void> {
    await this.db.query('UPDATE users SET password_hash = $2, password_changed_at = $3 WHERE id = $1', [id, passwordHash, changedAt]);
  }

  async findByEmail(email: string): Promise<UserWithHash | null> {
    const rows = await this.db.query<UserWithHash>(
      `SELECT ${PUBLIC_COLUMNS}, password_hash AS "passwordHash" FROM users WHERE email = $1`,
      [email],
    );
    return rows[0] ?? null;
  }

  async create(input: { name: string; email: string; passwordHash: string; role?: Role }): Promise<User> {
    try {
      const [row] = await this.db.query<User>(
        `INSERT INTO users (name, email, password_hash, role)
         VALUES ($1, $2, $3, $4)
         RETURNING ${PUBLIC_COLUMNS}`,
        [input.name, input.email, input.passwordHash, input.role ?? 'resident'],
      );
      return row;
    } catch (e) {
      // 23505 = unique_violation w PostgreSQL (kolumna email ma ograniczenie UNIQUE)
      if ((e as { code?: string }).code === '23505') throw new ConflictException('Email already registered');
      throw e;
    }
  }
}
