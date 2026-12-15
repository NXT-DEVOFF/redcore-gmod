-- Configuration unique pour les patch notes IA et le webhook Discord.
CREATE TABLE `PatchNotesIntegration` (
    `id` VARCHAR(191) NOT NULL,
    `encryptedDiscordWebhook` TEXT NOT NULL,
    `encryptedAiApiKey` TEXT NOT NULL,
    `aiProvider` ENUM('ZAI', 'OPENAI') NOT NULL DEFAULT 'ZAI',
    `aiModel` VARCHAR(120) NOT NULL DEFAULT 'glm-4-flash',
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `updatedById` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Historique des patch notes, y compris les brouillons et les echecs d'envoi.
CREATE TABLE `PatchNote` (
    `id` VARCHAR(191) NOT NULL,
    `version` VARCHAR(64) NOT NULL,
    `title` VARCHAR(190) NOT NULL,
    `source` TEXT NOT NULL,
    `content` TEXT NOT NULL,
    `status` ENUM('DRAFT', 'SENT', 'FAILED') NOT NULL DEFAULT 'DRAFT',
    `provider` ENUM('ZAI', 'OPENAI') NOT NULL,
    `model` VARCHAR(120) NOT NULL,
    `discordMessageId` VARCHAR(64) NULL,
    `error` TEXT NULL,
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `sentAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `PatchNote_createdAt_idx`(`createdAt`),
    INDEX `PatchNote_status_createdAt_idx`(`status`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
