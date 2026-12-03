-- Better Auth 1.7.3 dropped the required `account.issuer` column that 1.7.0-1.7.2
-- introduced, and requires `verification.updatedAt`. Its runtime schema check
-- rejects every auth request (and therefore every page) until both match.
-- https://www.better-auth.com/docs/guides/1-7-upgrade-guide
DROP INDEX IF EXISTS `accounts_issuer_account_id_unique`;--> statement-breakpoint
ALTER TABLE `accounts` DROP COLUMN `issuer`;--> statement-breakpoint
-- SQLite cannot ADD COLUMN with a non-constant default, so rebuild the table.
CREATE TABLE `__new_verifications` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer DEFAULT CURRENT_TIMESTAMP NOT NULL,
	`updated_at` integer DEFAULT CURRENT_TIMESTAMP NOT NULL
);--> statement-breakpoint
INSERT INTO `__new_verifications` (`id`, `identifier`, `value`, `expires_at`, `created_at`, `updated_at`)
	SELECT `id`, `identifier`, `value`, `expires_at`, `created_at`, `created_at` FROM `verifications`;--> statement-breakpoint
DROP TABLE `verifications`;--> statement-breakpoint
ALTER TABLE `__new_verifications` RENAME TO `verifications`;
