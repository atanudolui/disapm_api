import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { compare, hash } from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { QueryFailedError, Repository } from 'typeorm';
import { User, type ModuleRoles, type UserRole } from './user.entity.js';

const BCRYPT_COST = 12;

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
  ) {}

  async createUser(
    username: string,
    name: string,
    password: string,
    role: UserRole = 'user',
    moduleRoles: ModuleRoles = { chhath_puja: 'user' },
    requesterRole: UserRole = 'admin',
  ) {
    if (role === 'super_admin') {
      await this.assertCanGrantSuperAdmin(requesterRole);
    }
    const normalizedUsername = username.trim().toLowerCase();
    const normalizedName = name.trim();

    if (!normalizedUsername || !normalizedName) {
      throw new BadRequestException('Username and name are required.');
    }

    const existingUsername = await this.users.findOneBy({
      username: normalizedUsername,
    });
    if (existingUsername) {
      throw new ConflictException('This username is already in use.');
    }

    const passwordHash = await this.hashPassword(password);
    let user: {
      id: string;
      username: string;
      name: string;
      role: UserRole;
      moduleRoles: Record<string, 'user' | 'admin'>;
      createdAt: Date;
    };
    try {
      const savedUser = await this.users.save(
        this.users.create({
          id: randomUUID(),
          username: normalizedUsername,
          name: normalizedName,
          passwordHash,
          role,
          moduleRoles: role === 'super_admin' ? {} : validateModuleRoles(moduleRoles),
        }),
      );
      const assignedModuleRoles = role === 'super_admin' ? {} : validateModuleRoles(moduleRoles);
      user = {
        id: savedUser.id,
        username: savedUser.username,
        name: savedUser.name,
        role: savedUser.role,
        moduleRoles: assignedModuleRoles,
        createdAt: savedUser.createdAt,
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflictForUniqueViolation(error);
      }
      throw error;
    }

    return user;
  }

  async login(username: string, password: string) {
    const normalizedUsername = username.trim().toLowerCase();
    const user = await this.users.findOneBy({ username: normalizedUsername });

    if (
      !user ||
      Buffer.byteLength(password, 'utf8') > 72 ||
      !(await compare(password, user.passwordHash))
    ) {
      throw new UnauthorizedException('Invalid username or password.');
    }

    return {
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        moduleRoles: user.role === 'super_admin' ? {} : user.moduleRoles ?? {},
      },
      accessToken: await this.signToken(user.id, user.username),
    };
  }

  async getProfile(userId: string) {
    const user = await this.users.findOne({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        moduleRoles: true,
        createdAt: true,
      },
    });
    if (!user) {
      throw new UnauthorizedException('User no longer exists.');
    }
    return {
      ...user,
      moduleRoles: user.role === 'super_admin' ? {} : user.moduleRoles ?? {},
    };
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ) {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) {
      throw new UnauthorizedException('User no longer exists.');
    }

    if (!(await compare(currentPassword, user.passwordHash))) {
      throw new UnauthorizedException('Current password is incorrect.');
    }

    if (currentPassword === newPassword) {
      throw new BadRequestException(
        'New password must be different from the current password.',
      );
    }

    user.passwordHash = await this.hashPassword(newPassword);
    await this.users.save(user);
    return { success: true };
  }

  async listUsers() {
    const users = await this.users.find({
      select: {
        id: true,
        username: true,
        name: true,
        role: true,
        moduleRoles: true,
        createdAt: true,
        updatedAt: true,
      },
      order: { createdAt: 'DESC' },
    });
    return users.map((user) => ({
      ...user,
      moduleRoles: user.role === 'super_admin' ? {} : user.moduleRoles ?? {},
    }));
  }

  async updateUser(
    id: string,
    username: string | undefined,
    name: string | undefined,
    password: string | undefined,
    role: UserRole | undefined,
    moduleRoles: ModuleRoles | undefined,
    requesterRole: UserRole = 'admin',
  ) {
    if (role === 'super_admin') {
      await this.assertCanGrantSuperAdmin(requesterRole);
    }
    if (
      username === undefined &&
      name === undefined &&
      password === undefined &&
      role === undefined && moduleRoles === undefined
    ) {
      throw new BadRequestException(
        'Provide a username, name, password, or role to update.',
      );
    }

    const user = await this.users.findOneBy({ id });
    if (!user) {
      throw new NotFoundException('User not found.');
    }

    if (username !== undefined) {
      const normalizedUsername = username.trim().toLowerCase();
      if (!normalizedUsername) {
        throw new BadRequestException('Username is required.');
      }
      user.username = normalizedUsername;
    }

    if (name !== undefined) {
      const normalizedName = name.trim();
      if (!normalizedName) {
        throw new BadRequestException('Name is required.');
      }
      user.name = normalizedName;
    }

    if (password !== undefined) {
      user.passwordHash = await this.hashPassword(password);
    }

    if (role !== undefined) {
      user.role = role;
    }
    if (moduleRoles !== undefined) {
      user.moduleRoles = validateModuleRoles(moduleRoles);
    }
    if (user.role === 'super_admin') user.moduleRoles = {};
    try {
      const savedUser = await this.users.save(user);
      return {
        id: savedUser.id,
        username: savedUser.username,
        name: savedUser.name,
        role: savedUser.role,
        moduleRoles: savedUser.role === 'super_admin' ? {} : savedUser.moduleRoles ?? {},
        createdAt: savedUser.createdAt,
        updatedAt: savedUser.updatedAt,
      };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflictForUniqueViolation(error);
      }
      throw error;
    }
  }

  async deleteUser(id: string, requesterId: string) {
    if (id === requesterId) {
      throw new ForbiddenException('You cannot delete your own account.');
    }

    const result = await this.users.delete({ id });
    if (!result.affected) {
      throw new NotFoundException('User not found.');
    }
    return { success: true };
  }

  private async hashPassword(password: string) {
    if (Buffer.byteLength(password, 'utf8') > 72) {
      throw new BadRequestException('Password exceeds the supported length.');
    }
    return hash(password, BCRYPT_COST);
  }

  private async assertCanGrantSuperAdmin(requesterRole: UserRole) {
    if (requesterRole === 'super_admin') return;
    const existingSuperAdmins = await this.users.countBy({ role: 'super_admin' });
    if (requesterRole !== 'admin' || existingSuperAdmins > 0) {
      throw new ForbiddenException('Only a super admin can grant super admin access.');
    }
  }

  private signToken(userId: string, username: string) {
    return this.jwt.signAsync({ sub: userId, username });
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError &&
    (error.driverError as { code?: string }).code === '23505'
  );
}

function validateModuleRoles(value: Record<string, 'user' | 'admin'>) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestException('Module roles must be an object.');
  }
  for (const [module, moduleRole] of Object.entries(value)) {
    if (!/^[a-z][a-z0-9_]{1,63}$/.test(module) || !['user', 'admin'].includes(moduleRole)) {
      throw new BadRequestException('Each module needs a valid identifier and user or admin role.');
    }
  }
  return value;
}

function conflictForUniqueViolation(error: unknown): ConflictException {
  const constraint =
    error instanceof QueryFailedError
      ? (error.driverError as { constraint?: string }).constraint
      : undefined;
  return constraint === 'UQ_users_username'
    ? new ConflictException('This username is already in use.')
    : new ConflictException('An account with this username already exists.');
}
