import { Controller, Get, Param } from '@nestjs/common';
import { TransitService } from './transit.service';

@Controller('transit')
export class TransitController {
  constructor(private transit: TransitService) {}

  // Przystanki komunikacji miejskiej (z importu GTFS)
  @Get('stops')
  stops() {
    return this.transit.stops();
  }

  // Najbliższe odjazdy z przystanku i hałas przy nim
  @Get('stops/:id/departures')
  departures(@Param('id') id: string) {
    return this.transit.departures(id);
  }

  // Odcinki tras z liczbą przejazdów w każdej godzinie (warstwa "Hałas komunikacji")
  @Get('segments')
  segments() {
    return this.transit.segments();
  }
}
