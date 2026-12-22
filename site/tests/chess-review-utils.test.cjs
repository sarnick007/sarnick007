const test=require('node:test');
const assert=require('node:assert/strict');
const U=require('../chess-review-utils.js');

test('UCI best moves parse normal moves, promotions and reject null moves',()=>{
  assert.deepEqual(U.parseUci('e2e4'),{from:'e2',to:'e4'});
  assert.deepEqual(U.parseUci('a7a8n'),{from:'a7',to:'a8',promotion:'n'});
  assert.equal(U.parseUci('0000'),null);
  assert.equal(U.parseUci('e2e9'),null);
});

test('UCI scores are normalized to White perspective',()=>{
  assert.equal(U.whiteCentipawns(125,'w'),125);
  assert.equal(U.whiteCentipawns(125,'b'),-125);
  assert.equal(U.whiteCentipawns(-75,'b'),75);
});

test('Centipawn loss is measured from the moving side perspective',()=>{
  assert.equal(U.centipawnLoss(80,20,'w'),60);
  assert.equal(U.centipawnLoss(-80,-20,'b'),60);
  assert.equal(U.centipawnLoss(10,35,'w'),0);
});

test('Move quality classes have increasing severity',()=>{
  assert.equal(U.classifyLoss(0),'Best');
  assert.equal(U.classifyLoss(35),'Excellent');
  assert.equal(U.classifyLoss(80),'Good');
  assert.equal(U.classifyLoss(150),'Inaccuracy');
  assert.equal(U.classifyLoss(300),'Mistake');
  assert.equal(U.classifyLoss(500),'Blunder');
});

test('Accuracy estimate handles empty games and declines with bigger errors',()=>{
  assert.equal(U.accuracyFromLosses([]),null);
  assert.equal(U.accuracyFromLosses([0,0,0]),100);
  assert.ok(U.accuracyFromLosses([100,100])<U.accuracyFromLosses([10,10]));
});

test('Evaluation conversion remains bounded and correctly oriented',()=>{
  assert.equal(U.whiteWinChance(0),50);
  assert.ok(U.whiteWinChance(400)>50);
  assert.ok(U.whiteWinChance(-400)<50);
  assert.ok(U.whiteWinChance(99999)<100);
  assert.equal(U.formatEvaluation(25,null),'+0.3');
  assert.equal(U.formatEvaluation(-125,null),'-1.3');
  assert.equal(U.formatEvaluation(0,3),'M3');
  assert.equal(U.formatEvaluation(0,-2),'-M2');
});
