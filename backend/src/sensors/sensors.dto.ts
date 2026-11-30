import { IsIn } from 'class-validator';

/** PATCH /sensors/:id/status — active (przyjmuje pomiary), inactive (wyłączony), maintenance (serwis). */
export class SetSensorStatusDto {
  @IsIn(['active', 'inactive', 'maintenance'])
  status: 'active' | 'inactive' | 'maintenance';
}
