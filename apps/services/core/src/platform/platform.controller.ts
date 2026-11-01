import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { QaDto } from '../admin/dto/qa.dto';
import { CurrentUser } from '../auth/current-user.decorator';
import { AuthUser } from '../tenant/tenant';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PlatformService } from './platform.service';

class UpdateHospitalStatusDto {
  @IsIn(['active', 'suspended'])
  status!: 'active' | 'suspended';
}

@ApiTags('platform')
@Controller('platform')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('owner')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get('hospitals')
  hospitals() {
    return this.platform.hospitals();
  }

  @Patch('hospitals/:id/status')
  setStatus(@Param('id') id: string, @Body() dto: UpdateHospitalStatusDto) {
    return this.platform.setHospitalStatus(id, dto.status);
  }

  @Get('plans')
  plans() {
    return this.platform.plans();
  }

  @Get('revenue')
  revenue() {
    return this.platform.revenue();
  }

  @Get('payments')
  payments() {
    return this.platform.payments();
  }

  @Get('payments/:id/receipt')
  paymentReceipt(@Param('id') id: string) {
    return this.platform.paymentReceiptUrl(id);
  }

  @Get('webhook-events')
  webhookEvents() {
    return this.platform.webhookEventsNeedingAttention();
  }

  @Post('webhook-events/:id/retry')
  @HttpCode(200)
  retryWebhookEvent(@Param('id') id: string) {
    return this.platform.retryWebhookEvent(id);
  }

  @Post('webhook-events/:id/resolve')
  @HttpCode(200)
  resolveWebhookEvent(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.platform.resolveWebhookEvent(id, user.sub);
  }

  @Get('qa')
  qaList() {
    return this.platform.qaList();
  }

  @Post('qa')
  qaCreate(@Body() dto: QaDto) {
    return this.platform.qaCreate(dto);
  }

  @Post('qa/reindex')
  qaReindex() {
    return this.platform.qaReindex();
  }

  @Patch('qa/:id')
  qaUpdate(@Param('id') id: string, @Body() dto: QaDto) {
    return this.platform.qaUpdate(id, dto);
  }

  @Delete('qa/:id')
  @HttpCode(200)
  qaDelete(@Param('id') id: string) {
    return this.platform.qaDelete(id);
  }
}
