import { Injectable, type OnModuleInit, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { Public } from '../../auth/decorators/public.decorator.js';
import { PERMISSION_METADATA } from './require-permission.decorator.js';

type Handler = (...args: unknown[]) => unknown;

function pathsOf(target: object): string[] {
  const path = Reflect.getMetadata(PATH_METADATA, target) as string | string[] | undefined;
  return [path ?? ''].flat();
}

/**
 * Stops the API from starting when an endpoint below a workspace could be reached without a
 * check of the membership: without a permission, with a public one, or with another name of the
 * path parameter, which the guard would not recognize.
 */
@Injectable()
export class WorkspaceRoutesCheck implements OnModuleInit {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  onModuleInit(): void {
    const problems = this.discovery.getControllers().flatMap(({ metatype, instance }) => {
      if (!metatype || !instance) return [];
      const prototype = Object.getPrototypeOf(instance) as Record<string, Handler>;
      return this.scanner.getAllMethodNames(prototype).flatMap((name) => {
        const handler = prototype[name];
        if (!handler || !Reflect.hasMetadata(METHOD_METADATA, handler)) return [];
        const targets = [handler, metatype as Handler];
        const method =
          RequestMethod[Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod];
        const isProtected =
          this.reflector.getAllAndOverride(PERMISSION_METADATA, targets) !== undefined &&
          !this.reflector.getAllAndOverride(Public, targets);
        return pathsOf(metatype)
          .flatMap((base) => pathsOf(handler).map((path) => `/${base}/${path}`))
          .map((path) => path.replace(/\/{2,}/g, '/'))
          .filter((path) => {
            const isNamed = path.split('/').includes(':workspaceId');
            const isWorkspace = isNamed || /\/workspaces\/[:*{]/.test(path);
            return isWorkspace !== isProtected || isWorkspace !== isNamed;
          })
          .map((path) => `${method} ${path}`);
      });
    });
    if (problems.length > 0) {
      throw new Error(
        `Endpoints of a workspace need the parameter :workspaceId and @RequirePermission():\n- ${problems.join('\n- ')}`,
      );
    }
  }
}
