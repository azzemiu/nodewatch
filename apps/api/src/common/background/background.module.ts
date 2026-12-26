import { Global, Module } from '@nestjs/common';
import { BackgroundTasksService } from './background-tasks.service.js';

@Global()
@Module({ providers: [BackgroundTasksService], exports: [BackgroundTasksService] })
export class BackgroundModule {}
