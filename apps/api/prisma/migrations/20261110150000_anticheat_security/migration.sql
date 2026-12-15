-- REDCORE — anticheat, scoring de risque et verrouillage des connexions.

CREATE TABLE `AnticheatRule` (
  `id` VARCHAR(191) NOT NULL,
  `key` VARCHAR(64) NOT NULL,
  `label` VARCHAR(190) NOT NULL,
  `description` TEXT NULL,
  `category` VARCHAR(32) NOT NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `weight` INT NOT NULL DEFAULT 10,
  `threshold` INT NOT NULL DEFAULT 3,
  `action` ENUM('NONE', 'KICK', 'FREEZE', 'SLAY') NOT NULL DEFAULT 'NONE',
  `settings` JSON NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `AnticheatRule_key_key` (`key`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `AnticheatDetection` (
  `id` VARCHAR(191) NOT NULL,
  `ruleKey` VARCHAR(64) NOT NULL,
  `serverId` VARCHAR(32) NOT NULL,
  `playerId` VARCHAR(32) NULL,
  `steamId` VARCHAR(20) NOT NULL,
  `playerName` VARCHAR(120) NOT NULL,
  `severity` ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
  `score` INT NOT NULL DEFAULT 0,
  `status` ENUM('OPEN', 'CONFIRMED', 'DISMISSED') NOT NULL DEFAULT 'OPEN',
  `occurrences` INT NOT NULL DEFAULT 1,
  `message` TEXT NOT NULL,
  `evidence` JSON NULL,
  `ip` VARCHAR(64) NULL,
  `reviewedById` VARCHAR(32) NULL,
  `reviewedByLabel` VARCHAR(190) NULL,
  `reviewedAt` DATETIME(3) NULL,
  `reviewNote` TEXT NULL,
  `firstSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `AnticheatDetection_steamId_createdAt_idx` (`steamId`, `createdAt`),
  INDEX `AnticheatDetection_serverId_createdAt_idx` (`serverId`, `createdAt`),
  INDEX `AnticheatDetection_status_createdAt_idx` (`status`, `createdAt`),
  INDEX `AnticheatDetection_ruleKey_createdAt_idx` (`ruleKey`, `createdAt`),
  INDEX `AnticheatDetection_severity_createdAt_idx` (`severity`, `createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LoginAttempt` (
  `id` VARCHAR(191) NOT NULL,
  `kind` VARCHAR(16) NOT NULL,
  `key` VARCHAR(190) NOT NULL,
  `attempts` INT NOT NULL DEFAULT 0,
  `lockedUntil` DATETIME(3) NULL,
  `firstAttemptAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `lastAttemptAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `LoginAttempt_kind_key_key` (`kind`, `key`),
  INDEX `LoginAttempt_lockedUntil_idx` (`lockedUntil`),
  INDEX `LoginAttempt_lastAttemptAt_idx` (`lastAttemptAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `AnticheatDetection`
  ADD CONSTRAINT `AnticheatDetection_ruleKey_fkey`
  FOREIGN KEY (`ruleKey`) REFERENCES `AnticheatRule` (`key`)
  ON DELETE CASCADE ON UPDATE CASCADE;
