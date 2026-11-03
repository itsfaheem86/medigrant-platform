import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PATIENT_COOKIE, PatientsService } from '../patients/patients.service';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';

@ApiTags('patient')
@Controller('patient/bookings')
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly patients: PatientsService,
  ) {}

  @Get(':id/confirmation')
  confirmation(@Param('id') id: string) {
    return this.bookings.confirmation(id);
  }

  // The call for a guest's online visit, from the join link in the booking email.
  @Get(':id/video/session')
  guestVideo(@Param('id') id: string, @Query('token') token: string) {
    return this.bookings.guestVideoSession(id, token);
  }

  // The receipt for a guest booking. The token comes from the booking response, so it is never shared by id alone.
  @Get(':id/receipt')
  receipt(@Param('id') id: string, @Query('token') token: string) {
    return this.bookings.receipt(id, token);
  }

  // A fresh payment token for a card booking still waiting to be paid. The token comes from the booking response.
  @Get(':id/payment-token')
  paymentToken(@Param('id') id: string, @Query('token') token: string) {
    return this.bookings.guestPaymentToken(id, token);
  }

  // A signed-in patient's booking is saved to their account. A guest booking has no patient.
  @Post()
  async create(@Body() dto: CreateBookingDto, @Req() req: Request) {
    const patientId = await this.patients.patientIdFromToken((req.cookies as Record<string, string> | undefined)?.[PATIENT_COOKIE]);
    return this.bookings.createBooking(dto, 'manual', patientId);
  }
}
