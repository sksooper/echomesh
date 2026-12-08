import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { CityEventsModule } from '../city-events/city-events.module';
import { ProtectionModule } from '../protection/protection.module';
import { ChatbotController } from './chatbot.controller';
import { ChatbotService } from './chatbot.service';
import { LlmService } from './llm.service';

@Module({
  // weryfikacja korzysta z harmonogramu wydarzeń, zatwierdzenie zgłoszenia tworzy alert,
  // a odpowiedź na zgłoszenie hałasu zawiera plan ochrony (RAG na bazie wiedzy)
  imports: [CityEventsModule, AlertsModule, ProtectionModule],
  controllers: [ChatbotController],
  providers: [ChatbotService, LlmService],
})
export class ChatbotModule {}
