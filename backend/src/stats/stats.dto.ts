import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Parametry zapytań statystycznych: zakres czasu (1 h … 7 dni) i opcjonalnie jeden czujnik. */
export class StatsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(168)
  hours?: number = 24;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  sensorId?: number;
}
