import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bootstrapDatabase } from './db/bootstrap';
import * as schema from './db/schema';

// Better Auth validates the Drizzle schema at runtime and fails every request
// on a mismatch, so exercise the real auth config against both ways the
// database is created: the Node bootstrap and the D1 migrations.
const current = vi.hoisted(() => ({ db: undefined as object | undefined }));

vi.mock('./db', () => ({
	db: new Proxy(
		{},
		{
			get(_target, property) {
				const db = current.db;

				if (!db) {
					throw new Error('test database not set');
				}

				const value = Reflect.get(db, property);

				return typeof value === 'function' ? value.bind(db) : value;
			}
		}
	)
}));

function bootstrapped(): Database.Database {
	const sqlite = new Database(':memory:');
	bootstrapDatabase(sqlite);

	return sqlite;
}

function migrated(): Database.Database {
	const sqlite = new Database(':memory:');
	const dir = join(process.cwd(), 'cf/migrations');

	for (const file of readdirSync(dir)
		.filter((name) => name.endsWith('.sql'))
		.sort()) {
		sqlite.exec(readFileSync(join(dir, file), 'utf8'));
	}

	return sqlite;
}

function cookies(headers: Headers): string {
	return headers
		.getSetCookie()
		.map((cookie) => cookie.split(';')[0])
		.join('; ');
}

describe.each([
	['Node bootstrap', bootstrapped],
	['D1 migrations', migrated]
])('auth against the %s schema', (_name, create) => {
	afterEach(() => {
		current.db = undefined;
		vi.unstubAllEnvs();
	});

	it('signs up, signs in and reads the session', async () => {
		vi.stubEnv('BETTER_AUTH_URL', 'https://car-log.test');
		const sqlite = create();
		sqlite.exec('PRAGMA foreign_keys = ON;');
		current.db = drizzle(sqlite, { schema });
		const { auth, resetAuthForTesting } = await import('./auth');
		resetAuthForTesting();
		const credentials = { email: 'owner@example.com', password: 'correct-horse-battery' };

		await auth.api.signUpEmail({ body: { ...credentials, name: 'Owner' } });
		const signIn = await auth.api.signInEmail({ body: credentials, returnHeaders: true });
		const session = await auth.api.getSession({
			headers: new Headers({ cookie: cookies(signIn.headers) })
		});

		expect(session?.user.email).toBe(credentials.email);
		expect(session?.user.role).toBe('customer');
	});
});
