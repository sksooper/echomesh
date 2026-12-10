import { BadRequestException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { User } from '../users/user.types';
import { UsersService } from '../users/users.service';
import { ChangePasswordDto, LoginDto, RegisterDto } from './auth.dto';
import { JWT_EXPIRES_IN_SECONDS, JWT_SECRET } from './config';
import { signToken } from './jwt';
import { LoginThrottle } from './login-throttle';
import { hashPassword, verifyPassword } from './password';

export interface AuthResult {
  token: string;
  user: User;
}

@Injectable()
export class AuthService {
  // 10 błędnych logowań na e-mail w 15 minut -> blokada (ochrona przed zgadywaniem haseł)
  private throttle = new LoginThrottle();

  constructor(private users: UsersService) {}

  /** Rejestracja zawsze tworzy konto mieszkańca — role wyższe nadaje administrator. */
  async register(dto: RegisterDto): Promise<AuthResult> {
    const passwordHash = await hashPassword(dto.password);
    const user = await this.users.create({ name: dto.name, email: dto.email, passwordHash, role: 'resident' });
    return this.issue(user);
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const wait = this.throttle.retryAfterSeconds(dto.email);
    if (wait > 0) {
      throw new HttpException(`Too many failed login attempts, try again in ${wait} s`, HttpStatus.TOO_MANY_REQUESTS);
    }

    const row = await this.users.findByEmail(dto.email);
    const ok = row ? await verifyPassword(dto.password, row.passwordHash) : false;
    // Jeden komunikat dla "brak konta" i "złe hasło" — nie zdradzamy, które e-maile są zarejestrowane
    if (!row || !ok) {
      this.throttle.recordFailure(dto.email);
      throw new UnauthorizedException('Invalid email or password');
    }
    this.throttle.reset(dto.email);

    const { passwordHash, ...user } = row; // odcinamy skrót hasła — nigdy nie wychodzi poza backend
    return this.issue(user);
  }

  /**
   * Zmiana własnego hasła. Wymaga obecnego hasła (ktoś mógł zostawić otwartą sesję na cudzym komputerze).
   * Po zmianie wszystkie wcześniejsze tokeny są nieważne; zwracamy nowy, żeby ta sesja trwała dalej.
   */
  async changePassword(userId: number, dto: ChangePasswordDto): Promise<AuthResult> {
    const key = `password:${userId}`; // ten sam limit prób co przy logowaniu, osobny licznik
    const wait = this.throttle.retryAfterSeconds(key);
    if (wait > 0) {
      throw new HttpException(`Too many failed attempts, try again in ${wait} s`, HttpStatus.TOO_MANY_REQUESTS);
    }

    const row = await this.users.findWithHashById(userId);
    if (!row) throw new UnauthorizedException('User no longer exists');
    // 400, a nie 401: frontend po 401 wylogowuje, a tu sesja jest ważna — tylko obecne hasło się nie zgadza
    if (!(await verifyPassword(dto.currentPassword, row.passwordHash))) {
      this.throttle.recordFailure(key);
      throw new BadRequestException('Current password is incorrect');
    }
    this.throttle.reset(key);
    if (dto.newPassword === dto.currentPassword) throw new BadRequestException('New password must differ from the current one');

    const changedAt = new Date();
    await this.users.setPassword(userId, await hashPassword(dto.newPassword), changedAt);
    const { passwordHash, ...user } = row;
    // iat w tokenie ma dokładność do sekundy: nowy token wystawiamy "od następnej pełnej sekundy",
    // żeby na pewno był nowszy od zmiany hasła, a wszystkie wcześniejsze — starsze
    return this.issue(user, Math.ceil(changedAt.getTime() / 1000) * 1000);
  }

  private issue(user: User, nowMs = Date.now()): AuthResult {
    return { token: signToken(user.id, JWT_SECRET, JWT_EXPIRES_IN_SECONDS, nowMs), user };
  }
}
