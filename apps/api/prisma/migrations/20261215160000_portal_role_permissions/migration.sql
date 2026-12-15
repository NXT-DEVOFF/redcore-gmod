-- Accorde les permissions du portail joueur aux roles systeme deja presents.
-- Les roles nouvellement crees par le seed les recoivent directement depuis
-- SYSTEM_ROLES ; cette migration couvre les bases existantes sans ecraser les
-- autres personnalisations de permissions.

INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'portal.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'portal.view'
  );

INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'portal.manage'
FROM `Role`
WHERE `Role`.`key` = 'ADMIN'
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'portal.manage'
  );
