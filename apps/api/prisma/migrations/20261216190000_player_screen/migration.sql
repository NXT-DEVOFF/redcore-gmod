-- Observation de l'ecran en jeu d'un joueur : permission dediee aux roles de
-- moderation. OWNER conserve le joker ; les personnalisations existantes ne sont
-- pas ecrasees.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'players.screen'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'players.screen'
  );
