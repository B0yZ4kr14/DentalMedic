-- The push token identifies a device, not a clinic. A device unique to the
-- whole installation let the registration of one clinic be taken over by
-- another: the upsert by token rewrote the hospitalId and the userId of the
-- row that belonged to someone else. The uniqueness now belongs to the pair
-- (clinic, token), so the same physical device can be registered by the people
-- of two clinics and each registration stays with its own clinic.

-- DropIndex
DROP INDEX `PushDevice_token_key` ON `PushDevice`;

-- CreateIndex
CREATE UNIQUE INDEX `PushDevice_hospitalId_token_key` ON `PushDevice`(`hospitalId`, `token`);
