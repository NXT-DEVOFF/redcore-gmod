-- Themes personnalises : palette d'accent persistee avec la marque et permission.

ALTER TABLE `SiteBranding`
  ADD COLUMN `themePreset` VARCHAR(32) NOT NULL DEFAULT 'redcore',
  ADD COLUMN `accentColor` VARCHAR(7) NOT NULL DEFAULT '#e11d2e';

-- ADMIN peut consulter le theme ; sa modification reste portee par la
-- permission `themes.manage` (joker OWNER ou role personnalise autorise).
INSERT INTO `RolePermission` (`id`, `roleId`, `permission`)
SELECT UUID(), `Role`.`id`, 'themes.view'
FROM `Role`
WHERE `Role`.`key` = 'ADMIN'
  AND NOT EXISTS (
    SELECT 1
    FROM `RolePermission`
    WHERE `RolePermission`.`roleId` = `Role`.`id`
      AND `RolePermission`.`permission` = 'themes.view'
  );
