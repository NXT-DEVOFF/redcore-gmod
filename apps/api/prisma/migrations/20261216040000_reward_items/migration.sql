-- Recompenses en objets et vehicules : types de prime, classe GMod et quantite.
-- Les primes existantes restent en argent (MONEY) avec leur montant actuel.

ALTER TABLE `AgentCommand`
  MODIFY `type` ENUM(
    'CONSOLE',
    'LUA',
    'FILES',
    'KICK',
    'MESSAGE',
    'ANNOUNCE',
    'TELEPORT',
    'SLAY',
    'FREEZE',
    'UNFREEZE',
    'SET_JOB',
    'SYNC_SANCTIONS',
    'GIVE_MONEY',
    'GIVE_ITEM',
    'GIVE_VEHICLE'
  ) NOT NULL;

ALTER TABLE `Reward`
  ADD COLUMN `kind` ENUM('MONEY', 'ITEM', 'VEHICLE') NOT NULL DEFAULT 'MONEY',
  ADD COLUMN `itemClass` VARCHAR(80) NULL,
  ADD COLUMN `quantity` INTEGER NOT NULL DEFAULT 1,
  MODIFY `amount` INTEGER NOT NULL DEFAULT 0,
  ADD INDEX `Reward_kind_idx`(`kind`);

ALTER TABLE `RewardGrant`
  ADD COLUMN `kind` ENUM('MONEY', 'ITEM', 'VEHICLE') NOT NULL DEFAULT 'MONEY',
  ADD COLUMN `itemClass` VARCHAR(80) NULL,
  ADD COLUMN `quantity` INTEGER NOT NULL DEFAULT 1,
  MODIFY `amount` INTEGER NOT NULL DEFAULT 0,
  ADD INDEX `RewardGrant_kind_createdAt_idx`(`kind`, `createdAt`);
