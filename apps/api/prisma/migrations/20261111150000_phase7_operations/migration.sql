-- Phase 7 : quotas de cles API, acces nominatifs aux dossiers,
-- historique des automatisations et contenu des sauvegardes.

ALTER TABLE `ApiKey`
  ADD COLUMN `environment` VARCHAR(8) NOT NULL DEFAULT 'LIVE',
  ADD COLUMN `quotaPerHour` INTEGER NOT NULL DEFAULT 600,
  ADD COLUMN `requestCount` INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN `windowStartedAt` DATETIME(3) NULL;

ALTER TABLE `AgentCommand`
  MODIFY `type` ENUM('CONSOLE', 'LUA', 'FILES', 'KICK', 'MESSAGE', 'ANNOUNCE', 'TELEPORT', 'SLAY', 'FREEZE', 'UNFREEZE', 'SET_JOB', 'SYNC_SANCTIONS') NOT NULL;

CREATE TABLE `CaseAccess` (
  `id` VARCHAR(191) NOT NULL,
  `caseId` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(32) NOT NULL,
  `level` VARCHAR(8) NOT NULL DEFAULT 'VIEW',
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `CaseAccess_userId_idx`(`userId`),
  UNIQUE INDEX `CaseAccess_caseId_userId_key`(`caseId`, `userId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `CaseAccess`
  ADD CONSTRAINT `CaseAccess_caseId_fkey` FOREIGN KEY (`caseId`) REFERENCES `InvestigationCase`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE `AutomationRun` (
  `id` VARCHAR(191) NOT NULL,
  `automationId` VARCHAR(191) NOT NULL,
  `status` ENUM('SUCCEEDED', 'FAILED', 'SKIPPED') NOT NULL DEFAULT 'SUCCEEDED',
  `triggerLabel` VARCHAR(120) NOT NULL,
  `detail` TEXT NULL,
  `actionsRun` INTEGER NOT NULL DEFAULT 0,
  `startedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `finishedAt` DATETIME(3) NULL,

  INDEX `AutomationRun_automationId_startedAt_idx`(`automationId`, `startedAt`),
  INDEX `AutomationRun_startedAt_idx`(`startedAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `AutomationRun`
  ADD CONSTRAINT `AutomationRun_automationId_fkey` FOREIGN KEY (`automationId`) REFERENCES `Automation`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `Backup`
  ADD COLUMN `payload` LONGTEXT NULL,
  ADD COLUMN `trigger` VARCHAR(16) NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN `verifiedAt` DATETIME(3) NULL;
