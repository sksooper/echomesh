import type { SensorStatus } from '../api';
import { t, tk } from '../i18n';

const STATUS_LABEL: Record<SensorStatus, string> = {
  active: tk('aktywny'),
  inactive: tk('nieaktywny'),
  maintenance: tk('serwis'),
};

/** Wszystkie statusy czujnika (np. do listy wyboru w panelu administratora). */
export const SENSOR_STATUSES = Object.keys(STATUS_LABEL) as SensorStatus[];

/** Nazwa statusu czujnika w aktualnym języku. */
export const sensorStatusLabel = (status: SensorStatus) => t(STATUS_LABEL[status]);
