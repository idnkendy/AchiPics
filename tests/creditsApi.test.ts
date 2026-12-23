// Boundary / equivalence tests for the credit and plan routes of the Express API (demo mode, no database).
// The app is mounted on a random local port, so no external service is called.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import type { Server } from 'node:http';
import legacy from '../server/legacyApi.js';

let srv: Server;
let base = '';
before(async () => {
  const app = express();
  app.use(express.json());
  app.use(legacy);
  await new Promise<void>((ok) => { srv = app.listen(0, '127.0.0.1', () => ok()); });
  base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
});
after(() => { srv.close(); });

const post = async (path: string, body: unknown) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};
const get = async (path: string) => {
  const r = await fetch(base + path);
  return { status: r.status, json: (await r.json().catch(() => null)) as any };
};

// A new account starts with 60 credits (Free plan). Each test uses its own user id.
test('TC35 new account has 60 credits on the Free plan', async () => {
  const r = await get('/api/user/profile?userId=t35');
  assert.equal(r.status, 200);
  assert.equal(r.json.profile.credits, 60);
  assert.equal(r.json.profile.plan, 'Free');
});

// ---- deduct: classes  amount <= 0 | 1..balance | > balance | not a number
test('TC36 deduct 0 is refused (400)', async () => assert.equal((await post('/api/user/credits/deduct', { userId: 't36', amount: 0 })).status, 400));
test('TC37 deduct -5 is refused (400)', async () => assert.equal((await post('/api/user/credits/deduct', { userId: 't37', amount: -5 })).status, 400));
test('TC38 deduct "abc" is refused (400)', async () => assert.equal((await post('/api/user/credits/deduct', { userId: 't38', amount: 'abc' })).status, 400));
test('TC39 deduct 1 (lower valid edge) leaves 59', async () => {
  const r = await post('/api/user/credits/deduct', { userId: 't39', amount: 1 });
  assert.equal(r.status, 200);
  assert.equal(r.json.credits, 59);
});
test('TC40 deduct 10 (price of one 1K image) leaves 50', async () => {
  const r = await post('/api/user/credits/deduct', { userId: 't40', amount: 10 });
  assert.equal(r.json.credits, 50);
  assert.equal(r.json.deducted, 10);
});
test('TC41 deduct exactly the balance (60) leaves 0', async () => {
  const r = await post('/api/user/credits/deduct', { userId: 't41', amount: 60 });
  assert.equal(r.status, 200);
  assert.equal(r.json.credits, 0);
});
test('TC42 deduct balance + 1 (61) is refused and the balance stays 60', async () => {
  const r = await post('/api/user/credits/deduct', { userId: 't42', amount: 61 });
  assert.equal(r.status, 400);
  assert.equal(r.json.credits, 60);
});
test('TC43 two deductions add up (10 + 20 -> 30 left)', async () => {
  await post('/api/user/credits/deduct', { userId: 't43', amount: 10 });
  const r = await post('/api/user/credits/deduct', { userId: 't43', amount: 20 });
  assert.equal(r.json.credits, 30);
});
test('TC44 after the balance reaches 0, the next deduction is refused', async () => {
  await post('/api/user/credits/deduct', { userId: 't44', amount: 60 });
  assert.equal((await post('/api/user/credits/deduct', { userId: 't44', amount: 1 })).status, 400);
});

// ---- add: amount must be > 0
test('TC45 add 0 is refused (400)', async () => assert.equal((await post('/api/user/credits/add', { userId: 't45', amount: 0 })).status, 400));
test('TC46 add -1 is refused (400)', async () => assert.equal((await post('/api/user/credits/add', { userId: 't46', amount: -1 })).status, 400));

// ---- plans: the three paid plans of the pricing page
test('TC47 /api/plans lists Starter, Pro and Ultra with the published price, credits and days', async () => {
  const r = await get('/api/plans');
  const by = Object.fromEntries(r.json.plans.map((p: any) => [p.id, p]));
  assert.deepEqual([by.starter.price, by.starter.credits, by.starter.durationDays], [299000, 3000, 30]);
  assert.deepEqual([by.pro.price, by.pro.credits, by.pro.durationDays], [599000, 7000, 90]);
  assert.deepEqual([by.ultra.price, by.ultra.credits, by.ultra.durationDays], [1999000, 25000, 180]);
});
test('TC48 bigger plans give more credits per dong', async () => {
  const r = await get('/api/plans');
  const per = r.json.plans.map((p: any) => p.credits / p.price);
  assert.ok(per[1] > per[0] && per[2] > per[1]);
});

// ---- KNOWN DEFECTS (reported in the security section). These tests state the CORRECT behaviour
// and currently fail, so they are marked "todo": they are listed in the results but do not break the run.
test('TC49 adding credits without logging in must be refused (401/403)', { todo: 'known defect: route accepts anonymous calls' }, async () => {
  const r = await post('/api/user/credits/add', { userId: 't49', amount: 5000 });
  assert.ok([401, 403].includes(r.status), `got ${r.status}`);
});
test('TC50 confirming a payment without logging in must be refused (401/403)', { todo: 'known defect: route accepts anonymous calls' }, async () => {
  const r = await post('/api/payments/confirm', { planId: 'starter', userId: 't50' });
  assert.ok([401, 403].includes(r.status), `got ${r.status}`);
});
