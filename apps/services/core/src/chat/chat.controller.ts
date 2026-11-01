import { Body, Controller, Headers, HttpCode, HttpException, Logger, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { ChatConfirmDto, ChatMessageDto } from './dto/chat.dto';
import { ChatService } from './chat.service';

@ApiTags('chat')
@Controller('chat')
export class ChatController {
  private readonly logger = new Logger('Chat');

  constructor(private readonly chat: ChatService) {}

  // The chat reply, sent as server-sent events: { type: 'delta', text } while the model writes, then
  // { type: 'done', reply, proposal }, or { type: 'error', message }.
  @Post('message/stream')
  @HttpCode(200)
  async messageStream(
    @Body() dto: ChatMessageDto,
    @Headers('origin') origin: string | undefined,
    @Res() res: Response,
  ): Promise<void> {
    // Refused requests (wrong origin, unknown or Free-plan key) get a normal HTTP error, before the stream opens.
    await this.chat.resolveScope(dto.hospitalKey, origin);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const send = (event: Record<string, unknown>) => res.write(`data: ${JSON.stringify(event)}\n\n`);
    try {
      const result = await this.chat.handleMessage(dto, origin, (text) => send({ type: 'delta', text }));
      send({ type: 'done', ...result });
    } catch (err) {
      if (!(err instanceof HttpException)) this.logger.error('Chat message failed', err instanceof Error ? err.stack : String(err));
      send({
        type: 'error',
        message: err instanceof HttpException ? err.message : 'Something went wrong. Please try again.',
      });
    } finally {
      res.end();
    }
  }

  @Post('confirm')
  @HttpCode(200)
  confirm(@Body() dto: ChatConfirmDto, @Headers('origin') origin: string | undefined) {
    return this.chat.confirm(dto, origin);
  }
}
