import {
  Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, Res, UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AskDto, CreateConversationDto } from './chat.dto';
import { ChatService } from './chat.service';
import { JwtGuard } from './jwt.guard';

@Controller('conversations')
@UseGuards(JwtGuard)
export class ChatController {
  constructor(private chat: ChatService) {}

  @Get()
  list(@Req() req: any) {
    return this.chat.listConversations(req.user.id);
  }

  @Post()
  create(@Req() req: any, @Body() dto: CreateConversationDto) {
    return this.chat.createConversation(req.user.id, dto.title);
  }

  @Get(':id/messages')
  messages(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.chat.messages(req.user.id, id);
  }

  @Post(':id/messages')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  ask(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AskDto,
    @Res() res: Response,
  ) {
    return this.chat.ask(req.user.id, id, dto, res, (req as Request).ip);
  }
}