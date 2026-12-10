import type { Role } from './user.types';

// Konta demonstracyjne (tylko gdy SEED_DEMO_USERS=true) — po jednym na każdą rolę.
// Hasła są jawne (repozytorium jest publiczne), więc na serwerze trzeba je zmienić albo konta usunąć:
// npm run users -- password <email> / npm run users -- delete-demo (scripts/users.ts).
export const DEMO_USERS: { name: string; email: string; password: string; role: Role }[] = [
  { name: 'Mieszkaniec Demo', email: 'mieszkaniec@echomesh.test', password: 'Mieszkaniec123!', role: 'resident' },
  { name: 'Analityk Demo', email: 'analityk@echomesh.test', password: 'Analityk123!', role: 'analyst' },
  { name: 'Administrator Demo', email: 'admin@echomesh.test', password: 'Admin123!', role: 'admin' },
];
