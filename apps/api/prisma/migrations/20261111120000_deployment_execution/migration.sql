-- Execution des deploiements via l'agent et tracabilite des rollbacks.

ALTER TABLE `Deployment`
  ADD COLUMN `commandId` VARCHAR(32) NULL,
  ADD COLUMN `rollbackOfId` VARCHAR(32) NULL;

CREATE INDEX `Deployment_commandId_idx` ON `Deployment`(`commandId`);
