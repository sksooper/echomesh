import { Logger } from '@nestjs/common';

const DEV_SECRET = 'dev-only-secret-change-me';

/** Tajny klucz do podpisywania tokenów. W produkcji MUSI pochodzić ze zmiennej środowiskowej. */
export const JWT_SECRET = process.env.JWT_SECRET ?? DEV_SECRET;
/** Ważność tokenu w sekundach (domyślnie 8 godzin). */
export const JWT_EXPIRES_IN_SECONDS = Number(process.env.JWT_EXPIRES_IN_SECONDS ?? 28_800);

// W produkcji klucz deweloperski jest niedopuszczalny: kto go zna (a jest w kodzie), mógłby wystawiać własne tokeny
if (JWT_SECRET === DEV_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET musi być ustawiony w środowisku produkcyjnym (NODE_ENV=production)');
}

if (JWT_SECRET === DEV_SECRET) {
  new Logger('Auth').warn('JWT_SECRET nie jest ustawiony — używam klucza deweloperskiego (nie na produkcji!)');
}
