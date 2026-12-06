import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsObject, IsOptional, Max, Min, ValidateNested } from 'class-validator';
import type { SensitivityLevel, TravelMode } from './quiet';

export class PointDto {
  @IsNumber() @Min(-90) @Max(90)
  lat: number;

  @IsNumber() @Min(-180) @Max(180)
  lng: number;
}

/** POST /routes/walk: { "from": { "lat": 51.11, "lng": 17.03 }, "to": { "lat": 51.10, "lng": 17.07 } } */
export class WalkRouteDto {
  // @IsObject() jest konieczne: bez niego brakujące pole przechodzi walidację (@ValidateNested pomija undefined),
  // a błąd wychodzi dopiero w serwisie jako 500. @ValidateNested + @Type walidują pola wewnątrz obiektów from / to.
  @IsObject() @ValidateNested() @Type(() => PointDto)
  from: PointDto;

  @IsObject() @ValidateNested() @Type(() => PointDto)
  to: PointDto;
}

/**
 * POST /routes/quiet:
 * { "mode": "bike", "from": {...}, "to": {...}, "sensitivity": "medium", "maxDetour": 0.5 }
 * Pola opcjonalne: sensitivity (domyślnie "medium"), maxDetour (domyślnie 0.5 = +50%; null = bez limitu),
 * mode: "walk" (domyślnie) albo "bike".
 */
export class QuietRouteDto {
  @IsOptional() @IsIn(['walk', 'bike'])
  mode?: TravelMode;

  @IsObject() @ValidateNested() @Type(() => PointDto)
  from: PointDto;

  @IsObject() @ValidateNested() @Type(() => PointDto)
  to: PointDto;

  @IsOptional() @IsIn(['low', 'medium', 'high'])
  sensitivity?: SensitivityLevel;

  // @IsOptional() przepuszcza zarówno brak pola, jak i null — rozróżniamy je dopiero w kontrolerze
  @IsOptional() @IsNumber() @Min(0) @Max(5)
  maxDetour?: number | null;
}
