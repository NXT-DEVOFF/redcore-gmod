-- Recrutements staff : candidatures internes avec poste vise, contact,
-- motivation, note interne et statut d'avancement.

CREATE TABLE `RecruitmentCandidate` (
    `id` VARCHAR(191) NOT NULL,
    `candidateName` VARCHAR(80) NOT NULL,
    `position` VARCHAR(100) NOT NULL,
    `contact` VARCHAR(160) NOT NULL,
    `motivation` TEXT NOT NULL,
    `internalNote` TEXT NULL,
    `status` ENUM('NEW', 'REVIEW', 'INTERVIEW', 'ACCEPTED', 'REJECTED') NOT NULL DEFAULT 'NEW',
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `RecruitmentCandidate_status_updatedAt_idx`(`status`, `updatedAt`),
    INDEX `RecruitmentCandidate_updatedAt_idx`(`updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Consultation des candidatures : equipe elargie.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'recruitment.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'recruitment.view'
  );

-- Gestion des candidatures : ADMIN et MODERATOR (OWNER conserve le joker).
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'recruitment.manage'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'recruitment.manage'
  );
