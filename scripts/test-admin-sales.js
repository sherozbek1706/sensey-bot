// Use a disposable PostgreSQL database. No external payment services are called.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const config = require('../src/config');
config.databaseUrl = process.env.SALES_TEST_DATABASE_URL;
if (!config.databaseUrl) throw new Error('Set SALES_TEST_DATABASE_URL to a test database');
config.pgSsl = false;
config.botToken = '10000:test';
config.adminId = 777;
const db = require('../src/db');
const { getAdminSales } = require('../src/db/adminSales');

async function test() {
  const schema = 'sales_test_' + randomBytes(8).toString('hex');
  db.pool.options.onConnect = client => client.query('SET search_path TO ' + schema);
  await db.query('CREATE SCHEMA ' + schema);
  try {
    await db.initDatabase();
    const empty = await getAdminSales();
    assert.deepEqual(empty.daily, []);
    assert.equal(empty.totalUzs, 0);
    assert.equal(empty.totalStars, 0);
    const midnight = empty.asOf + 'T00:00:00+05:00';
    await db.query(`
      INSERT INTO smm_orders (service_id, quantity, total_uzs, status, created_at) VALUES
        (88888,50,10000,'Completed',$1::timestamptz),
        (99999,3,48000,'Completed',$1),
        (505,1000,8000,'In progress',$1),
        (88888,100,20000,'Completed',$1::timestamptz - interval '1 second'),
        (88888,500,100000,'Refunded',$1),
        (88888,300,60000,'Cancelled',$1),
        (88888,400,80000,'Pending',$1),
        (88888,500,100000,'Failed',$1)
    `, [midnight]);
    await db.query(`
      INSERT INTO orders (total_uzs, status, created_at) VALUES
        (20000,'delivered',$1::timestamptz),
        (99999,'refunded',$1),
        (1000,'delivered',$1::timestamptz - interval '6 days'),
        (2000,'delivered',$1::timestamptz - interval '7 days'),
        (3000,'delivered',$1::timestamptz - interval '29 days'),
        (4000,'delivered',$1::timestamptz - interval '30 days')
    `, [midnight]);
    await db.query(`
      INSERT INTO gift_payments (charge_id,payload,payer_id,amount,status,currency,created_at) VALUES
        ('a','a',1,10400,'sent','UZS',$1),
        ('b','b',1,50,'sent','XTR',$1),
        ('c','c',1,10400,'refunded','UZS',$1),
        ('d','d',1,10400,'paid','UZS',$1)
    `, [midnight]);
    const report = await getAdminSales();
    assert.deepEqual(report.today,{count:5,turnoverUzs:96400,starsQty:50,starsUzs:10000});
    assert.equal(report.daily.at(-1).date,empty.asOf);
    assert.equal(report.daily.at(-2).starsQty,100);
    assert.equal(report.totalStars,150);
    assert.equal(report.week.turnoverUzs,117400);
    assert.equal(report.month.turnoverUzs,122400);
    assert.equal(report.totalUzs,126400);
    assert.equal(report.totalOrders,10);
    assert.equal(report.stars.turnoverUzs,30000);
    assert.equal(report.premium.turnoverUzs,48000);
    assert.equal(report.gifts.turnoverUzs,10400);
    assert.equal(report.daily.reduce((sum,d)=>sum+d.turnoverUzs,0),report.totalUzs);
    assert.deepEqual((await require('../src/db/repository').getAdminDashboardData()).revenue,report);
    console.log('Daily sales, Tashkent day boundaries, totals, product types and refunds OK');
  } finally {
    await db.query('DROP SCHEMA '+schema+' CASCADE');
  }
}

test().catch(err=>{ console.error(err); process.exitCode=1; }).finally(()=>db.pool.end());
