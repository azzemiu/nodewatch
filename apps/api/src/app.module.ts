import { type DynamicModule, Module } from '@nestjs/common';
import { BackgroundModule } from './common/background/background.module.js';
import type { AppConfig } from './config/app-config.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AssetsModule } from './modules/assets/assets.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.register(config),
        BackgroundModule,
        DatabaseModule,
        AuthModule,
        WorkspacesModule,
        AssetsModule,
        HealthModule,
      ],
    };
  }
}
