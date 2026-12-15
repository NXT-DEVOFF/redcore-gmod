-- Evenements RP : agenda staff avec periode, categorie, statut, lieu,
-- capacite et rattachement optionnel a un serveur.

CREATE TABLE `RpEvent` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `description` TEXT NOT NULL,
    `category` ENUM('ANIMATION', 'COMPETITION', 'HISTORY', 'TRAINING', 'OTHER') NOT NULL DEFAULT 'ANIMATION',
    `status` ENUM('PLANNED', 'ONGOING', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PLANNED',
    `startsAt` DATETIME(3) NOT NULL,
    `endsAt` DATETIME(3) NOT NULL,
    `location` VARCHAR(160) NULL,
    `capacity` INTEGER NULL,
    `serverId` VARCHAR(191) NULL,
    `serverName` VARCHAR(120) NULL,
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RpEvent_status_startsAt_idx`(`status`, `startsAt`),
    INDEX `RpEvent_startsAt_idx`(`startsAt`),
    INDEX `RpEvent_serverId_startsAt_idx`(`serverId`, `startsAt`),
    INDEX `RpEvent_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `RpEvent`
  ADD CONSTRAINT `RpEvent_serverId_fkey`
  FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Consultation de l'agenda : equipe elargie.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'events.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'DEVELOPER', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'events.view'
  );

-- Gestion de l'agenda : ADMIN et MODERATOR (OWNER conserve le joker).
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'events.manage'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'events.manage'
  );
