import {
  Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req,
  UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { DocumentsService } from './documents.service';
import { JwtGuard } from './jwt.guard';
import { MAX_BYTES, UploadedFileLike } from './upload-validation';

@Controller('documents')
@UseGuards(JwtGuard)
export class DocumentsController {
  constructor(private docs: DocumentsService) {}

  @Get()
  list(@Req() req: any) {
    return this.docs.list(req.user.id);
  }

  @Post()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  upload(@Req() req: any, @UploadedFile() file: UploadedFileLike) {
    return this.docs.create(req.user.id, file, (req as Request).ip);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    await this.docs.remove(req.user.id, id, (req as Request).ip);
  }
}