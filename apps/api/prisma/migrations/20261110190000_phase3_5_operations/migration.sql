-- Phase 3-5 : donnees durables pour la carte, la heatmap, l'economie et le studio.

CREATE TABLE `PlayerPositionSample` (
  `id` VARCHAR(191) NOT NULL,
  `serverId` VARCHAR(32) NOT NULL,
  `steamId` VARCHAR(20) NOT NULL,
  `playerName` VARCHAR(120) NOT NULL,
  `job` VARCHAR(120) NULL,
  `map` VARCHAR(120) NULL,
  `x` DOUBLE NOT NULL,
  `y` DOUBLE NOT NULL,
  `z` DOUBLE NOT NULL,
  `sampledAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  INDEX `PlayerPositionSample_serverId_sampledAt_idx`(`serverId`, `sampledAt`),
  INDEX `PlayerPositionSample_steamId_sampledAt_idx`(`steamId`, `sampledAt`),
  INDEX `PlayerPositionSample_sampledAt_idx`(`sampledAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `EconomyTransaction` (
  `id` VARCHAR(191) NOT NULL,
  `serverId` VARCHAR(32) NOT NULL,
  `steamId` VARCHAR(20) NOT NULL,
  `playerName` VARCHAR(120) NOT NULL,
  `amount` INTEGER NOT NULL,
  `balanceAfter` INTEGER NULL,
  `kind` VARCHAR(40) NOT NULL DEFAULT 'OBSERVED',
  `reason` VARCHAR(500) NULL,
  `externalId` VARCHAR(120) NULL,
  `occurredAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  UNIQUE INDEX `EconomyTransaction_serverId_externalId_key`(`serverId`, `externalId`),
  INDEX `EconomyTransaction_serverId_occurredAt_idx`(`serverId`, `occurredAt`),
  INDEX `EconomyTransaction_steamId_occurredAt_idx`(`steamId`, `occurredAt`),
  INDEX `EconomyTransaction_kind_occurredAt_idx`(`kind`, `occurredAt`),
  INDEX `EconomyTransaction_createdAt_idx`(`createdAt`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `LuaSnippet` (
  `id` VARCHAR(191) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(500) NULL,
  `content` LONGTEXT NOT NULL,
  `analysis` JSON NULL,
  `version` INTEGER NOT NULL DEFAULT 1,
  `createdById` VARCHAR(32) NULL,
  `createdByLabel` VARCHAR(190) NOT NULL,
  `updatedById` VARCHAR(32) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  INDEX `LuaSnippet_updatedAt_idx`(`updatedAt`),
  INDEX `LuaSnippet_name_idx`(`name`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
