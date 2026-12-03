import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { bootstrapDatabase } from './bootstrap';

function columns(sqlite: Database.Database, table: string): [string, number][] {
	return sqlite
		.prepare<[], { name: string; notnull: number }>(`PRAGMA table_info("${table}")`)
		.all()
		.map((column) => [column.name, column.notnull]);
}

function indexes(sqlite: Database.Database): string[] {
	return sqlite
		.prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type = 'index'")
		.all()
		.map((index) => index.name);
}

describe('bootstrapDatabase', () => {
	it('creates the Better Auth 1.7.3 schema on an empty database', () => {
		const sqlite = new Database(':memory:');

		bootstrapDatabase(sqlite);

		expect(columns(sqlite, 'accounts').map(([name]) => name)).not.toContain('issuer');
		expect(columns(sqlite, 'verifications')).toContainEqual(['updated_at', 1]);
	});

	it('migrates databases created for Better Auth 1.7.0-1.7.2', () => {
		const sqlite = new Database(':memory:');
		sqlite.exec(`
			CREATE TABLE "users" ("id" text PRIMARY KEY NOT NULL, "email" text NOT NULL UNIQUE);
			CREATE TABLE "accounts" (
				"id" text PRIMARY KEY NOT NULL,
				"user_id" text NOT NULL,
				"account_id" text NOT NULL,
				"provider_id" text NOT NULL,
				"issuer" text NOT NULL,
				"password" text
			);
			CREATE UNIQUE INDEX "accounts_issuer_account_id_unique" ON "accounts" ("issuer", "account_id");
			CREATE TABLE "verifications" (
				"id" text PRIMARY KEY NOT NULL,
				"identifier" text NOT NULL,
				"value" text NOT NULL,
				"expires_at" integer NOT NULL,
				"created_at" integer DEFAULT CURRENT_TIMESTAMP NOT NULL
			);
			INSERT INTO "users" VALUES ('u1', 'a@example.com');
			INSERT INTO "accounts" ("id", "user_id", "account_id", "provider_id", "issuer")
				VALUES ('a1', 'u1', 'u1', 'credential', 'local:credential');
			INSERT INTO "verifications" VALUES ('v1', 'reset', 'token', 2000, 1000);
		`);

		bootstrapDatabase(sqlite);

		expect(columns(sqlite, 'accounts').map(([name]) => name)).not.toContain('issuer');
		expect(indexes(sqlite)).not.toContain('accounts_issuer_account_id_unique');
		expect(sqlite.prepare('SELECT id, provider_id FROM "accounts"').all()).toEqual([
			{ id: 'a1', provider_id: 'credential' }
		]);
		expect(columns(sqlite, 'verifications')).toContainEqual(['updated_at', 1]);
		expect(sqlite.prepare('SELECT * FROM "verifications"').all()).toEqual([
			{
				id: 'v1',
				identifier: 'reset',
				value: 'token',
				expires_at: 2000,
				created_at: 1000,
				updated_at: 1000
			}
		]);

		// Running again is a no-op.
		expect(() => bootstrapDatabase(sqlite)).not.toThrow();
	});
});
