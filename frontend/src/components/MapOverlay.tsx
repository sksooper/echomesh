import { useState } from 'react';
import type { TransitFeed } from '../api';
import { useI18n } from '../i18n';
import { HEAT_STOPS } from '../lib/heatmap';
import type { DayType, TransitTime } from '../lib/transit-noise';
import Icon from './Icon';
import type { Layers } from './NoiseMap';

type Props = {
  layers: Layers;
  onChange: (layers: Layers) => void;
  /** Warstwa "Hałas komunikacji": wybrany typ dnia i godzina oraz informacja o rozkładzie. */
  transitTime: TransitTime;
  onTransitTimeChange: (time: TransitTime) => void;
  transitFeed: TransitFeed | null;
  /** Rozkład nie został jeszcze zaimportowany (brak odcinków). */
  transitEmpty: boolean;
};

// gradient legendy budujemy z tej samej skali kolorów, której używa mapa termiczna
const MIN_DB = HEAT_STOPS[0].db;
const MAX_DB = HEAT_STOPS[HEAT_STOPS.length - 1].db;
const GRADIENT = `linear-gradient(to right, ${HEAT_STOPS.map(
  (s) => `rgb(${s.rgb.join(',')}) ${((s.db - MIN_DB) / (MAX_DB - MIN_DB)) * 100}%`,
).join(', ')})`;

export default function MapOverlay({ layers, onChange, transitTime, onTransitTimeChange, transitFeed, transitEmpty }: Props) {
  const { t } = useI18n();
  // Telefon: warstwy i legenda są schowane pod przyciskiem, żeby nie zasłaniały małej mapy. Zawsze widoczne są
  // dopiero na ekranie, który jest i szeroki (≥ 640 px), i wysoki (> 500 px) — telefon obrócony poziomo ma
  // ~667 px szerokości, ale tylko ~375 px wysokości, więc też dostaje przycisk "Warstwy".
  const [open, setOpen] = useState(false);
  const visible = open ? 'block' : 'hidden [@media(min-width:640px)_and_(min-height:501px)]:block';
  const toggles: { key: keyof Layers; label: string }[] = [
    { key: 'sensors', label: t('Czujniki') },
    { key: 'heat', label: t('Mapa termiczna') },
    { key: 'events', label: t('Wydarzenia') },
    { key: 'reports', label: t('Zgłoszenia') },
    { key: 'transit', label: t('Hałas komunikacji') },
    { key: 'stops', label: t('Przystanki') },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="absolute right-3 top-3 z-10 flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-white/95 px-3 py-2 text-sm font-medium shadow [@media(min-width:640px)_and_(min-height:501px)]:hidden"
      >
        <Icon name={open ? 'close' : 'layers'} size={16} />
        {t('Warstwy')}
      </button>

      <div className={`absolute right-3 top-14 z-10 max-h-[calc(100%-4.5rem)] space-y-1 overflow-y-auto rounded-lg bg-white/95 p-3 text-sm shadow [@media(min-width:640px)_and_(min-height:501px)]:top-3 [@media(min-width:640px)_and_(min-height:501px)]:max-h-[calc(100%-1.5rem)] ${visible}`}>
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

        {/* warstwa "Hałas komunikacji": wybór typu dnia i godziny (szacunek z rozkładu jazdy) */}
        {layers.transit && (
          <div className="mt-2 w-48 space-y-1 border-t pt-2 text-xs">
            <select
              value={transitTime.day}
              onChange={(e) => onTransitTimeChange({ ...transitTime, day: Number(e.target.value) as DayType })}
              aria-label={t('Typ dnia')}
              className="w-full rounded border border-slate-300 bg-white px-1 py-0.5"
            >
              <option value={0}>{t('Dzień roboczy')}</option>
              <option value={1}>{t('Sobota')}</option>
              <option value={2}>{t('Niedziela')}</option>
            </select>
            <label className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={23}
                value={transitTime.hour}
                onChange={(e) => onTransitTimeChange({ ...transitTime, hour: Number(e.target.value) })}
                aria-label={t('Godzina')}
                className="min-w-0 flex-1"
              />
              <span className="w-10 text-right tabular-nums">{String(transitTime.hour).padStart(2, '0')}:00</span>
            </label>
            <p className="whitespace-normal text-slate-500">
              {transitEmpty
                ? t('Brak rozkładu jazdy — zaimportuj GTFS (npm run import:gtfs).')
                : transitFeed?.expired
                  ? t('Rozkład z okresu {from} – {to}, liczony jako typowy tydzień.', { from: transitFeed.validFrom ?? '?', to: transitFeed.validTo ?? '?' })
                  : t('Szacunek z rozkładu jazdy: tylko tramwaje i autobusy.')}
            </p>
            {layers.stops && <p className="whitespace-normal text-slate-500">{t('Przystanki widać po przybliżeniu mapy.')}</p>}
          </div>
        )}
        {layers.stops && !layers.transit && (
          <p className="mt-2 w-48 whitespace-normal border-t pt-2 text-xs text-slate-500">{t('Przystanki widać po przybliżeniu mapy.')}</p>
        )}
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
        {layers.transit && (
          <div className="mt-1 flex items-center gap-2 whitespace-nowrap">
            <span className="h-1.5 w-4 rounded-full bg-amber-400" />
            {t('tramwaj (grubsza) / autobus')}
          </div>
        )}
        {layers.stops && (
          <div className="mt-1 flex items-center gap-2 whitespace-nowrap">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-slate-700 bg-white" />
            {t('przystanek')}
          </div>
        )}
      </div>
    </>
  );
}
