import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

interface AuthenticatedRequest extends Request {
  user: {
    role: 'user' | 'admin' | 'super_admin';
    moduleRoles?: Record<string, 'user' | 'admin'>;
  };
}

@Injectable()
export class ChhathPujaAccessGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (
      request.user.role === 'super_admin' ||
      request.user.moduleRoles?.chhath_puja
    ) {
      return true;
    }
    throw new ForbiddenException('Chhath Puja module access is required.');
  }
}
