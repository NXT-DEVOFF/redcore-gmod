-- Sondages internes du staff : questions a choix unique, options et votes.

CREATE TABLE `Poll` (
    `id` VARCHAR(191) NOT NULL,
    `question` VARCHAR(200) NOT NULL,
    `description` TEXT NULL,
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `closesAt` DATETIME(3) NULL,
    `createdById` VARCHAR(32) NULL,
    `createdByLabel` VARCHAR(190) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Poll_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `Poll_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `PollOption` (
    `id` VARCHAR(191) NOT NULL,
    `pollId` VARCHAR(191) NOT NULL,
    `label` VARCHAR(120) NOT NULL,
    `position` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `PollOption_pollId_position_idx`(`pollId`, `position`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `PollOption`
  ADD CONSTRAINT `PollOption_pollId_fkey`
  FOREIGN KEY (`pollId`) REFERENCES `Poll`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE `PollVote` (
    `id` VARCHAR(191) NOT NULL,
    `pollId` VARCHAR(191) NOT NULL,
    `optionId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(32) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `PollVote_pollId_userId_key`(`pollId`, `userId`),
    INDEX `PollVote_pollId_optionId_idx`(`pollId`, `optionId`),
    INDEX `PollVote_optionId_idx`(`optionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `PollVote`
  ADD CONSTRAINT `PollVote_pollId_fkey`
  FOREIGN KEY (`pollId`) REFERENCES `Poll`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `PollVote`
  ADD CONSTRAINT `PollVote_optionId_fkey`
  FOREIGN KEY (`optionId`) REFERENCES `PollOption`(`id`)
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Consultation et vote : tous les roles staff.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'polls.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'DEVELOPER', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'polls.view'
  );

INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'polls.vote'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'DEVELOPER', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'polls.vote'
  );

-- Creation et cloture : ADMIN et MODERATOR (OWNER conserve le joker).
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'polls.manage'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'polls.manage'
  );
