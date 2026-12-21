(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ArcadePhysics = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Returns a rebound only when the ball crosses the correct face of a paddle.
  function pongPaddleBounce(ball, oldX, paddleY, paddleHeight, face, side) {
    const r = ball.r || 0;
    const crossed = side === 'left'
      ? ball.vx < 0 && oldX - r >= face && ball.x - r <= face
      : ball.vx > 0 && oldX + r <= face && ball.x + r >= face;
    const overlaps = ball.y + r >= paddleY && ball.y - r <= paddleY + paddleHeight;
    if (!crossed || !overlaps) return null;

    const impact = clamp((ball.y - (paddleY + paddleHeight / 2)) / (paddleHeight / 2), -1, 1);
    const multiplier = side === 'left' ? 1.045 : 1.035;
    const speed = Math.min(660, Math.hypot(ball.vx, ball.vy) * multiplier);
    const angle = impact * 1.02;
    return {
      x: side === 'left' ? face + r : face - r,
      vx: (side === 'left' ? 1 : -1) * Math.abs(Math.cos(angle) * speed),
      vy: Math.sin(angle) * speed,
      impact
    };
  }

  // Swept 1D collision check; prevents fast projectiles skipping thin targets.
  function sweptVerticalOverlap(previousY, currentY, targetTop, targetBottom, radius = 0) {
    const segmentTop = Math.min(previousY, currentY) - radius;
    const segmentBottom = Math.max(previousY, currentY) + radius;
    return segmentBottom >= targetTop && segmentTop <= targetBottom;
  }

  function nextGridDirection(current, requested) {
    if (!requested) return null;
    if (requested.x === -current.x && requested.y === -current.y) return null;
    return { x: requested.x, y: requested.y };
  }

  // Liang–Barsky segment/axis-aligned-box test with an optional projectile radius.
  function segmentIntersectsAabb(x1, y1, x2, y2, left, top, right, bottom, radius = 0) {
    left -= radius; top -= radius; right += radius; bottom += radius;
    const dx = x2 - x1, dy = y2 - y1;
    let t0 = 0, t1 = 1;
    const p = [-dx, dx, -dy, dy];
    const q = [x1 - left, right - x1, y1 - top, bottom - y1];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) {
        if (q[i] < 0) return false;
      } else {
        const ratio = q[i] / p[i];
        if (p[i] < 0) t0 = Math.max(t0, ratio);
        else t1 = Math.min(t1, ratio);
        if (t0 > t1) return false;
      }
    }
    return true;
  }

  function fighterHitTest(attacker, defender, range, verticalRange) {
    const dx = defender.x - attacker.x;
    return Math.abs(dx) < range &&
      dx * attacker.facing > 0 &&
      Math.abs(attacker.y - defender.y) < verticalRange;
  }

  // The tail cell is free on a non-growing move because it vacates this tick.
  function snakeMoveIsSafe(head, snake, columns, rows, willGrow) {
    if (head.x < 0 || head.y < 0 || head.x >= columns || head.y >= rows) return false;
    const body = willGrow ? snake : snake.slice(0, -1);
    return !body.some(part => part.x === head.x && part.y === head.y);
  }

  // Breadth-first distances through the actual maze corridors.
  function mazeDistances(rows, startX, startY) {
    const distances = new Map();
    if (!rows.length || !rows[0] || rows[startY]?.[startX] === '#' || rows[startY]?.[startX] === undefined) {
      return distances;
    }
    const queue = [{ x: startX, y: startY, distance: 0 }];
    distances.set(startX + ',' + startY, 0);
    const directions = [{ x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 }];
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head];
      for (const direction of directions) {
        const x = current.x + direction.x;
        const y = current.y + direction.y;
        const key = x + ',' + y;
        if (y < 0 || y >= rows.length || x < 0 || x >= rows[y].length || rows[y][x] === '#' || distances.has(key)) continue;
        distances.set(key, current.distance + 1);
        queue.push({ x, y, distance: current.distance + 1 });
      }
    }
    return distances;
  }

  return {
    clamp,
    pongPaddleBounce,
    sweptVerticalOverlap,
    segmentIntersectsAabb,
    fighterHitTest,
    nextGridDirection,
    snakeMoveIsSafe,
    mazeDistances
  };
});
