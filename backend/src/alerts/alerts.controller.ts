import { Controller, Get, Query } from '@nestjs/common';
import { Lang } from '../i18n/i18n';
import { ReqLang } from '../i18n/lang.decorator';
import { ListAlertsQuery } from './alerts.dto';
import { AlertsService } from './alerts.service';

@Controller('alerts')
export class AlertsController {
  constructor(private alerts: AlertsService) {}

  // GET /alerts?hours=24&minDb=75&sensorId=2&limit=50 — opisy alertów w języku z nagłówka Accept-Language
  @Get()
  list(@Query() query: ListAlertsQuery, @ReqLang() lang: Lang) {
    return this.alerts.findAll(query, lang);
  }
}
