-- Application Discord : configuration chiffree, liaison OAuth des comptes.
-- Aucun secret n'est stocke en clair.

CREATE TABLE `DiscordIntegration` (
  `id` VARCHAR(191) NOT NULL,
  `clientId` VARCHAR(32) NOT NULL,
  `encryptedClientSecret` TEXT NOT NULL,
  `encryptedBotToken` TEXT NOT NULL,
  `publicKey` VARCHAR(128) NOT NULL,
  `guildId` VARCHAR(32) NULL,
  `enabled` BOOLEAN NOT NULL DEFAULT true,
  `commandsRegisteredAt` DATETIME(3) NULL,
  `updatedById` VARCHAR(32) NULL,
  `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `DiscordAccount` (
  `id` VARCHAR(191) NOT NULL,
  `userId` VARCHAR(191) NOT NULL,
  `discordId` VARCHAR(32) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `globalName` VARCHAR(120) NULL,
  `avatarUrl` VARCHAR(512) NULL,
  `linkedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updatedAt` DATETIME(3) NOT NULL,

  UNIQUE INDEX `DiscordAccount_userId_key`(`userId`),
  UNIQUE INDEX `DiscordAccount_discordId_key`(`discordId`),
  INDEX `DiscordAccount_discordId_idx`(`discordId`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `DiscordAccount`
  ADD CONSTRAINT `DiscordAccount_userId_fkey`
  FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
