-- Comptes joueurs Steam : registre staff des comptes Steam des joueurs.
CREATE TABLE `SteamAccount` (
    `id` VARCHAR(191) NOT NULL,
    `steamId` VARCHAR(17) NOT NULL,
    `steamId32` VARCHAR(10) NOT NULL,
    `displayName` VARCHAR(120) NOT NULL,
    `status` ENUM('ACTIVE', 'SUSPENDED', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
    `notes` TEXT NULL,
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `SteamAccount_steamId_key`(`steamId`),
    UNIQUE INDEX `SteamAccount_steamId32_key`(`steamId32`),
    INDEX `SteamAccount_status_idx`(`status`),
    INDEX `SteamAccount_displayName_idx`(`displayName`),
    INDEX `SteamAccount_updatedAt_idx`(`updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Consultation des comptes joueurs Steam : equipe elargie.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'steam-accounts.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'steam-accounts.view'
  );

-- Gestion des comptes joueurs Steam : ADMIN et MODERATOR (OWNER conserve le joker).
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'steam-accounts.manage'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'steam-accounts.manage'
  );
