'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function riceItem() {
  return {
    id: 1,
    sku: 'GRN-001',
    name: 'Rice',
    hsn: '1006',
    price: 100,
    qty: 1
  };
}

test('pricing uses the HSN slab and apportions a cart coupon before GST', () => {
  const totals = pricing.computeTotals([
    { ...riceItem(), price: 600 }
  ], 'SAVE10');

  assert.equal(totals.subtotal, 600);
  assert.equal(totals.discount, 60);
  assert.equal(totals.taxable, 540);
  assert.equal(totals.tax, 27);
  assert.equal(totals.cgst, 13.5);
  assert.equal(totals.sgst, 13.5);
  assert.equal(totals.total, 567);
  assert.deepEqual(totals.lines[0], {
    id: 1,
    name: 'Rice',
    hsn: '1006',
    gstPercent: 5,
    gross: 600,
    discount: 60,
    taxable: 540,
    tax: 27,
    net: 567
  });
});

test('invoice figures match the totals used to bill an HSN item with a coupon', () => {
  const items = [{ ...riceItem(), price: 600 }];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const invoiceFigures = invoice.computeInvoiceFigures({ items, coupon: 'SAVE10' });

  assert.equal(invoiceFigures.subtotal, billed.subtotal);
  assert.equal(invoiceFigures.discount, billed.discount);
  assert.equal(invoiceFigures.tax, billed.tax);
  assert.equal(invoiceFigures.cgst, billed.cgst);
  assert.equal(invoiceFigures.sgst, billed.sgst);
  assert.equal(invoiceFigures.total, billed.total);
});

test('invoice uses the HSN slab when an item has no explicit gstRate', () => {
  const items = [riceItem()];
  const billed = pricing.computeTotals(items, '');
  const invoiceFigures = invoice.computeInvoiceFigures({ items, coupon: '' });

  assert.equal(billed.tax, 5);
  assert.equal(billed.total, 105);
  assert.equal(invoiceFigures.rows[0].gstPercent, 5);
  assert.equal(invoiceFigures.tax, 5);
  assert.equal(invoiceFigures.total, 105);
});

test('invoice applies the percentage coupon before GST, matching billed totals', () => {
  const items = [{ ...riceItem(), price: 600 }];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const invoiceFigures = invoice.computeInvoiceFigures({ items, coupon: 'SAVE10' });

  assert.equal(billed.discount, 60);
  assert.equal(billed.tax, 27);
  assert.equal(billed.total, 567);
  assert.equal(invoiceFigures.tax, 27);
  assert.equal(invoiceFigures.discount, 60);
  assert.equal(invoiceFigures.total, 567);
});

test('GST reconciliation reports matching invoice and ledger totals', () => {
  const items = [{ ...riceItem(), price: 600 }];
  const billed = pricing.computeTotals(items, 'SAVE10');
  const result = reports.getGstReconciliation({
    orders: [{
      id: 1001,
      date: '01/01/2026',
      customer: 'Test customer',
      status: 'completed',
      items,
      coupon: 'SAVE10',
      subtotal: billed.subtotal,
      discount: billed.discount,
      tax: billed.tax,
      total: billed.total
    }]
  });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.equal(result.rows[0].invoiceTax, 27);
  assert.equal(result.rows[0].ledgerTax, 27);
  assert.equal(result.rows[0].invoiceTotal, 567);
  assert.equal(result.rows[0].ledgerTotal, 567);
  assert.equal(result.rows[0].matched, true);
});
