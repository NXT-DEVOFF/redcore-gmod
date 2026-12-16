import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { CommonModule } from './common/common.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { PermissionsGuard } from './common/guards/permissions.guard';
import { env } from './config/env';
import { PrismaModule } from './prisma/prisma.module';
import { AgentModule } from './agent/agent.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { AnticheatModule } from './anticheat/anticheat.module';
import { AutomationsModule } from './automations/automations.module';
import { BackupsModule } from './backups/backups.module';
import { BillingModule } from './billing/billing.module';
import { DiscordModule } from './discord/discord.module';
import { LogsModule } from './logs/logs.module';
import { SanctionsModule } from './sanctions/sanctions.module';
import { ApiKeysModule } from './api-keys/api-keys.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { HealthModule } from './health/health.module';
import { MaintenanceModule } from './maintenance/maintenance.module';
import { NotificationsModule } from './notifications/notifications.module';
import { OperationsModule } from './operations/operations.module';
import { PlayersModule } from './players/players.module';
import { PortalModule } from './portal/portal.module';
import { AppealsModule } from './appeals/appeals.module';
import { RewardsModule } from './rewards/rewards.module';
import { ReportsModule } from './reports/reports.module';
import { ThemesModule } from './themes/themes.module';
import { WidgetsModule } from './widgets/widgets.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { HandoverModule } from './handover/handover.module';
import { PollsModule } from './polls/polls.module';
import { EventsModule } from './events/events.module';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { RecruitmentModule } from './recruitment/recruitment.module';
import { PlanningModule } from './planning/planning.module';
import { GoalsModule } from './goals/goals.module';
import { SteamAccountsModule } from './steam-accounts/steam-accounts.module';
import { PlayerAuthModule } from './player-auth/player-auth.module';
import { PterodactylModule } from './pterodactyl/pterodactyl.module';
import { PatchNotesModule } from './patch-notes/patch-notes.module';
import { RealtimeModule } from './realtime/realtime.module';
import { RolesModule } from './roles/roles.module';
import { ServersModule } from './servers/servers.module';
import { SettingsModule } from './settings/settings.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 300,
      },
    ]),
    JwtModule.register({
      global: true,
      secret: env.jwtSecret,
      signOptions: { issuer: 'redcore' },
    }),
    PrismaModule,
    CommonModule,
    RealtimeModule,
    NotificationsModule,
    AuditModule,
    AuthModule,
    UsersModule,
    RolesModule,
    ServersModule,
    PterodactylModule,
    PatchNotesModule,
    OperationsModule,
    PlayersModule,
    PortalModule,
    AppealsModule,
    RewardsModule,
    ReportsModule,
    ThemesModule,
    WidgetsModule,
    MarketplaceModule,
    HandoverModule,
    PollsModule,
    EventsModule,
    KnowledgeModule,
    RecruitmentModule,
    PlanningModule,
    GoalsModule,
    SteamAccountsModule,
    PlayerAuthModule,
    AgentModule,
    AnalyticsModule,
    AutomationsModule,
    BackupsModule,
    BillingModule,
    DiscordModule,
    AnticheatModule,
    SanctionsModule,
    LogsModule,
    DashboardModule,
    ApiKeysModule,
    SettingsModule,
    HealthModule,
    MaintenanceModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
