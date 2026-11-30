import { IsIn } from 'class-validator';

export class SetRoleDto {
  @IsIn(['resident', 'analyst', 'admin'])
  role: 'resident' | 'analyst' | 'admin';
}
