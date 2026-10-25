import { Body, Controller, Headers, HttpCode, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ChatConfirmDto, ChatMessageDto } from './dto/chat.dto';
import { ChatService } from './chat.service';

@ApiTags('chat')
@Controller('chat')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post('message')
  @HttpCode(200)
  message(@Body() dto: ChatMessageDto, @Headers('origin') origin: string | undefined) {
    return this.chat.handleMessage(dto, origin);
  }

  @Post('confirm')
  @HttpCode(200)
  confirm(@Body() dto: ChatConfirmDto, @Headers('origin') origin: string | undefined) {
    return this.chat.confirm(dto, origin);
  }
}
