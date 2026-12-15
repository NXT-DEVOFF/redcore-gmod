-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `username` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `displayName` VARCHAR(191) NOT NULL,
    `avatarUrl` VARCHAR(191) NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
    `mustChangePassword` BOOLEAN NOT NULL DEFAULT false,
    `totpSecret` TEXT NULL,
    `totpEnabled` BOOLEAN NOT NULL DEFAULT false,
    `totpRecoveryHashes` JSON NULL,
    `roleId` VARCHAR(191) NOT NULL,
    `lastLoginAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    UNIQUE INDEX `User_username_key`(`username`),
    INDEX `User_roleId_idx`(`roleId`),
    INDEX `User_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Role` (
    `id` VARCHAR(191) NOT NULL,
    `key` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `priority` INTEGER NOT NULL DEFAULT 0,
    `isSystem` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Role_key_key`(`key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RolePermission` (
    `id` VARCHAR(191) NOT NULL,
    `roleId` VARCHAR(191) NOT NULL,
    `permission` VARCHAR(64) NOT NULL,

    INDEX `RolePermission_permission_idx`(`permission`),
    UNIQUE INDEX `RolePermission_roleId_permission_key`(`roleId`, `permission`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Session` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `tokenHash` VARCHAR(64) NOT NULL,
    `ip` VARCHAR(64) NULL,
    `userAgent` VARCHAR(512) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastUsedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,

    INDEX `Session_userId_idx`(`userId`),
    INDEX `Session_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ApiKey` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `prefix` VARCHAR(24) NOT NULL,
    `hash` VARCHAR(191) NOT NULL,
    `permissions` JSON NOT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `lastUsedAt` DATETIME(3) NULL,
    `expiresAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `ApiKey_prefix_key`(`prefix`),
    INDEX `ApiKey_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` VARCHAR(191) NOT NULL,
    `actorId` VARCHAR(191) NULL,
    `actorLabel` VARCHAR(190) NOT NULL,
    `action` VARCHAR(96) NOT NULL,
    `targetType` VARCHAR(64) NULL,
    `targetId` VARCHAR(64) NULL,
    `metadata` JSON NULL,
    `ip` VARCHAR(64) NULL,
    `userAgent` VARCHAR(512) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_createdAt_idx`(`createdAt`),
    INDEX `AuditLog_actorId_idx`(`actorId`),
    INDEX `AuditLog_action_idx`(`action`),
    INDEX `AuditLog_targetType_targetId_idx`(`targetType`, `targetId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `level` ENUM('INFO', 'SUCCESS', 'WARNING', 'CRITICAL') NOT NULL DEFAULT 'INFO',
    `title` VARCHAR(190) NOT NULL,
    `body` TEXT NOT NULL,
    `link` VARCHAR(512) NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Notification_userId_readAt_idx`(`userId`, `readAt`),
    INDEX `Notification_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `GameServer` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `slug` VARCHAR(64) NOT NULL,
    `description` TEXT NULL,
    `environment` ENUM('DEV', 'TEST', 'STAGING', 'PRODUCTION') NOT NULL DEFAULT 'PRODUCTION',
    `status` ENUM('UNKNOWN', 'ONLINE', 'OFFLINE', 'STARTING', 'STOPPING', 'MAINTENANCE') NOT NULL DEFAULT 'UNKNOWN',
    `ip` VARCHAR(120) NULL,
    `port` INTEGER NULL,
    `region` VARCHAR(64) NULL,
    `maxPlayers` INTEGER NOT NULL DEFAULT 32,
    `mapName` VARCHAR(120) NULL,
    `gamemode` VARCHAR(120) NULL,
    `maintenance` BOOLEAN NOT NULL DEFAULT false,
    `maintenanceNote` TEXT NULL,
    `agentTokenHash` VARCHAR(191) NULL,
    `agentTokenPrefix` VARCHAR(24) NULL,
    `agentTokenCreatedAt` DATETIME(3) NULL,
    `agentLastSeenAt` DATETIME(3) NULL,
    `agentVersion` VARCHAR(32) NULL,
    `lastOnlineAt` DATETIME(3) NULL,
    `pterodactylServerId` VARCHAR(32) NULL,
    `pterodactylIdentifier` VARCHAR(64) NULL,
    `pterodactylNode` VARCHAR(120) NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `GameServer_slug_key`(`slug`),
    INDEX `GameServer_status_idx`(`status`),
    INDEX `GameServer_environment_idx`(`environment`),
    INDEX `GameServer_agentLastSeenAt_idx`(`agentLastSeenAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ServerMetric` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `cpuPercent` DOUBLE NULL,
    `ramMb` INTEGER NULL,
    `diskMb` INTEGER NULL,
    `netInKb` DOUBLE NULL,
    `netOutKb` DOUBLE NULL,
    `players` INTEGER NOT NULL DEFAULT 0,
    `maxPlayers` INTEGER NOT NULL DEFAULT 0,
    `fps` DOUBLE NULL,
    `tickrate` DOUBLE NULL,
    `uptimeSec` INTEGER NULL,
    `luaErrors` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ServerMetric_serverId_createdAt_idx`(`serverId`, `createdAt`),
    INDEX `ServerMetric_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ConsoleLog` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `stream` ENUM('SERVER', 'AGENT', 'SYSTEM', 'COMMAND', 'ERROR') NOT NULL DEFAULT 'SERVER',
    `line` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ConsoleLog_serverId_createdAt_idx`(`serverId`, `createdAt`),
    INDEX `ConsoleLog_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ServerEvent` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `type` ENUM('ONLINE', 'OFFLINE', 'CRASH', 'AGENT_ERROR', 'LUA_ERROR', 'MAINTENANCE', 'CONFIG', 'DEPLOYMENT') NOT NULL,
    `severity` ENUM('INFO', 'WARNING', 'CRITICAL') NOT NULL DEFAULT 'INFO',
    `message` TEXT NOT NULL,
    `metadata` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ServerEvent_serverId_createdAt_idx`(`serverId`, `createdAt`),
    INDEX `ServerEvent_severity_createdAt_idx`(`severity`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ServerAddon` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(190) NOT NULL,
    `version` VARCHAR(64) NULL,
    `workshopId` VARCHAR(64) NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `detectedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ServerAddon_serverId_idx`(`serverId`),
    UNIQUE INDEX `ServerAddon_serverId_name_key`(`serverId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AgentCommand` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `type` ENUM('CONSOLE', 'LUA', 'KICK', 'MESSAGE', 'ANNOUNCE', 'TELEPORT', 'SLAY', 'FREEZE', 'UNFREEZE', 'SET_JOB', 'SYNC_SANCTIONS') NOT NULL,
    `payload` JSON NOT NULL,
    `status` ENUM('PENDING', 'DELIVERED', 'DONE', 'FAILED', 'EXPIRED') NOT NULL DEFAULT 'PENDING',
    `output` TEXT NULL,
    `error` TEXT NULL,
    `requestedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `deliveredAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,

    INDEX `AgentCommand_serverId_status_createdAt_idx`(`serverId`, `status`, `createdAt`),
    INDEX `AgentCommand_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Player` (
    `id` VARCHAR(191) NOT NULL,
    `steamId` VARCHAR(20) NOT NULL,
    `steamId32` VARCHAR(16) NULL,
    `name` VARCHAR(120) NOT NULL,
    `avatarUrl` VARCHAR(512) NULL,
    `firstSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `totalPlaytimeSec` INTEGER NOT NULL DEFAULT 0,
    `lastServerId` VARCHAR(32) NULL,
    `riskScore` INTEGER NOT NULL DEFAULT 0,
    `notes` TEXT NULL,
    `tags` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Player_steamId_key`(`steamId`),
    UNIQUE INDEX `Player_steamId32_key`(`steamId32`),
    INDEX `Player_lastSeenAt_idx`(`lastSeenAt`),
    INDEX `Player_name_idx`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PlayerIdentity` (
    `id` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `firstSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PlayerIdentity_name_idx`(`name`),
    UNIQUE INDEX `PlayerIdentity_playerId_name_key`(`playerId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PlayerSession` (
    `id` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NOT NULL,
    `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `endedAt` DATETIME(3) NULL,
    `durationSec` INTEGER NULL,
    `ip` VARCHAR(64) NULL,

    INDEX `PlayerSession_playerId_startedAt_idx`(`playerId`, `startedAt`),
    INDEX `PlayerSession_serverId_endedAt_idx`(`serverId`, `endedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PlayerJobStat` (
    `id` VARCHAR(191) NOT NULL,
    `playerId` VARCHAR(191) NOT NULL,
    `job` VARCHAR(120) NOT NULL,
    `seconds` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `PlayerJobStat_playerId_job_key`(`playerId`, `job`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Sanction` (
    `id` VARCHAR(191) NOT NULL,
    `type` ENUM('BAN', 'TEMPBAN', 'MUTE', 'GAG', 'JAIL', 'WARN', 'KICK', 'BLACKLIST') NOT NULL,
    `scope` ENUM('SERVER', 'NETWORK') NOT NULL DEFAULT 'NETWORK',
    `steamId` VARCHAR(20) NOT NULL,
    `playerId` VARCHAR(32) NULL,
    `serverId` VARCHAR(32) NULL,
    `reason` TEXT NOT NULL,
    `evidence` TEXT NULL,
    `ip` VARCHAR(64) NULL,
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `expiresAt` DATETIME(3) NULL,
    `revokedAt` DATETIME(3) NULL,
    `revokedByLabel` VARCHAR(190) NULL,
    `revokedReason` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Sanction_steamId_createdAt_idx`(`steamId`, `createdAt`),
    INDEX `Sanction_expiresAt_idx`(`expiresAt`),
    INDEX `Sanction_type_idx`(`type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Ticket` (
    `id` VARCHAR(191) NOT NULL,
    `number` INTEGER NOT NULL AUTO_INCREMENT,
    `subject` VARCHAR(190) NOT NULL,
    `category` VARCHAR(64) NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `priority` ENUM('LOW', 'NORMAL', 'HIGH', 'URGENT') NOT NULL DEFAULT 'NORMAL',
    `playerId` VARCHAR(32) NULL,
    `serverId` VARCHAR(32) NULL,
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `assignedToId` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `closedAt` DATETIME(3) NULL,

    UNIQUE INDEX `Ticket_number_key`(`number`),
    INDEX `Ticket_status_priority_idx`(`status`, `priority`),
    INDEX `Ticket_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `TicketMessage` (
    `id` VARCHAR(191) NOT NULL,
    `ticketId` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(32) NULL,
    `authorLabel` VARCHAR(190) NOT NULL,
    `body` TEXT NOT NULL,
    `internal` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `TicketMessage_ticketId_createdAt_idx`(`ticketId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `InvestigationCase` (
    `id` VARCHAR(191) NOT NULL,
    `reference` VARCHAR(32) NOT NULL,
    `title` VARCHAR(190) NOT NULL,
    `summary` TEXT NOT NULL,
    `status` ENUM('OPEN', 'IN_PROGRESS', 'WAITING', 'RESOLVED', 'ARCHIVED') NOT NULL DEFAULT 'OPEN',
    `priority` ENUM('LOW', 'NORMAL', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'NORMAL',
    `createdById` VARCHAR(32) NULL,
    `assignedToId` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `closedAt` DATETIME(3) NULL,

    UNIQUE INDEX `InvestigationCase_reference_key`(`reference`),
    INDEX `InvestigationCase_status_priority_idx`(`status`, `priority`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CaseEntry` (
    `id` VARCHAR(191) NOT NULL,
    `caseId` VARCHAR(191) NOT NULL,
    `kind` ENUM('NOTE', 'LOG', 'EVIDENCE', 'COMMENT', 'STATUS_CHANGE', 'ACCESS') NOT NULL DEFAULT 'NOTE',
    `authorId` VARCHAR(32) NULL,
    `body` TEXT NOT NULL,
    `url` VARCHAR(1024) NULL,
    `internal` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `CaseEntry_caseId_createdAt_idx`(`caseId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `DarkrpJob` (
    `id` VARCHAR(191) NOT NULL,
    `key` VARCHAR(64) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` TEXT NULL,
    `category` VARCHAR(64) NULL,
    `salary` INTEGER NOT NULL DEFAULT 0,
    `maxPlayers` INTEGER NOT NULL DEFAULT 0,
    `model` VARCHAR(190) NULL,
    `color` VARCHAR(32) NULL,
    `weapons` JSON NULL,
    `commands` JSON NULL,
    `payload` JSON NULL,
    `status` ENUM('DRAFT', 'PENDING_REVIEW', 'LIVE', 'ARCHIVED') NOT NULL DEFAULT 'DRAFT',
    `version` INTEGER NOT NULL DEFAULT 1,
    `serverId` VARCHAR(32) NULL,
    `createdById` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `DarkrpJob_key_key`(`key`),
    INDEX `DarkrpJob_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Deployment` (
    `id` VARCHAR(191) NOT NULL,
    `serverId` VARCHAR(191) NULL,
    `environment` ENUM('DEV', 'TEST', 'STAGING', 'PRODUCTION') NOT NULL,
    `version` VARCHAR(64) NOT NULL,
    `status` ENUM('PENDING', 'VALIDATED', 'APPROVED', 'DEPLOYING', 'SUCCEEDED', 'FAILED', 'ROLLED_BACK', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `notes` TEXT NULL,
    `artifactRef` VARCHAR(512) NULL,
    `createdById` VARCHAR(32) NULL,
    `approvedById` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `error` TEXT NULL,

    INDEX `Deployment_environment_status_idx`(`environment`, `status`),
    INDEX `Deployment_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Automation` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(190) NOT NULL,
    `description` TEXT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT false,
    `trigger` JSON NOT NULL,
    `conditions` JSON NULL,
    `actions` JSON NOT NULL,
    `lastRunAt` DATETIME(3) NULL,
    `createdById` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Automation_enabled_idx`(`enabled`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Backup` (
    `id` VARCHAR(191) NOT NULL,
    `label` VARCHAR(190) NOT NULL,
    `scope` ENUM('DATABASE', 'CONFIG', 'ADDONS', 'FILES', 'FULL') NOT NULL,
    `status` ENUM('RUNNING', 'SUCCEEDED', 'FAILED', 'VERIFIED', 'DELETED') NOT NULL DEFAULT 'RUNNING',
    `sizeMb` DOUBLE NULL,
    `location` VARCHAR(512) NULL,
    `checksum` VARCHAR(128) NULL,
    `encrypted` BOOLEAN NOT NULL DEFAULT true,
    `createdById` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,
    `error` TEXT NULL,

    INDEX `Backup_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `PterodactylIntegration` (
    `id` VARCHAR(191) NOT NULL,
    `baseUrl` VARCHAR(512) NOT NULL,
    `encryptedApplicationKey` TEXT NOT NULL,
    `encryptedClientKey` TEXT NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `updatedById` VARCHAR(32) NULL,
    `updatedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ModuleState` (
    `id` VARCHAR(191) NOT NULL,
    `moduleKey` VARCHAR(64) NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `statusOverride` VARCHAR(32) NULL,
    `settings` JSON NULL,
    `updatedById` VARCHAR(32) NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ModuleState_moduleKey_key`(`moduleKey`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RolePermission` ADD CONSTRAINT `RolePermission_roleId_fkey` FOREIGN KEY (`roleId`) REFERENCES `Role`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ApiKey` ADD CONSTRAINT `ApiKey_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `GameServer` ADD CONSTRAINT `GameServer_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServerMetric` ADD CONSTRAINT `ServerMetric_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ConsoleLog` ADD CONSTRAINT `ConsoleLog_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServerEvent` ADD CONSTRAINT `ServerEvent_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ServerAddon` ADD CONSTRAINT `ServerAddon_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AgentCommand` ADD CONSTRAINT `AgentCommand_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AgentCommand` ADD CONSTRAINT `AgentCommand_requestedById_fkey` FOREIGN KEY (`requestedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlayerIdentity` ADD CONSTRAINT `PlayerIdentity_playerId_fkey` FOREIGN KEY (`playerId`) REFERENCES `Player`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlayerSession` ADD CONSTRAINT `PlayerSession_playerId_fkey` FOREIGN KEY (`playerId`) REFERENCES `Player`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlayerSession` ADD CONSTRAINT `PlayerSession_serverId_fkey` FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `PlayerJobStat` ADD CONSTRAINT `PlayerJobStat_playerId_fkey` FOREIGN KEY (`playerId`) REFERENCES `Player`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `TicketMessage` ADD CONSTRAINT `TicketMessage_ticketId_fkey` FOREIGN KEY (`ticketId`) REFERENCES `Ticket`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CaseEntry` ADD CONSTRAINT `CaseEntry_caseId_fkey` FOREIGN KEY (`caseId`) REFERENCES `InvestigationCase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
