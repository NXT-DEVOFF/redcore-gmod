-- Recompenses : catalogue de primes, attributions et commande agent GIVE_MONEY.

ALTER TABLE `AgentCommand`
  MODIFY `type` ENUM('CONSOLE', 'LUA', 'FILES', 'KICK', 'MESSAGE', 'ANNOUNCE', 'TELEPORT', 'SLAY', 'FREEZE', 'UNFREEZE', 'SET_JOB', 'SYNC_SANCTIONS', 'GIVE_MONEY') NOT NULL;

CREATE TABLE `Reward` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `description` VARCHAR(400) NULL,
    `amount` INTEGER NOT NULL,
    `enabled` BOOLEAN NOT NULL DEFAULT true,
    `createdById` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Reward_enabled_idx`(`enabled`),
    INDEX `Reward_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `RewardGrant` (
    `id` VARCHAR(191) NOT NULL,
    `rewardId` VARCHAR(191) NULL,
    `rewardName` VARCHAR(80) NOT NULL,
    `amount` INTEGER NOT NULL,
    `steamId` VARCHAR(20) NOT NULL,
    `playerName` VARCHAR(120) NOT NULL,
    `serverId` VARCHAR(32) NULL,
    `serverName` VARCHAR(120) NULL,
    `reason` VARCHAR(240) NOT NULL,
    `status` ENUM('PENDING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `error` TEXT NULL,
    `commandId` VARCHAR(32) NULL,
    `grantedById` VARCHAR(32) NULL,
    `grantedByLabel` VARCHAR(190) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `completedAt` DATETIME(3) NULL,

    INDEX `RewardGrant_status_createdAt_idx`(`status`, `createdAt`),
    INDEX `RewardGrant_steamId_createdAt_idx`(`steamId`, `createdAt`),
    INDEX `RewardGrant_rewardId_idx`(`rewardId`),
    INDEX `RewardGrant_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `RewardGrant`
  ADD CONSTRAINT `RewardGrant_rewardId_fkey`
  FOREIGN KEY (`rewardId`) REFERENCES `Reward`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- Permissions des roles systeme existants : ADMIN gere les recompenses,
-- ADMIN et MODERATOR peuvent les consulter.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'rewards.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'rewards.view'
  );

INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'rewards.manage'
FROM `Role`
WHERE `Role`.`key` = 'ADMIN'
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'rewards.manage'
  );
