import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from '../src/common/guards/permissions.guard';

describe('PermissionsGuard (Dynamic RBAC)', () => {
  it('allows request when user has all required permissions', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['students:read', 'students:write']),
    } as unknown as Reflector;

    const guard = new PermissionsGuard(reflector);
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            userId: 'u1',
            permissions: ['students:read', 'students:write', 'reports:read'],
          },
        }),
      }),
    } as any;

    expect(guard.canActivate(context)).toBe(true);
  });

  it('throws ForbiddenException when a required permission is missing', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['settings:manage']),
    } as unknown as Reflector;

    const guard = new PermissionsGuard(reflector);
    const context = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({
          user: {
            userId: 'u2',
            permissions: ['students:read'],
          },
        }),
      }),
    } as any;

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
