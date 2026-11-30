import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Patch } from '@nestjs/common';
import { CurrentUser, Roles } from '../auth/decorators';
import { SetRoleDto } from './users.dto';
import { User } from './user.types';
import { UsersService } from './users.service';

// Zarządzanie użytkownikami i rolami: tylko administrator
@Roles('admin')
@Controller('users')
export class UsersController {
  constructor(private users: UsersService) {}

  @Get()
  list() {
    return this.users.findAll();
  }

  @Patch(':id/role')
  async setRole(@CurrentUser() me: User, @Param('id', ParseIntPipe) id: number, @Body() dto: SetRoleDto) {
    // Administrator nie może zmienić własnej roli — dzięki temu w systemie zawsze zostaje przynajmniej jeden administrator
    if (me.id === id) throw new BadRequestException('You cannot change your own role');
    const user = await this.users.setRole(id, dto.role);
    if (!user) throw new NotFoundException(`User ${id} not found`);
    return user;
  }
}
