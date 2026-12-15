-- Rapports personnalises : configurations enregistrees et permissions.

CREATE TABLE `SavedReport` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `kind` ENUM('SANCTIONS', 'TICKETS', 'ANTICHEAT', 'STAFF_ACTIVITY', 'SESSIONS') NOT NULL,
    `groupBy` VARCHAR(32) NOT NULL,
    `periodDays` INTEGER NOT NULL DEFAULT 30,
    `rowLimit` INTEGER NOT NULL DEFAULT 25,
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `SavedReport_createdAt_idx`(`createdAt`),
    INDEX `SavedReport_createdById_idx`(`createdById`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Permissions des roles systeme existants : ADMIN gere les rapports,
-- ADMIN et MODERATOR peuvent consulter les rapports de leur perimetre.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'reports.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'reports.view'
  );

INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'reports.manage'
FROM `Role`
WHERE `Role`.`key` = 'ADMIN'
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'reports.manage'
  );
