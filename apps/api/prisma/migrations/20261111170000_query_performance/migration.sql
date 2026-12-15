-- Index manquants pour les lectures analytiques et les listes filtrees.
-- Aucun changement de donnees ni de colonne.

CREATE INDEX `Player_firstSeenAt_idx` ON `Player`(`firstSeenAt`);
CREATE INDEX `Player_lastServerId_idx` ON `Player`(`lastServerId`);

CREATE INDEX `PlayerSession_startedAt_idx` ON `PlayerSession`(`startedAt`);
CREATE INDEX `PlayerSession_serverId_startedAt_idx` ON `PlayerSession`(`serverId`, `startedAt`);

CREATE INDEX `PlayerJobStat_seconds_idx` ON `PlayerJobStat`(`seconds`);

CREATE INDEX `Sanction_createdAt_idx` ON `Sanction`(`createdAt`);
CREATE INDEX `ServerEvent_createdAt_idx` ON `ServerEvent`(`createdAt`);
CREATE INDEX `EconomyTransaction_occurredAt_idx` ON `EconomyTransaction`(`occurredAt`);
CREATE INDEX `ServerAddon_detectedAt_idx` ON `ServerAddon`(`detectedAt`);
