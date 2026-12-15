-- Marque publique de l'installation (une seule ligne, id = 'primary').
CREATE TABLE `SiteBranding` (
    `id` VARCHAR(32) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `shortName` VARCHAR(8) NOT NULL,
    `tagline` VARCHAR(190) NOT NULL,
    `description` TEXT NOT NULL,
    `logoDataUrl` LONGTEXT NULL,
    `updatedById` VARCHAR(32) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
