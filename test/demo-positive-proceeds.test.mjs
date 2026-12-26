import test from 'node:test';
import assert from 'node:assert/strict';
import { fees } from '../lib/demo.mjs';

for (const kind of ['b2b', 'p2p']) {
  test(`${kind}: reject zero seller proceeds at the fee boundary`, () => {
    assert.throws(() => fees(100, kind, 'split'), /positive seller proceeds/);
    assert.throws(() => fees(200, kind, 'seller'), /positive seller proceeds/);
    assert.equal(fees(101, kind, 'split').sellerNet, 1);
    assert.equal(fees(201, kind, 'seller').sellerNet, 1);
    assert.equal(fees(1, kind, 'buyer').sellerNet, 1);
  });
}

test('ordinary $250 agreement retains exact amounts', () => {
  assert.deepEqual(fees(25000, 'b2b', 'split'), {
    fee: 375, buyerTotal: 25188, sellerNet: 24813,
    buyerFee: 188, sellerFee: 187
  });
});

test('all 6,000 small-amount fee configurations preserve positive seller proceeds', () => {
  let accepted = 0, rejected = 0;
  for (let cents = 1; cents <= 1000; cents++) {
    for (const kind of ['b2b', 'p2p']) {
      for (const split of ['buyer', 'seller', 'split']) {
        let quote;
        try { quote = fees(cents, kind, split); }
        catch (e) {
          assert.match(e.message, /positive seller proceeds/);
          rejected++;
          continue;
        }
        accepted++;
        assert.ok(quote.sellerNet > 0);
        assert.equal(quote.buyerTotal - quote.sellerNet, quote.fee);
        assert.equal(quote.buyerFee + quote.sellerFee, quote.fee);
      }
    }
  }
  assert.equal(accepted, 5400);
  assert.equal(rejected, 600);
});
