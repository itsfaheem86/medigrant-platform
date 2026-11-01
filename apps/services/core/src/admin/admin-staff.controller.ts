import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { MINUTE, RateLimit } from '../common/rate-limit';
import { AuthUser } from '../tenant/tenant';
import {
  CreateStaffDto,
  DateOverrideDto,
  SlugCheckDto,
  PhotoConfirmDto,
  PhotoPresignDto,
  SetActiveDto,
  SpecialtiesDto,
  UpdateDoctorDto,
  WorkingHoursDto,
} from './dto/staff.dto';
import { StaffService } from './staff.service';

// Staff, doctors, and their schedules. Doctors may change only their own schedule (checked in the service).
@ApiTags('admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminStaffController {
  constructor(private readonly staff: StaffService) {}

  @Get('staff')
  @Roles('hospital_admin', 'manager')
  list(@CurrentUser() user: AuthUser) {
    return this.staff.list(user);
  }

  @Post('staff')
  @Roles('hospital_admin')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateStaffDto) {
    return this.staff.createStaff(user, dto);
  }

  @Patch('staff/:id/active')
  @Roles('hospital_admin')
  setActive(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SetActiveDto) {
    return this.staff.setActive(user, id, dto.active);
  }

  // Declared before doctors/:id so "slug-available" is not read as a doctor id.
  @Get('doctors/slug-available')
  @Roles('hospital_admin', 'doctor')
  @RateLimit({ scope: 'doctor-slug', max: 60, windowMs: MINUTE })
  slugAvailable(@CurrentUser() user: AuthUser, @Query() query: SlugCheckDto) {
    return this.staff.slugAvailable(user, query.slug, query.doctorId);
  }

  @Get('doctors/:id')
  @Roles('hospital_admin', 'doctor')
  getDoctor(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.staff.getDoctor(user, id);
  }

  @Patch('doctors/:id')
  @Roles('hospital_admin', 'doctor')
  updateDoctor(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateDoctorDto) {
    return this.staff.updateDoctor(user, id, dto);
  }

  @Put('doctors/:id/working-hours')
  @Roles('hospital_admin', 'doctor')
  setWorkingHours(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: WorkingHoursDto) {
    return this.staff.setWorkingHours(user, id, dto);
  }

  @Put('doctors/:id/specialties')
  @Roles('hospital_admin', 'doctor')
  setSpecialties(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: SpecialtiesDto) {
    return this.staff.setSpecialties(user, id, dto);
  }

  @Post('doctors/:id/date-overrides')
  @Roles('hospital_admin', 'doctor')
  addOverride(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: DateOverrideDto) {
    return this.staff.addDateOverride(user, id, dto);
  }

  @Post('doctors/:id/photo/presign')
  @Roles('hospital_admin', 'doctor')
  presignPhoto(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PhotoPresignDto) {
    return this.staff.presignPhoto(user, id, dto.contentType);
  }

  @Post('doctors/:id/photo/confirm')
  @Roles('hospital_admin', 'doctor')
  confirmPhoto(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: PhotoConfirmDto) {
    return this.staff.confirmPhoto(user, id, dto.key);
  }

  @Delete('doctors/:id/photo')
  @Roles('hospital_admin', 'doctor')
  removePhoto(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.staff.removePhoto(user, id);
  }

  @Delete('date-overrides/:id')
  @Roles('hospital_admin', 'doctor')
  deleteOverride(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.staff.deleteDateOverride(user, id);
  }
}
