-- Journal de bord staff : notes de passation, incidents, informations et
-- decisions, rattachees optionnellement a un serveur.

CREATE TABLE `HandoverNote` (
    `id` VARCHAR(191) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `content` TEXT NOT NULL,
    `category` ENUM('HANDOVER', 'INCIDENT', 'INFO', 'DECISION') NOT NULL DEFAULT 'HANDOVER',
    `pinned` BOOLEAN NOT NULL DEFAULT false,
    `serverId` VARCHAR(191) NULL,
    `serverName` VARCHAR(120) NULL,
    `authorId` VARCHAR(32) NULL,
    `authorLabel` VARCHAR(190) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `editedAt` DATETIME(3) NULL,

    INDEX `HandoverNote_pinned_updatedAt_idx`(`pinned`, `updatedAt`),
    INDEX `HandoverNote_category_createdAt_idx`(`category`, `createdAt`),
    INDEX `HandoverNote_serverId_createdAt_idx`(`serverId`, `createdAt`),
    INDEX `HandoverNote_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `HandoverNote`
  ADD CONSTRAINT `HandoverNote_serverId_fkey`
  FOREIGN KEY (`serverId`) REFERENCES `GameServer`(`id`)
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Lecture du journal : equipe de moderation et support.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'handover.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'handover.view'
  );

-- Redaction et suppression : ADMIN et MODERATOR (OWNER conserve le joker).
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'handover.manage'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'handover.manage'
  );
