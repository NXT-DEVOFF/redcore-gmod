-- Marketplace de modules : permissions de consultation et d'activation.

INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'marketplace.view'
FROM `Role`
WHERE `Role`.`key` IN ('ADMIN', 'MODERATOR', 'DEVELOPER', 'SUPPORT')
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'marketplace.view'
  );

-- L'activation ou la desactivation d'un module reste une action
-- d'administration : ADMIN la porte, OWNER conserve le joker.
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'marketplace.manage'
FROM `Role`
WHERE `Role`.`key` = 'ADMIN'
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'marketplace.manage'
  );
