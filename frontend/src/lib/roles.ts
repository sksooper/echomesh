import type { Role } from '../api';
import { t, tk } from '../i18n';

const ROLE_LABEL: Record<Role, string> = {
  resident: tk('Mieszkaniec'),
  analyst: tk('Analityk'),
  admin: tk('Administrator'),
};

/** Nazwa roli w aktualnym języku. */
export const roleLabel = (role: Role) => t(ROLE_LABEL[role]);
