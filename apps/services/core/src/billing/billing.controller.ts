import { Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../tenant/tenant';
import { BillingService } from './billing.service';

@ApiTags('billing')
@Controller('admin/billing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('hospital_admin')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  current(@CurrentUser() user: AuthUser) {
    return this.billing.currentPlan(user);
  }

  @Post('checkout')
  @HttpCode(200)
  checkout(@CurrentUser() user: AuthUser) {
    return this.billing.startCheckout(user);
  }

  @Get('payments')
  payments(@CurrentUser() user: AuthUser) {
    return this.billing.listPayments(user);
  }

  @Get('payments/:id/receipt')
  paymentReceipt(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.billing.paymentReceiptUrl(user, id);
  }

  @Post('cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser) {
    return this.billing.requestCancel(user);
  }

  @Post('payment-method')
  @HttpCode(200)
  paymentMethod(@CurrentUser() user: AuthUser) {
    return this.billing.paymentMethodPortalUrl(user);
  }

  @Post('resume')
  @HttpCode(200)
  resume(@CurrentUser() user: AuthUser) {
    return this.billing.requestResume(user);
  }
}
