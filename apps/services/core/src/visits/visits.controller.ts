import { Body, Controller, Delete, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsIn, IsString, Length } from 'class-validator';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AuthUser } from '../tenant/tenant';
import { VisitsService } from './visits.service';

class NoteDto {
  @IsString()
  @Length(0, 5000)
  text!: string;
}

class AttachmentPresignDto {
  @IsIn(['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
  contentType!: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp';
}

class AttachmentConfirmDto {
  @IsString()
  @Length(10, 300)
  key!: string;

  @IsString()
  @Length(1, 255)
  filename!: string;
}

// The visit screens for staff and doctors: the call, the note, and its attachments.
@ApiTags('admin')
@Controller('admin/bookings/:id')
@UseGuards(JwtAuthGuard, RolesGuard)
export class VisitsController {
  constructor(private readonly visits: VisitsService) {}

  @Post('video/session')
  @Roles('doctor')
  session(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.visits.doctorSession(user, id);
  }

  @Get('note')
  @Roles('hospital_admin', 'manager', 'doctor', 'front_desk')
  note(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.visits.getNote(user, id);
  }

  @Put('note')
  @Roles('doctor')
  saveNote(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: NoteDto) {
    return this.visits.saveNote(user, id, dto.text);
  }

  @Post('note/attachments/presign')
  @Roles('doctor')
  presign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AttachmentPresignDto) {
    return this.visits.presignAttachment(user, id, dto.contentType);
  }

  @Post('note/attachments/confirm')
  @Roles('doctor')
  confirm(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: AttachmentConfirmDto) {
    return this.visits.confirmAttachment(user, id, dto.key, dto.filename);
  }

  @Delete('note/attachments/:attachmentId')
  @Roles('doctor')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string, @Param('attachmentId') attachmentId: string) {
    return this.visits.removeAttachment(user, id, attachmentId);
  }
}
