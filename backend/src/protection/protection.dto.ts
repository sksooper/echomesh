import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsString, MaxLength, Min } from 'class-validator';

/** POST /protection/feedback — ocena planu ochrony (👍 / 👎) przez autora zgłoszenia. */
export class PlanFeedbackDto {
  @IsInt() @Min(1)
  reportId: number;

  @IsBoolean()
  helpful: boolean;

  /** Wpisy bazy wiedzy, z których złożono plan (ranking nagradza / karze właśnie je). */
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(64, { each: true })
  entryIds: string[];
}
