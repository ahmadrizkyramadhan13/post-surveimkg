-- CreateTable
CREATE TABLE `User` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `nip` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `role` ENUM('USER', 'ADMIN') NOT NULL DEFAULT 'USER',
    `unitKerja` VARCHAR(191) NOT NULL DEFAULT 'Tim Kalibrasi & Instrumentasi BMKG',
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_nip_key`(`nip`),
    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StationMaster` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `stationCode` VARCHAR(191) NOT NULL,
    `stationName` VARCHAR(191) NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `address` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `StationMaster_stationCode_key`(`stationCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ParameterMaster` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `parameterCode` VARCHAR(191) NOT NULL,
    `parameterName` VARCHAR(191) NOT NULL,
    `unit` VARCHAR(191) NOT NULL,
    `description` TEXT NULL,
    `isActive` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `ParameterMaster_parameterCode_key`(`parameterCode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Survey` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `surveyCode` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `locationName` VARCHAR(191) NOT NULL,
    `stationCode` VARCHAR(191) NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `plannedDeparture` DATETIME(3) NULL,
    `plannedReturn` DATETIME(3) NULL,
    `actualDeparture` DATETIME(3) NOT NULL,
    `actualReturn` DATETIME(3) NOT NULL,
    `durationDays` INTEGER NOT NULL,
    `teamSummary` TEXT NOT NULL,
    `fieldNotes` TEXT NULL,
    `status` ENUM('DRAFT', 'PROCESSED', 'REVISION', 'VERIFIED') NOT NULL DEFAULT 'DRAFT',
    `pdfReportUrl` VARCHAR(191) NULL,
    `pdfGeneratedAt` DATETIME(3) NULL,
    `revisionNote` TEXT NULL,
    `verificationNote` TEXT NULL,
    `createdById` INTEGER NOT NULL,
    `verifiedById` INTEGER NULL,
    `verifiedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Survey_surveyCode_key`(`surveyCode`),
    INDEX `Survey_status_idx`(`status`),
    INDEX `Survey_stationCode_idx`(`stationCode`),
    INDEX `Survey_actualDeparture_actualReturn_idx`(`actualDeparture`, `actualReturn`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `SurveyPhoto` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `surveyId` INTEGER NOT NULL,
    `photoUrl` VARCHAR(191) NOT NULL,
    `caption` VARCHAR(300) NOT NULL,
    `fileSizeByte` INTEGER NOT NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `uploadedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `SurveyPhoto_surveyId_idx`(`surveyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RawDataset` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `surveyId` INTEGER NOT NULL,
    `parameterId` INTEGER NOT NULL,
    `equipmentCode` VARCHAR(191) NULL,
    `instrumentName` VARCHAR(191) NULL,
    `originalFileName` VARCHAR(191) NOT NULL,
    `rawFileUrl` VARCHAR(191) NOT NULL,
    `fileSizeByte` INTEGER NOT NULL,
    `sha256Checksum` VARCHAR(64) NOT NULL,
    `rowCount` INTEGER NOT NULL,
    `droppedRowCount` INTEGER NOT NULL DEFAULT 0,
    `isConstantSeries` BOOLEAN NOT NULL DEFAULT false,
    `pearsonR` DOUBLE NULL,
    `maeValue` DOUBLE NOT NULL,
    `rmseValue` DOUBLE NOT NULL,
    `baMeanBias` DOUBLE NOT NULL,
    `baSdDiff` DOUBLE NOT NULL,
    `baUpperLoa` DOUBLE NOT NULL,
    `baLowerLoa` DOUBLE NOT NULL,
    `timeSeriesJson` JSON NOT NULL,
    `blandAltmanJson` JSON NOT NULL,
    `topSamplesJson` JSON NOT NULL,
    `processedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RawDataset_surveyId_idx`(`surveyId`),
    INDEX `RawDataset_parameterId_idx`(`parameterId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AuditLog` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `actorId` INTEGER NOT NULL,
    `action` VARCHAR(191) NOT NULL,
    `entity` VARCHAR(191) NOT NULL,
    `entityId` VARCHAR(191) NOT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `ipAddress` VARCHAR(191) NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `AuditLog_entity_entityId_idx`(`entity`, `entityId`),
    INDEX `AuditLog_actorId_idx`(`actorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Survey` ADD CONSTRAINT `Survey_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Survey` ADD CONSTRAINT `Survey_verifiedById_fkey` FOREIGN KEY (`verifiedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `SurveyPhoto` ADD CONSTRAINT `SurveyPhoto_surveyId_fkey` FOREIGN KEY (`surveyId`) REFERENCES `Survey`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RawDataset` ADD CONSTRAINT `RawDataset_surveyId_fkey` FOREIGN KEY (`surveyId`) REFERENCES `Survey`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RawDataset` ADD CONSTRAINT `RawDataset_parameterId_fkey` FOREIGN KEY (`parameterId`) REFERENCES `ParameterMaster`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AuditLog` ADD CONSTRAINT `AuditLog_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
