-- Espace joueur Steam OpenID : dernière connexion au registre staff et sessions
-- joueur dédiées (jeton stocké sous forme d'empreinte SHA-256 uniquement).
ALTER TABLE `SteamAccount`
    ADD COLUMN `lastLoginAt` DATETIME(3) NULL;

CREATE TABLE `PlayerAuthSession` (
    `id` VARCHAR(191) NOT NULL,
    `steamAccountId` VARCHAR(191) NOT NULL,
    `tokenHash` VARCHAR(64) NOT NULL,
    `ip` VARCHAR(64) NULL,
    `userAgent` VARCHAR(512) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastUsedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,

    UNIQUE INDEX `PlayerAuthSession_tokenHash_key`(`tokenHash`),
    INDEX `PlayerAuthSession_steamAccountId_revokedAt_idx`(`steamAccountId`, `revokedAt`),
    INDEX `PlayerAuthSession_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`),
    CONSTRAINT `PlayerAuthSession_steamAccountId_fkey` FOREIGN KEY (`steamAccountId`) REFERENCES `SteamAccount`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
