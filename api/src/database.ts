import { Global, Module } from '@nestjs/common';
import { Pool } from 'pg';

export const DB = 'DB';

@Global()
@Module({
  providers: [
    {
      provide: DB,
      useFactory: () => new Pool({ connectionString: process.env.DATABASE_URL, max: 10 }),
    },
  ],
  exports: [DB],
})
export class DatabaseModule {}