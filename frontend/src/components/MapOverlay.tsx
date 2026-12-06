import { useState } from 'react';
import { useI18n } from '../i18n';
import { HEAT_STOPS } from '../lib/heatmap';
import Icon from './Icon';
import type { Layers } from './NoiseMap';

type Props = { layers: Layers; onChange: (layers: Layers) => void };

// gradient legendy budujemy z tej samej skali kolorów, której używa mapa termiczna
const MIN_DB = HEAT_STOPS[0].db;
const MAX_DB = HEAT_STOPS[HEAT_STOPS.length - 1].db;
const GRADIENT = `linear-gradient(to right, ${HEAT_STOPS.map(
  (s) => `rgb(${s.rgb.join(',')}) ${((s.db - MIN_DB) / (MAX_DB - MIN_DB)) * 100}%`,
).join(', ')})`;

export default function MapOverlay({ layers, onChange }: Props) {
  const { t } = useI18n();
  // telefon: warstwy i legenda są schowane pod przyciskiem, żeby nie zasłaniały małej mapy (od sm: zawsze widoczne)
  const [open, setOpen] = useState(false);
  const visible = open ? 'block' : 'hidden sm:block';
  const toggles: { key: keyof Layers; label: string }[] = [
    { key: 'sensors', label: t('Czujniki') },
    { key: 'heat', label: t('Mapa termiczna') },
    { key: 'events', label: t('Wydarzenia') },
    { key: 'reports', label: t('Zgłoszenia') },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="absolute right-3 top-3 z-10 flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-white/95 px-3 py-2 text-sm font-medium shadow sm:hidden"
      >
        <Icon name={open ? 'close' : 'layers'} size={16} />
        {t('Warstwy')}
      </button>

      <div className={`absolute right-3 top-14 z-10 space-y-1 rounded-lg bg-white/95 p-3 text-sm shadow sm:top-3 ${visible}`}>
        {toggles.map((t) => (
          <label key={t.key} className="flex cursor-pointer items-center gap-2 whitespace-nowrap">
            <input
              type="checkbox"
              checked={layers[t.key]}
              onChange={(e) => onChange({ ...layers, [t.key]: e.target.checked })}
            />
            {t.label}
          </label>
        ))}
      </div>

      <div className={`absolute bottom-6 left-3 z-10 w-56 rounded-lg bg-white/95 p-3 text-xs text-slate-600 shadow ${visible}`}>
        <div className="mb-1 whitespace-nowrap font-medium text-slate-800">{t('Poziom hałasu')}</div>
        <div className="h-2.5 rounded" style={{ background: GRADIENT }} />
        <div className="mt-1 flex justify-between whitespace-nowrap">
          {HEAT_STOPS.map((s) => (
            <span key={s.db}>{s.db === MAX_DB ? `${s.db}+` : s.db}</span>
          ))}
          <span>dB</span>
        </div>
        <div className="mt-2 flex items-center gap-2 whitespace-nowrap">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
          {t('brak świeżych danych')}
        </div>
        <div className="mt-1 flex items-center gap-2 whitespace-nowrap">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-violet-600 bg-violet-100" />
          {t('trwające wydarzenie')}
        </div>
        <div className="mt-1 flex items-center gap-2 whitespace-nowrap">
          <span className="h-2.5 w-2.5 rounded-full border-2 border-dashed border-slate-500" />
          {t('zaplanowane wydarzenie')}
        </div>
        <div className="mt-1 flex items-center gap-2 whitespace-nowrap">
          <span className="h-2.5 w-2.5 rounded-sm border-2 border-white bg-pink-600 ring-1 ring-pink-600" />
          {t('zgłoszenie mieszkańca')}
        </div>
      </div>
    </>
  );
}
