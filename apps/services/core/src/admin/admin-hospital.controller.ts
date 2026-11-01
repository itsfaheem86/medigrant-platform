import { Body, Controller, Delete, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../tenant/tenant';
import { LogoConfirmDto, LogoPresignDto, UpdateHospitalDto } from './dto/hospital.dto';
import { HospitalService } from './hospital.service';

// The hospital's profile. Only the hospital admin can read it here or change it.
@ApiTags('admin')
@Controller('admin/hospital')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminHospitalController {
  constructor(private readonly hospital: HospitalService) {}

  @Get()
  @Roles('hospital_admin')
  get(@CurrentUser() user: AuthUser) {
    return this.hospital.get(user);
  }

  @Patch()
  @Roles('hospital_admin')
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateHospitalDto) {
    return this.hospital.update(user, dto);
  }

  @Post('logo/presign')
  @Roles('hospital_admin')
  presignLogo(@CurrentUser() user: AuthUser, @Body() dto: LogoPresignDto) {
    return this.hospital.presignLogo(user, dto.contentType);
  }

  @Post('logo/confirm')
  @Roles('hospital_admin')
  confirmLogo(@CurrentUser() user: AuthUser, @Body() dto: LogoConfirmDto) {
    return this.hospital.confirmLogo(user, dto.key);
  }

  @Delete('logo')
  @Roles('hospital_admin')
  removeLogo(@CurrentUser() user: AuthUser) {
    return this.hospital.removeLogo(user);
  }
}
