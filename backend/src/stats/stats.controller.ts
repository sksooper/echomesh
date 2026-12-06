import { Controller, Get, Header, Query } from '@nestjs/common';
import { Roles } from '../auth/decorators';
import { Lang, tr } from '../i18n/i18n';
import { ReqLang } from '../i18n/lang.decorator';
import { toCsv } from './csv';
import { StatsQuery } from './stats.dto';
import { StatsService } from './stats.service';

// Analityka i raporty: analityk i administrator (resident dostaje 403)
@Roles('analyst')
@Controller('stats')
export class StatsController {
  constructor(private stats: StatsService) {}

  @Get('kpi')
  kpi(@Query() q: StatsQuery) {
    return this.stats.kpi(q.hours ?? 24);
  }

  @Get('hourly')
  hourly(@Query() q: StatsQuery) {
    return this.stats.hourly(q.hours ?? 24, q.sensorId);
  }

  // Raport CSV (średnie godzinowe per czujnik) do pobrania z pulpitu analityka; nagłówki kolumn w języku klienta
  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="echomesh-raport.csv"')
  async export(@Query() q: StatsQuery, @ReqLang() lang: Lang) {
    const rows = await this.stats.hourly(q.hours ?? 24, q.sensorId);
    return toCsv(
      rows.map((r) => ({ ...r, hour: r.hour.toISOString() })),
      [
        { key: 'hour', header: tr(lang, 'Godzina (UTC)') },
        { key: 'sensorName', header: tr(lang, 'Czujnik') },
        { key: 'avgDb', header: tr(lang, 'Średni hałas (dB)') },
        { key: 'maxDb', header: tr(lang, 'Maks. hałas (dB)') },
        { key: 'count', header: tr(lang, 'Liczba pomiarów') },
      ],
    );
  }
}
