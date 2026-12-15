-- Appels de sanctions : appels publics, decision staff et permissions.

CREATE TABLE `SanctionAppeal` (
    `id` VARCHAR(191) NOT NULL,
    `steamId` VARCHAR(20) NOT NULL,
    `message` TEXT NOT NULL,
    `status` ENUM('PENDING', 'ACCEPTED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    `sanctionId` VARCHAR(191) NULL,
    `reviewedById` VARCHAR(32) NULL,
    `reviewedByLabel` VARCHAR(190) NULL,
    `reviewNote` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `reviewedAt` DATETIME(3) NULL,

    INDEX `SanctionAppeal_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `SanctionAppeal_steamId_createdAt_idx`(`steamId`, `createdAt`),
    INDEX `SanctionAppeal_sanctionId_idx`(`sanctionId`),
    INDEX `SanctionAppeal_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `SanctionAppeal`
  ADD CONSTRAINT `SanctionAppeal_sanctionId_fkey`
  FOREIGN KEY (`sanctionId`) REFERENCES `Sanction`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Permissions des roles systeme existants : ADMIN et MODERATOR traitent les
-- appels, SUPPORT peut les consulter.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'appeals.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'appeals.view'
  );

INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'appeals.manage'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'appeals.manage'
  );
