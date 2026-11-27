import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuditService } from './audit.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { DatabaseModule } from './database';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { LocalStorage, StorageAdapter } from './storage';

@Module({
  imports: [
    DatabaseModule,
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '1d' },
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }]), // global: 60 requests/min
  ],
  controllers: [AuthController, DocumentsController, ChatController],
  providers: [
    AuthService,
    DocumentsService,
    ChatService,
    AuditService,
    { provide: StorageAdapter, useClass: LocalStorage },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}