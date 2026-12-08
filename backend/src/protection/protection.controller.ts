import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import { Lang } from '../i18n/i18n';
import { ReqLang } from '../i18n/lang.decorator';
import { User } from '../users/user.types';
import { PlanFeedbackDto } from './protection.dto';
import { ProtectionService } from './protection.service';

@Controller('protection')
export class ProtectionController {
  constructor(private protection: ProtectionService) {}

  // Ocena planu: tylko autor zgłoszenia (cudze zgłoszenie -> 404)
  @Post('feedback')
  feedback(@CurrentUser() user: User, @Body() dto: PlanFeedbackDto) {
    return this.protection.feedback(user.id, dto.reportId, dto.helpful, dto.entryIds);
  }

  // Baza wiedzy z ocenami — dla analityka i administratora
  @Roles('analyst')
  @Get('kb')
  list(@ReqLang() lang: Lang) {
    return this.protection.list(lang);
  }
}
