import { BadRequestException, Body, Controller, Get, Headers, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { PATIENT_COOKIE, PatientsService } from '../patients/patients.service';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';

// Letters, digits, dashes and underscores, 16 to 80 long. The browser makes one with crypto.randomUUID().
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{16,80}$/;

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
  // Idempotency-Key is optional. A repeat with the same key returns the booking the first request made.
  async create(@Body() dto: CreateBookingDto, @Req() req: Request, @Headers('idempotency-key') idempotencyKey?: string) {
    if (idempotencyKey !== undefined && !IDEMPOTENCY_KEY.test(idempotencyKey)) {
      throw new BadRequestException('Idempotency-Key must be 16 to 80 letters, digits, dashes or underscores');
    }
    const patientId = await this.patients.patientIdFromToken((req.cookies as Record<string, string> | undefined)?.[PATIENT_COOKIE]);
    return this.bookings.createBooking(dto, 'manual', patientId, idempotencyKey ?? null);
  }
}
