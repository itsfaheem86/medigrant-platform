import { Body, Controller, Get, Header, Param, Post, Query, Req, Res, StreamableFile } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { PATIENT_COOKIE, PatientsService } from '../patients/patients.service';
import { BookingsService } from './bookings.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { isValidTimeZone } from '../slots/slot-math';
import { buildReceiptPdf } from './receipt-pdf';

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

  // The receipt for a guest booking. The token comes from the booking response, so it is never shared by id alone.
  @Get(':id/receipt')
  receipt(@Param('id') id: string, @Query('token') token: string) {
    return this.bookings.receipt(id, token);
  }

  // The same receipt as a PDF download, so the chat widget can offer it without sending the patient to another site.
  // The token check is the same as the JSON receipt route above.
  @Get(':id/receipt.pdf')
  @Header('Content-Type', 'application/pdf')
  @Header('Cache-Control', 'no-store')
  async receiptPdf(
    @Param('id') id: string,
    @Query('token') token: string,
    @Query('tz') tz: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const receipt = await this.bookings.receipt(id, token);
    // tz is the patient's browser timezone. An unknown value is ignored.
    const bytes = await buildReceiptPdf(receipt, tz && isValidTimeZone(tz) ? tz : undefined);
    res.setHeader('Content-Disposition', `attachment; filename="${receipt.receiptNumber}.pdf"`);
    return new StreamableFile(Buffer.from(bytes));
  }

  // A signed-in patient's booking is saved to their account. A guest booking has no patient.
  @Post()
  async create(@Body() dto: CreateBookingDto, @Req() req: Request) {
    const patientId = await this.patients.patientIdFromToken((req.cookies as Record<string, string> | undefined)?.[PATIENT_COOKIE]);
    return this.bookings.createBooking(dto, 'manual', patientId);
  }
}
