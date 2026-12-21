const test = require('node:test');
const assert = require('node:assert/strict');
const Physics = require('../arcade-physics.js');

test('Pong detects a front-face paddle impact and returns a bounded rebound', () => {
  const ball = { x: 49, y: 250, vx: -400, vy: 0, r: 9 };
  const hit = Physics.pongPaddleBounce(ball, 68, 200, 100, 53, 'left');
  assert.ok(hit);
  assert.equal(hit.x, 62);
  assert.ok(hit.vx > 0);
  assert.ok(Math.abs(Math.hypot(hit.vx, hit.vy) - 418) < 1);
});

test('Pong does not bounce from the back of a paddle or when vertically missed', () => {
  assert.equal(
    Physics.pongPaddleBounce({ x: 60, y: 250, vx: 400, vy: 0, r: 9 }, 40, 200, 100, 53, 'left'),
    null
  );
  assert.equal(
    Physics.pongPaddleBounce({ x: 49, y: 120, vx: -400, vy: 0, r: 9 }, 68, 200, 100, 53, 'left'),
    null
  );
});

test('Pong supports both ends and caps rebound speed at extreme impact angles', () => {
  const left = Physics.pongPaddleBounce({ x: 49, y: 205, vx: -1200, vy: 0, r: 9 }, 68, 200, 100, 53, 'left');
  assert.ok(left);
  assert.ok(left.vy < 0);
  assert.ok(Math.abs(Math.hypot(left.vx, left.vy) - 660) < 0.001);

  const right = Physics.pongPaddleBounce({ x: 920, y: 250, vx: 400, vy: 0, r: 9 }, 892, 200, 100, 907, 'right');
  assert.ok(right);
  assert.equal(right.x, 898);
  assert.ok(right.vx < 0);
});

test('Swept vertical collisions catch fast projectiles in either direction', () => {
  assert.equal(Physics.sweptVerticalOverlap(100, 20, 45, 55, 5), true);
  assert.equal(Physics.sweptVerticalOverlap(20, 100, 45, 55, 5), true);
  assert.equal(Physics.sweptVerticalOverlap(100, 80, 45, 55, 5), false);
});

test('Swept 2D collision checks moving projectiles against a moving-player relative path', () => {
  assert.equal(Physics.segmentIntersectsAabb(0, 0, 0, 100, -10, 45, 10, 55), true);
  assert.equal(Physics.segmentIntersectsAabb(-30, 50, -20, 50, -10, 45, 10, 55), false);
  assert.equal(Physics.segmentIntersectsAabb(-16, 50, -16, 50, -10, 45, 10, 55, 6), true);
});

test('Fighter hitboxes respect facing direction, attack range and vertical separation', () => {
  const player = { x: 200, y: 430, facing: 1 };
  assert.equal(Physics.fighterHitTest(player, { x: 290, y: 430 }, 108, 86), true);
  assert.equal(Physics.fighterHitTest(player, { x: 290, y: 430 }, 80, 86), false);
  assert.equal(Physics.fighterHitTest(player, { x: 150, y: 430 }, 108, 86), false);
  assert.equal(Physics.fighterHitTest(player, { x: 250, y: 340 }, 108, 86), false);
});

test('Snake rejects reverse turns and accepts perpendicular turns', () => {
  const right = { x: 1, y: 0 };
  assert.equal(Physics.nextGridDirection(right, { x: -1, y: 0 }), null);
  assert.deepEqual(Physics.nextGridDirection(right, { x: 0, y: -1 }), { x: 0, y: -1 });
  assert.equal(Physics.nextGridDirection(right, null), null);
});

test('Snake collision logic permits a vacating tail square only when not growing', () => {
  const snake = [{x:2,y:2},{x:2,y:3},{x:1,y:3},{x:1,y:2}];
  const tailSquare = {x:1,y:2};
  assert.equal(Physics.snakeMoveIsSafe(tailSquare, snake, 8, 8, false), true);
  assert.equal(Physics.snakeMoveIsSafe(tailSquare, snake, 8, 8, true), false);
  assert.equal(Physics.snakeMoveIsSafe({x:-1,y:2}, snake, 8, 8, false), false);
  assert.equal(Physics.snakeMoveIsSafe({x:2,y:3}, snake, 8, 8, false), false);
});

test('Maze BFS reaches every open tile and never traverses walls', () => {
  const rows = [
    '####################',
    '#........##........#',
    '#.##.##..##..##.##.#',
    '#..................#',
    '#.##.#.######.#.##.#',
    '#....#...##...#....#',
    '####.###.##.###.####',
    '#....#...##...#....#',
    '#.##.#.######.#.##.#',
    '#..................#',
    '#.##.##..##..##.##.#',
    '#........##........#',
    '####################'
  ];
  const openCount = rows.reduce((total, row) => total + [...row].filter(c => c !== '#').length, 0);
  const distances = Physics.mazeDistances(rows, 1, 1);
  assert.equal(distances.size, openCount);
  assert.equal(distances.get('1,1'), 0);
  assert.equal(distances.has('0,0'), false);
  assert.equal(Physics.mazeDistances(rows, 0, 0).size, 0);
});
