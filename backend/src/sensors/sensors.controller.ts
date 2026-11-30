import { Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Patch } from '@nestjs/common';
import { Roles } from '../auth/decorators';
import { SetSensorStatusDto } from './sensors.dto';
import { SensorsService } from './sensors.service';

@Controller('sensors')
export class SensorsController {
  constructor(private sensors: SensorsService) {}

  @Get()
  list() {
    return this.sensors.findAll();
  }

  // ParseIntPipe zamienia "3" na liczbę 3 i odrzuca np. "abc" kodem 400
  @Get(':id')
  async one(@Param('id', ParseIntPipe) id: number) {
    const sensor = await this.sensors.findOne(id);
    if (!sensor) throw new NotFoundException(`Sensor ${id} not found`);
    return sensor;
  }

  // Zmiana statusu punktu pomiarowego: tylko administrator
  @Roles('admin')
  @Patch(':id/status')
  async setStatus(@Param('id', ParseIntPipe) id: number, @Body() dto: SetSensorStatusDto) {
    const sensor = await this.sensors.setStatus(id, dto.status);
    if (!sensor) throw new NotFoundException(`Sensor ${id} not found`);
    return sensor;
  }
}
