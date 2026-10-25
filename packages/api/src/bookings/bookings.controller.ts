import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@ApiTags('patient')
@Controller('patient/bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get(':id/confirmation')
  confirmation(@Param('id') id: string) {
    return this.bookings.confirmation(id);
  }

  @Post()
  create(@Body() dto: CreateBookingDto) {
    return this.bookings.createBooking(dto);
  }
}
