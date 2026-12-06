import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { QuietRouteDto, WalkRouteDto } from './routes.dto';
import { DEFAULT_MAX_DETOUR, DEFAULT_SENSITIVITY } from './quiet';
import { RoutesService } from './routes.service';

@Controller('routes')
export class RoutesController {
  constructor(private routes: RoutesService) {}

  // Dostępne dla każdego zalogowanego. POST, bo przekazujemy dwa punkty w ciele żądania; nic nie jest tworzone, więc 200.
  @Post('walk')
  @HttpCode(200)
  walk(@Body() dto: WalkRouteDto) {
    return this.routes.walk(dto.from, dto.to);
  }

  // Cicha trasa + najkrótsza do porównania, pieszo albo rowerem. Brak maxDetour = domyślny limit +50%, null = bez limitu.
  @Post('quiet')
  @HttpCode(200)
  quiet(@Body() dto: QuietRouteDto) {
    const maxDetour = dto.maxDetour === undefined ? DEFAULT_MAX_DETOUR : dto.maxDetour;
    return this.routes.quiet(dto.from, dto.to, dto.sensitivity ?? DEFAULT_SENSITIVITY, maxDetour, dto.mode ?? 'walk');
  }
}
