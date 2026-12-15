import { Module } from '@nestjs/common';
import {
  DiscordController,
  DiscordInteractionsController,
  DiscordLinkController,
} from './discord.controller';
import { DiscordApplicationService } from './discord-application.service';
import { DiscordService } from './discord.service';

@Module({
  controllers: [DiscordController, DiscordLinkController, DiscordInteractionsController],
  providers: [DiscordService, DiscordApplicationService],
  exports: [DiscordService, DiscordApplicationService],
})
export class DiscordModule {}
