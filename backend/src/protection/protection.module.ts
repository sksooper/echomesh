import { Module } from '@nestjs/common';
import { LlmService } from '../chatbot/llm.service';
import { ProtectionController } from './protection.controller';
import { ProtectionService } from './protection.service';

@Module({
  controllers: [ProtectionController],
  // LlmService jest bezstanowy poza pamięcią podręczną, więc własna instancja tutaj niczego nie psuje
  providers: [ProtectionService, LlmService],
  exports: [ProtectionService],
})
export class ProtectionModule {}
