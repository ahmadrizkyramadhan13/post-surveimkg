-- AlterTable
ALTER TABLE `survey` ADD COLUMN `city` VARCHAR(191) NULL,
    ADD COLUMN `district` VARCHAR(191) NULL,
    ADD COLUMN `locationDetail` TEXT NULL,
    ADD COLUMN `province` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `PreSurveyTicket` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `ticketCode` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `province` VARCHAR(191) NULL,
    `city` VARCHAR(191) NULL,
    `district` VARCHAR(191) NULL,
    `locationDetail` TEXT NULL,
    `locationName` VARCHAR(191) NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `plannedDeparture` DATETIME(3) NULL,
    `plannedReturn` DATETIME(3) NULL,
    `personnelJson` JSON NULL,
    `source` VARCHAR(191) NOT NULL DEFAULT 'sync',
    `syncedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `PreSurveyTicket_ticketCode_key`(`ticketCode`),
    INDEX `PreSurveyTicket_ticketCode_idx`(`ticketCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `Survey_province_idx` ON `Survey`(`province`);
