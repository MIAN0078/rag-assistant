import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { AuditService } from './audit.service';
import { AuthDto } from './auth.dto';
import { DB } from './database';

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private db: Pool,
    private jwt: JwtService,
    private audit: AuditService,
  ) {}

  async signup(dto: AuthDto, ip?: string) {
    const email = dto.email.toLowerCase();
    const hash = await bcrypt.hash(dto.password, 10);
    try {
      const { rows } = await this.db.query(
        'INSERT INTO users (email, password_hash, name) VALUES ($1, $2, $3) RETURNING id, email, name',
        [email, hash, dto.name || null],
      );
      await this.audit.record(rows[0].id, 'auth.signup', 'user', rows[0].id, ip);
      return this.session(rows[0]);
    } catch (e: any) {
      if (e.code === '23505') throw new ConflictException('Email already registered');
      throw e;
    }
  }

  async login(dto: AuthDto, ip?: string) {
    const email = dto.email.toLowerCase();
    const { rows } = await this.db.query(
      'SELECT id, email, name, password_hash FROM users WHERE email = $1',
      [email],
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(dto.password, user.password_hash))) {
      await this.audit.record(user?.id ?? null, 'auth.login_failed', 'user', undefined, ip, { email });
      throw new UnauthorizedException('Invalid email or password');
    }
    await this.audit.record(user.id, 'auth.login', 'user', user.id, ip);
    return this.session(user);
  }

  private session(u: { id: string; email: string; name: string | null }) {
    return {
      access_token: this.jwt.sign({ sub: u.id, email: u.email }),
      user: { id: u.id, email: u.email, name: u.name },
    };
  }
}