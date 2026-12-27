// How Eri-Fam decides on SSL for the database, so Supabase and similar hosts work. No database needed.
const assert = require('assert');
const { pgConnection } = require('./store');
const SB = 'postgresql://postgres.abcd:pw@aws-0-eu-west-1.pooler.supabase.com:5432/postgres';
let c = pgConnection(SB, {}); assert.deepStrictEqual(c.ssl, { rejectUnauthorized: false }); assert.strictEqual(c.connectionString, SB);
c = pgConnection(SB + '?sslmode=require', {}); assert.deepStrictEqual(c.ssl, { rejectUnauthorized: false }); assert.ok(!/sslmode/.test(c.connectionString), 'sslmode is removed so the library cannot override our choice');
c = pgConnection(SB + '?sslmode=require&uselibpqcompat=true&application_name=x', {}); assert.ok(!/sslmode|uselibpqcompat/.test(c.connectionString) && /application_name=x/.test(c.connectionString));
for (const local of ['postgres://u:p@localhost:5432/d', 'postgres://u:p@127.0.0.1/d', 'postgres://u:p@[::1]:5432/d']) assert.strictEqual(pgConnection(local, {}).ssl, undefined, local);
assert.strictEqual(pgConnection(SB, { DATABASE_SSL: 'off' }).ssl, false);
assert.deepStrictEqual(pgConnection(SB, { DATABASE_SSL: 'verify' }).ssl, {});
const PEM = '-----BEGIN CERTIFICATE-----\nAAA\n-----END CERTIFICATE-----';
assert.deepStrictEqual(pgConnection(SB, { DATABASE_SSL: 'verify', DATABASE_CA: PEM }).ssl, { ca: PEM });
assert.deepStrictEqual(pgConnection(SB, { DATABASE_CA: PEM }).ssl, { ca: PEM });
assert.strictEqual(pgConnection('postgres://u:p@h.supabase.com:6543/postgres', {}).warnings.length, 1, 'port 6543 warns');
assert.strictEqual(pgConnection(SB, {}).warnings.length, 0);
assert.deepStrictEqual(pgConnection('not a url', {}), { connectionString: 'not a url' });
console.log('✅ database connection tests passed');
