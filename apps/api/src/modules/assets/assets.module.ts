import { Module } from '@nestjs/common';
import { WorkspacesModule } from '../workspaces/workspaces.module.js';
import { AssetActivityService } from './asset-activity.service.js';
import { AssetDirectoryService } from './asset-directory.service.js';
import { AssetsController } from './assets.controller.js';
import { AssetsService } from './assets.service.js';

@Module({
  imports: [WorkspacesModule],
  controllers: [AssetsController],
  providers: [AssetsService, AssetDirectoryService, AssetActivityService],
})
export class AssetsModule {}
