(() => {
  'use strict';
  const Physics = window.ArcadePhysics;
  if (!Physics) throw new Error('Arcade physics helpers did not load.');

  const canvas = document.getElementById('screen');
  const ctx = canvas.getContext('2d');
  const menuView = document.getElementById('menu-view');
  const gameView = document.getElementById('game-view');
  const overlay = document.getElementById('game-overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayCopy = document.getElementById('overlay-copy');
  const overlayStart = document.getElementById('overlay-start');
  const activeTitle = document.getElementById('active-title');
  const activeSubtitle = document.getElementById('active-subtitle');
  const controlHint = document.getElementById('control-hint');
  const scoreEl = document.getElementById('score');
  const extraScore = document.getElementById('extra-score');
  const pauseButton = document.getElementById('pause-game');
  const soundButton = document.getElementById('sound-game');
  const touchpad = document.getElementById('touchpad');
  const actionPad = document.getElementById('action-pad');
  const chessView = document.getElementById('chess-view');
  const chessModeScreen = document.getElementById('chess-mode-screen');
  const chessGameScreen = document.getElementById('chess-game-screen');
  const chessBoardEl = document.getElementById('chess-board');
  const chessStatusEl = document.getElementById('chess-status');
  const chessSideStatusEl = document.getElementById('chess-side-status');
  const chessMovesEl = document.getElementById('chess-moves');
  const chessMoveCountEl = document.getElementById('chess-move-count');
  const chessPassOverlay = document.getElementById('chess-pass-overlay');
  const chessPromotion = document.getElementById('chess-promotion');
  const chessGameOver = document.getElementById('chess-game-over');
  const chessGameOverTitle = document.getElementById('chess-result-title');
  const chessGameOverCopy = document.getElementById('chess-result-copy');

  const W = canvas.width;
  const H = canvas.height;
  const keys = new Set();
  const keyMap = {
    ArrowUp:'up', KeyW:'up', ArrowDown:'down', KeyS:'down',
    ArrowLeft:'left', KeyA:'left', ArrowRight:'right', KeyD:'right',
    Space:'fire', KeyJ:'punch', KeyK:'kick', KeyL:'block',
    KeyX:'fire', KeyZ:'punch', KeyC:'kick', ShiftLeft:'block'
  };
  const games = {
    maze:{title:'Maze Munch',subtitle:'MAZE CHASE · 1 PLAYER',hint:'Arrow keys / WASD or the touch pad. Collect every orb and avoid the sentinels.'},
    pong:{title:'Pong',subtitle:'CLASSIC · PLAYER VS CPU',hint:'W / S or ↑ / ↓ to move your paddle. First to 7 points wins.'},
    space:{title:'Space Defender',subtitle:'ALIEN SHOOTER · 1 PLAYER',hint:'A / D or ← / → to move. Hold Space or FIRE to shoot.'},
    fighter:{title:'Shadow Duel',subtitle:'ARCADE FIGHTER · PLAYER VS CPU',hint:'A / D to move · W to jump · J punch · K kick · L block.'},
    snake:{title:'Snake Lab',subtitle:'ARCADE CLASSIC · HIGH SCORE',hint:'Arrow keys / WASD or the touch pad. Eat the energy cells and avoid your tail.'}
  };
  let current = null;
  let state = null;
  let running = false;
  let lastFrame = 0;
  let accumulator = 0;
  let soundOn = false;
  let audioContext = null;
  let highScores = {};
  try { highScores = JSON.parse(localStorage.getItem('sarnick-arcade-scores') || '{}'); } catch (_) { highScores = {}; }

  // Chess rules and legal move generation are provided by the pinned chess.js engine.
  let ChessEngine = null;
  let chessGame = null;
  let chessMode = null;
  let chessSelected = null;
  let chessPendingPromotion = null;
  let chessLastMove = null;
  let chessFlipped = false;
  let chessThinking = false;
  let chessPassColor = null;
  let chessAiTimer = null;
  let chessJob = 0;
  let chessEngineReady = null;
  let stockfishWorker = null, stockfishReadyPromise = null, stockfishReadyResolve = null, stockfishReadyReject = null;
  let stockfishActiveSearch = null, stockfishQueue = Promise.resolve();
  let chessResignation = null, chessReviewData = null, chessReviewRunId = 0, chessReviewCancelled = false;
  let chessSoundOn = true, chessAudioContext = null, chessEvaluationCp = 0, chessEvaluationMate = null;
  function loadChessEngine() {
    if (!chessEngineReady) {
      chessEngineReady = (async () => {
        const cdns = [
          'https://cdn.jsdelivr.net/npm/chess.js@1.4.0/+esm',
          'https://esm.sh/chess.js@1.4.0?bundle'
        ];
        let lastError = null;
        for (const url of cdns) {
          try {
            const module = await import(url);
            if (typeof module.Chess !== 'function') throw new Error('Chess constructor missing from ' + url);
            ChessEngine = module.Chess;
            return ChessEngine;
          } catch (error) {
            lastError = error;
            console.warn('Chess engine source unavailable:', url, error);
          }
        }
        chessEngineReady = null;
        throw lastError || new Error('No chess engine source could be loaded.');
      })();
    }
    return chessEngineReady;
  }

  function setScore(value, suffix) {
    scoreEl.textContent = String(Math.max(0, Math.floor(value || 0)));
    extraScore.textContent = suffix || '';
    if (current && Number(value) > Number(highScores[current] || 0)) {
      highScores[current] = Math.floor(value);
      try { localStorage.setItem('sarnick-arcade-scores', JSON.stringify(highScores)); } catch (_) {}
    }
  }

  function beep(freq = 440, duration = .07, type = 'sine') {
    if (!soundOn) return;
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.value = freq;
      gain.gain.setValueAtTime(.055, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (_) {}
  }

  function showOverlay(title, copy, button = 'START GAME') {
    overlayTitle.textContent = title;
    overlayCopy.textContent = copy;
    overlayStart.textContent = button;
    overlay.hidden = false;
  }

  function hideOverlay() { overlay.hidden = true; }

  function setMenu() {
    running = false;
    current = null;
    keys.clear();
    if (chessAiTimer) clearTimeout(chessAiTimer);
    chessJob++;
    gameView.classList.remove('active');
    chessView.classList.remove('active');
    menuView.classList.remove('hidden');
    window.scrollTo({top:0,behavior:'smooth'});
  }

  function openGame(id) {
    if (id === 'chess') {
      running = false;
      current = null;
      keys.clear();
      if (chessAiTimer) clearTimeout(chessAiTimer);
      chessJob++;
      menuView.classList.add('hidden');
      gameView.classList.remove('active');
      chessView.classList.add('active');
      showChessModeScreen();
      window.scrollTo({top:0,behavior:'smooth'});
      return;
    }
    if (!games[id]) return;
    if (chessAiTimer) clearTimeout(chessAiTimer);
    chessJob++;
    chessThinking = false;
    chessPassColor = null;
    chessPassOverlay.hidden = true;
    chessView.classList.remove('active');
    current = id;
    keys.clear();
    menuView.classList.add('hidden');
    gameView.classList.add('active');
    activeTitle.textContent = games[id].title;
    activeSubtitle.textContent = games[id].subtitle;
    controlHint.textContent = games[id].hint;
    // Keep directional/touch controls available for every game on phones and tablets.
    touchpad.classList.add('show-touch');
    actionPad.hidden = !(id === 'fighter' || id === 'space');
    actionPad.querySelectorAll('[data-key]').forEach(button => {
      const key = button.dataset.key;
      button.hidden = id === 'space' ? key !== 'fire' : !['jump','punch','kick','block'].includes(key);
    });
    setupGame();
    window.scrollTo({top:0,behavior:'smooth'});
  }

  function beginGame() {
    if (!state) return;
    running = true;
    hideOverlay();
    pauseButton.textContent = 'Ⅱ PAUSE';
    lastFrame = 0;
    accumulator = 0;
  }

  function pauseGame() {
    if (!state) return;
    if (state.over) {
      setupGame();
      beginGame();
      return;
    }
    if (running) {
      running = false;
      pauseButton.textContent = '▶ RESUME';
      showOverlay('Paused', 'Your run is safe. Jump back in whenever you are ready.', 'RESUME');
    } else if (!state.over) {
      beginGame();
    }
  }

  function finishGame(title, copy) {
    if (state && state.over) return;
    running = false;
    state.over = true;
    pauseButton.textContent = '↻ PLAY AGAIN';
    beep(175,.22,'triangle');
    showOverlay(title, copy, 'PLAY AGAIN');
  }

  function setupGame() {
    running = false;
    pauseButton.textContent = 'Ⅱ PAUSE';
    state = {over:false};
    keys.clear();
    setScore(0, '');
    if (current === 'maze') initMaze();
    if (current === 'pong') initPong();
    if (current === 'space') initSpace();
    if (current === 'fighter') initFighter();
    if (current === 'snake') initSnake();
    drawGame();
    const instructions = {
      maze:'Guide your explorer through the maze. Collect every orb and stay clear of the sentinels.',
      pong:'Move your paddle with W / S or the arrow keys. Return the ball past the CPU paddle.',
      space:'Move left and right, then hold Space or FIRE. Clear the formation before it reaches you.',
      fighter:'Move with A / D, jump with W, punch with J, kick with K, and hold L to block.',
      snake:'Use the arrows or WASD to steer. Eat the glowing energy cell and do not collide with yourself.'
    };
    showOverlay('Ready, player one?', instructions[current], 'START GAME');
  }

  // ---------- Shared drawing helpers ----------
  function clear(bg = '#07101e') {
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,W,H);
    ctx.strokeStyle = 'rgba(123,166,220,.055)';
    ctx.lineWidth = 1;
    for (let x=0;x<W;x+=32) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,H); ctx.stroke(); }
    for (let y=0;y<H;y+=32) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke(); }
  }
  function rounded(x,y,w,h,r,color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x,y,w,h,r);
    ctx.fill();
  }
  function text(str,x,y,size=16,color='#dff6ff',align='center') {
    ctx.fillStyle = color;
    ctx.font = '800 ' + size + 'px ui-monospace, SFMono-Regular, Consolas, monospace';
    ctx.textAlign = align;
    ctx.fillText(str,x,y);
  }
  function drawGame() {
    if (!current || !state) return;
    if (current === 'maze') drawMaze();
    if (current === 'pong') drawPong();
    if (current === 'space') drawSpace();
    if (current === 'fighter') drawFighter();
    if (current === 'snake') drawSnake();
  }

  // ---------- Maze Munch: original maze-chase game ----------
  const mazeRows = [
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
  const mt = 34, mx = 140, my = 48;
  function initMaze() {
    const dots = new Set();
    mazeRows.forEach((row,y)=>row.split('').forEach((ch,x)=>{if(ch!== '#') dots.add(x+','+y);}));
    state.player = {x:1,y:1,dir:'right'};
    state.ghosts = [
      {x:18,y:1,color:'#ff6c9f',step:0},
      {x:18,y:11,color:'#70d6ff',step:1},
      {x:1,y:11,color:'#c6a3ff',step:2}
    ];
    state.dots = dots;
    state.mazeAcc = 0;
    state.ghostAcc = 0;
    state.lives = 3;
    state.score = 0;
    state.level = 1;
    setScore(0,' · LIVES 3');
  }
  function mazeOpen(x,y) {
    return y>=0 && y<mazeRows.length && x>=0 && x<mazeRows[0].length && mazeRows[y][x] !== '#';
  }
  function directionFromKeys() {
    if(keys.has('up'))return {x:0,y:-1,name:'up'};
    if(keys.has('down'))return {x:0,y:1,name:'down'};
    if(keys.has('left'))return {x:-1,y:0,name:'left'};
    if(keys.has('right'))return {x:1,y:0,name:'right'};
    return null;
  }
  const mazeDirections={up:{x:0,y:-1,name:'up'},down:{x:0,y:1,name:'down'},left:{x:-1,y:0,name:'left'},right:{x:1,y:0,name:'right'}};
  function queueGameDirection(name) {
    if(!mazeDirections[name])return;
    if(current==='maze'&&state?.player){state.player.queuedDir=name;return;}
    if(current==='snake'&&state?.snake&&!state.nextDir){
      const next=Physics.nextGridDirection(state.dir,mazeDirections[name]);
      if(next)state.nextDir=next;
    }
  }
  function resetMazeActors() {
    state.player={x:1,y:1,dir:'right',queuedDir:null};
    state.ghosts.forEach((g,i)=>{g.x=i===2?1:18;g.y=i===0?1:11;});
  }
  function resolveMazeCollision() {
    if(!state.ghosts.some(g=>g.x===state.player.x&&g.y===state.player.y))return false;
    state.lives--;
    beep(150,.2,'sawtooth');
    if(state.lives<=0){
      finishGame('Caught in the maze','The sentinels got you. Final score: '+state.score+'.');
    }else{
      resetMazeActors();
      setScore(state.score,' · LIVES '+state.lives);
    }
    return true;
  }
  function mazeStep() {
    const queued=state.player.queuedDir?mazeDirections[state.player.queuedDir]:null;
    const dir=queued||directionFromKeys();
    if(dir&&mazeOpen(state.player.x+dir.x,state.player.y+dir.y)){
      state.player.x+=dir.x;state.player.y+=dir.y;state.player.dir=dir.name;
      if(queued)state.player.queuedDir=null;
    }
    if(resolveMazeCollision())return;
    const key=state.player.x+','+state.player.y;
    if(state.dots.has(key)){
      state.dots.delete(key);state.score+=10;setScore(state.score,' · LIVES '+state.lives);beep(700,.035,'square');
      if(!state.dots.size)finishGame('Maze cleared!','All energy orbs collected. Final score: '+state.score+'.');
    }
  }
  function mazeDistancesFromTarget() {
    return Physics.mazeDistances(mazeRows,state.player.x,state.player.y);
  }
  function moveGhost(ghost,distances) {
    const options=[{x:0,y:-1},{x:0,y:1},{x:-1,y:0},{x:1,y:0}]
      .filter(d=>mazeOpen(ghost.x+d.x,ghost.y+d.y));
    if(!options.length)return;
    options.sort((a,b)=>(distances.get((ghost.x+a.x)+','+(ghost.y+a.y))??999)-(distances.get((ghost.x+b.x)+','+(ghost.y+b.y))??999));
    const best=distances.get((ghost.x+options[0].x)+','+(ghost.y+options[0].y))??999;
    const candidates=options.filter(d=>(distances.get((ghost.x+d.x)+','+(ghost.y+d.y))??999)===best);
    const chosen=candidates[Math.floor(Math.random()*candidates.length)]||options[0];
    ghost.x+=chosen.x;ghost.y+=chosen.y;
  }
  function updateMaze(dt) {
    state.mazeAcc+=dt;state.ghostAcc+=dt;
    while(state.mazeAcc>=140){state.mazeAcc-=140;mazeStep();if(state.over)return;}
    while(state.ghostAcc>=330){
      state.ghostAcc-=330;
      const distances=mazeDistancesFromTarget();
      state.ghosts.forEach(g=>moveGhost(g,distances));
      if(resolveMazeCollision()||state.over)return;
    }
  }
  function drawMaze() {
    clear('#080d1b');
    const tile=mt;
    mazeRows.forEach((row,y)=>row.split('').forEach((ch,x)=>{
      const px=mx+x*tile, py=my+y*tile;
      if(ch==='#') {
        rounded(px+1,py+1,tile-2,tile-2,6,'#152c55');
        ctx.strokeStyle='rgba(77,184,255,.35)';ctx.lineWidth=1;ctx.strokeRect(px+4,py+4,tile-8,tile-8);
      } else if(state.dots.has(x+','+y)) {
        ctx.beginPath();ctx.arc(px+tile/2,py+tile/2,3.2,0,Math.PI*2);ctx.fillStyle='#f8e7aa';ctx.fill();
      }
    }));
    state.ghosts.forEach(g=>{
      const gx=mx+g.x*tile+tile/2, gy=my+g.y*tile+tile/2;
      ctx.fillStyle=g.color;ctx.beginPath();ctx.arc(gx,gy-2,11,Math.PI,0);ctx.lineTo(gx+11,gy+9);ctx.lineTo(gx+5,gy+5);ctx.lineTo(gx,gy+9);ctx.lineTo(gx-5,gy+5);ctx.lineTo(gx-11,gy+9);ctx.closePath();ctx.fill();
      ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(gx-4,gy-2,3,0,Math.PI*2);ctx.arc(gx+4,gy-2,3,0,Math.PI*2);ctx.fill();
      ctx.fillStyle='#14223a';ctx.beginPath();ctx.arc(gx-3,gy-2,1.4,0,Math.PI*2);ctx.arc(gx+5,gy-2,1.4,0,Math.PI*2);ctx.fill();
    });
    const p=state.player, px=mx+p.x*tile+tile/2, py=my+p.y*tile+tile/2;
    ctx.save();ctx.shadowColor='#ffdd50';ctx.shadowBlur=18;ctx.fillStyle='#ffe45c';ctx.beginPath();ctx.arc(px,py,12,0,Math.PI*2);ctx.fill();ctx.restore();
    const mouth=.28+Math.abs(Math.sin(performance.now()/95))*.25;
    const angles={right:0,left:Math.PI,up:-Math.PI/2,down:Math.PI/2}[p.dir]||0;
    ctx.fillStyle='#080d1b';ctx.beginPath();ctx.moveTo(px,py);ctx.arc(px,py,13,angles-mouth,angles+mouth);ctx.closePath();ctx.fill();
    text('ENERGY ORBS: '+state.dots.size, W/2, 518, 13, '#8fa9cc');
  }

  // ---------- Pong ----------
  function initPong() {
    state.p1=0;state.p2=0;state.leftY=H/2-54;state.rightY=H/2-54;
    state.ball={x:W/2,y:H/2,vx:380,vy:220,r:9};state.leftH=108;state.rightH=108;state.over=false;
    setScore(0,' · CPU 0');
  }
  function updatePong(dt) {
    const limit=H-state.leftH-12;
    if(keys.has('up'))state.leftY-=430*dt;
    if(keys.has('down'))state.leftY+=430*dt;
    state.leftY=Math.max(12,Math.min(limit,state.leftY));
    const target=state.ball.y-state.rightH/2;
    const cpuSpeed=300;
    state.rightY+=Math.sign(target-state.rightY)*Math.min(Math.abs(target-state.rightY),cpuSpeed*dt);
    state.rightY=Math.max(12,Math.min(H-state.rightH-12,state.rightY));

    const b=state.ball,oldX=b.x;
    b.x+=b.vx*dt;b.y+=b.vy*dt;
    if(b.y-b.r<12){b.y=12+b.r;b.vy=Math.abs(b.vy);beep(270,.025);}
    else if(b.y+b.r>H-12){b.y=H-12-b.r;b.vy=-Math.abs(b.vy);beep(270,.025);}

    const leftFace=53,rightFace=W-53;
    const leftBounce=Physics.pongPaddleBounce(b,oldX,state.leftY,state.leftH,leftFace,'left');
    if(leftBounce){Object.assign(b,leftBounce);beep(420,.04);}
    const rightBounce=Physics.pongPaddleBounce(b,oldX,state.rightY,state.rightH,rightFace,'right');
    if(rightBounce){Object.assign(b,rightBounce);beep(420,.04);}
    if(b.x+b.r<0){state.p2++;setScore(state.p1,' · CPU '+state.p2);servePong(-1);}
    else if(b.x-b.r>W){state.p1++;setScore(state.p1,' · CPU '+state.p2);servePong(1);}
    if(state.p1>=7||state.p2>=7)finishGame(state.p1>state.p2?'You win!':'CPU wins','Final score: '+state.p1+' — '+state.p2+'.');
  }
  function servePong(direction) {
    state.ball={x:W/2,y:H/2,vx:direction*380,vy:(Math.random()-.5)*240,r:9};
  }
  function drawPong() {
    clear('#07101c');
    ctx.setLineDash([12,14]);ctx.strokeStyle='rgba(180,214,244,.3)';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(W/2,15);ctx.lineTo(W/2,H-15);ctx.stroke();ctx.setLineDash([]);
    rounded(35,state.leftY,18,state.leftH,8,'#42e8ff');rounded(W-53,state.rightY,18,state.rightH,8,'#b18cff');
    ctx.save();ctx.shadowColor='#fff';ctx.shadowBlur=18;ctx.beginPath();ctx.arc(state.ball.x,state.ball.y,state.ball.r,0,Math.PI*2);ctx.fillStyle='#f4fbff';ctx.fill();ctx.restore();
    text(String(state.p1),W*.25,75,42,'#dffaff');text(String(state.p2),W*.75,75,42,'#e8ddff');
    text('FIRST TO 7',W/2,H-23,12,'#7891b5');
  }

  // ---------- Space Defender ----------
  function spawnWave() {
    state.enemies=[];
    for(let row=0;row<4;row++)for(let col=0;col<9;col++)state.enemies.push({x:250+col*58,y:94+row*49,row,col,alive:true});
    state.enemyDir=1;state.enemyDrop=0;state.bullets=[];state.enemyShots=[];state.fireClock=0;state.wave++;
  }
  function initSpace() {
    state.shipX=W/2;state.prevShipX=state.shipX;state.bullets=[];state.enemyShots=[];state.fireClock=0;state.enemyFire=0;state.score=0;state.lives=3;state.wave=0;
    spawnWave();state.wave=1;setScore(0,' · LIVES 3');
  }
  function updateSpace(dt) {
    state.prevShipX=state.shipX;
    if(keys.has('left'))state.shipX-=440*dt;
    if(keys.has('right'))state.shipX+=440*dt;
    state.shipX=Math.max(35,Math.min(W-35,state.shipX));
    state.fireClock-=dt;
    if(keys.has('fire')&&state.fireClock<=0){state.bullets.push({x:state.shipX,y:468,prevY:468,vy:-560});state.fireClock=.23;beep(640,.025,'square');}
    state.bullets.forEach(b=>{b.prevY=b.y;b.y+=b.vy*dt;});
    state.bullets=state.bullets.filter(b=>b.y>20);

    const pace=34+state.wave*8,alive=state.enemies.filter(e=>e.alive);
    if(alive.length){
      const minX=Math.min(...alive.map(e=>e.x)),maxX=Math.max(...alive.map(e=>e.x));
      const dx=state.enemyDir*pace*dt;
      if(maxX+dx>W-42||minX+dx<42){
        state.enemyDir*=-1;
        state.enemies.forEach(e=>{if(e.alive)e.y+=14;});
      }else state.enemies.forEach(e=>{if(e.alive)e.x+=dx;});
    }

    state.enemyFire-=dt;
    if(state.enemyFire<=0&&alive.length){
      const shooter=alive[Math.floor(Math.random()*alive.length)];
      state.enemyShots.push({x:shooter.x,y:shooter.y+12,prevY:shooter.y+12,vy:260+state.wave*20});
      state.enemyFire=.85;
    }
    state.enemyShots.forEach(b=>{b.prevY=b.y;b.y+=b.vy*dt;});
    state.enemyShots=state.enemyShots.filter(b=>b.y<H+20);

    state.bullets.forEach(b=>{
      const hit=state.enemies.find(e=>e.alive&&Math.abs(e.x-b.x)<20&&Physics.sweptVerticalOverlap(b.prevY,b.y,e.y-12,e.y+12,8));
      if(hit){hit.alive=false;b.y=-30;state.score+=10;setScore(state.score,' · WAVE '+state.wave);beep(230,.05,'triangle');}
    });
    state.enemyShots.forEach(b=>{
      const hit=Physics.segmentIntersectsAabb(
        b.x-state.prevShipX,b.prevY,b.x-state.shipX,b.y,-25,458,25,500,5
      );
      if(hit){b.y=H+30;state.lives--;setScore(state.score,' · LIVES '+state.lives);beep(120,.16,'sawtooth');}
    });
    if(state.enemies.some(e=>e.alive&&e.y>440)){
      finishGame('Defence breached','The formation reached your line. Final score: '+state.score+'.');
      return;
    }
    if(state.lives<=0){
      finishGame('Ship destroyed','You defended for '+state.wave+' wave(s). Final score: '+state.score+'.');
      return;
    }
    if(state.enemies.every(e=>!e.alive)){
      state.wave++;
      state.enemies=[];
      for(let row=0;row<4;row++)for(let col=0;col<9;col++)state.enemies.push({x:250+col*58,y:90+row*47,row,col,alive:true});
      state.enemyDir=state.wave%2?1:-1;state.enemyFire=.5;
    }
  }
  function drawSpace() {
    clear('#050b19');
    for(let i=0;i<70;i++){const x=(i*137)%W,y=(i*83)%H;ctx.fillStyle='rgba(197,225,255,'+(.15+(i%4)*.1)+')';ctx.fillRect(x,y,2,2);}
    state.enemies.forEach(e=>{if(!e.alive)return;const c=e.row===0?'#b99cff':e.row===1?'#69e5ff':e.row===2?'#79eabf':'#ffe178';ctx.fillStyle=c;ctx.fillRect(e.x-15,e.y-9,30,18);ctx.fillRect(e.x-20,e.y-3,7,10);ctx.fillRect(e.x+13,e.y-3,7,10);ctx.fillStyle='#10182b';ctx.fillRect(e.x-8,e.y-3,4,5);ctx.fillRect(e.x+5,e.y-3,4,5);});
    ctx.save();ctx.shadowColor='#42e8ff';ctx.shadowBlur=18;ctx.fillStyle='#42e8ff';ctx.beginPath();ctx.moveTo(state.shipX,463);ctx.lineTo(state.shipX-21,498);ctx.lineTo(state.shipX+21,498);ctx.closePath();ctx.fill();ctx.restore();
    ctx.fillStyle='#fff';state.bullets.forEach(b=>ctx.fillRect(b.x-2,b.y-8,4,13));ctx.fillStyle='#ff77cb';state.enemyShots.forEach(b=>ctx.fillRect(b.x-3,b.y-5,6,14));
    text('WAVE '+state.wave, W/2, 30, 14, '#9eb7d8');
  }

  // ---------- Shadow Duel: original, lightweight fighting game ----------
  function makeFighter(x,color,accent) { return {x,y:430,vy:0,hp:100,color,accent,action:'idle',actionTime:0,cooldown:0,blocking:false,blockTimer:0,facing:x<480?1:-1}; }
  function initFighter() {
    state.player=makeFighter(245,'#45dff5','#d9fcff');state.cpu=makeFighter(715,'#b28bff','#f3dfff');
    state.playerFacing=1;state.cpuFacing=-1;state.roundTime=0;state.aiClock=1.1;state.score=0;
    setScore(0,' · RIVAL 100%');
  }
  function fighterAttack(attacker,defender,type) {
    if(attacker.cooldown>0)return;
    const range=type==='kick'?132:108;
    attacker.action=type;attacker.actionTime=.28;attacker.cooldown=type==='kick'?.68:.46;
    if(Physics.fighterHitTest(attacker,defender,range,86)){
      const damage=defender.blocking?(type==='kick'?3:2):(type==='kick'?13:8);
      defender.hp=Math.max(0,defender.hp-damage);
      beep(defender.blocking?260:110,.08,defender.blocking?'triangle':'sawtooth');
      state.score+=defender.blocking?1:damage;
      setScore(state.score,' · RIVAL '+Math.ceil(state.cpu.hp)+'%');
      defender.x=Math.max(75,Math.min(885,defender.x+(attacker.x<defender.x?20:-20)));
    }else beep(340,.035);
  }
  function updateFighter(dt) {
    const p=state.player,c=state.cpu;
    p.cooldown=Math.max(0,p.cooldown-dt);c.cooldown=Math.max(0,c.cooldown-dt);
    p.actionTime=Math.max(0,p.actionTime-dt);c.actionTime=Math.max(0,c.actionTime-dt);
    if(p.actionTime===0&&p.action!=='idle')p.action='idle';
    if(c.actionTime===0&&c.action!=='idle')c.action='idle';
    p.blocking=keys.has('block');
    if(keys.has('left'))p.x-=250*dt;
    if(keys.has('right'))p.x+=250*dt;
    p.x=Math.max(75,Math.min(885,p.x));
    if((keys.has('up')||keys.has('jump'))&&p.y>=430)p.vy=-470;
    const dx=c.x-p.x;
    p.facing=dx>=0?1:-1;c.facing=-p.facing;
    if(Math.abs(dx)<62)p.x=Math.max(75,Math.min(885,c.x-p.facing*62));
    if(keys.has('punch'))fighterAttack(p,c,'punch');
    if(keys.has('kick'))fighterAttack(p,c,'kick');
    p.vy+=1100*dt;p.y+=p.vy*dt;
    if(p.y>430){p.y=430;p.vy=0;}

    const distance=Math.abs(c.x-p.x);
    state.aiClock-=dt;
    c.blockTimer=Math.max(0,c.blockTimer-dt);
    if(c.blockTimer<=0){
      c.blocking=distance<145&&Math.random()<.34;
      c.blockTimer=.42+Math.random()*.28;
    }
    if(distance>112)c.x+=Math.sign(p.x-c.x)*Math.min(150*dt,distance-112);
    c.x=Math.max(75,Math.min(885,c.x));
    c.facing=p.x>=c.x?1:-1;
    if(state.aiClock<=0&&distance<155){
      fighterAttack(c,p,Math.random()<.5?'kick':'punch');
      state.aiClock=.62+Math.random()*.48;
    }else if(state.aiClock<=0)state.aiClock=.18;
    if(c.hp<=0)finishGame('Victory!','You won the duel. Final score: '+state.score+'.');
    else if(p.hp<=0)finishGame('Knockout','The rival took the round. Try a different combination of moves.');
  }
  function drawFighterPerson(f,face,label) {
    const x=f.x,y=f.y-(f.y<430?8:0);
    ctx.save();ctx.translate(x,y);ctx.scale(face,1);
    ctx.strokeStyle=f.color;ctx.lineWidth=13;ctx.lineCap='round';ctx.lineJoin='round';
    ctx.shadowColor=f.color;ctx.shadowBlur=12;
    ctx.beginPath();ctx.arc(0,-89,18,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-70);ctx.lineTo(0,-27);ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-61);ctx.lineTo(27,-48);ctx.lineTo(42,-60);ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-61);ctx.lineTo(-23,-46);ctx.lineTo(-40,-55);ctx.stroke();
    if(f.action==='punch'){ctx.beginPath();ctx.moveTo(0,-61);ctx.lineTo(34,-55);ctx.lineTo(64,-58);ctx.stroke();}
    if(f.action==='kick'){ctx.beginPath();ctx.moveTo(0,-27);ctx.lineTo(25,-12);ctx.lineTo(59,-17);ctx.stroke();}
    if(f.blocking){ctx.beginPath();ctx.moveTo(0,-61);ctx.lineTo(18,-80);ctx.lineTo(31,-59);ctx.stroke();}
    ctx.beginPath();ctx.moveTo(0,-27);ctx.lineTo(-17,0);ctx.moveTo(0,-27);ctx.lineTo(20,0);ctx.stroke();
    ctx.restore();
    text(label,x,42,12,'#a9bad3');
  }
  function drawFighter() {
    clear('#100b1c');
    const grd=ctx.createLinearGradient(0,300,0,H);grd.addColorStop(0,'rgba(85,58,133,.05)');grd.addColorStop(1,'rgba(16,11,28,.95)');ctx.fillStyle=grd;ctx.fillRect(0,280,W,260);
    ctx.strokeStyle='rgba(201,174,255,.18)';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,444);ctx.lineTo(W,444);ctx.stroke();
    for(let x=40;x<W;x+=80){ctx.strokeStyle='rgba(151,122,214,.07)';ctx.beginPath();ctx.moveTo(x,444);ctx.lineTo(x-35,H);ctx.stroke();}
    rounded(70,55,340,17,8,'#392b53');rounded(70,55,340*state.player.hp/100,17,8,'#42e8ff');
    rounded(550,55,340,17,8,'#392b53');rounded(550+340*(1-state.cpu.hp/100),55,340*state.cpu.hp/100,17,8,'#ba8aff');
    text('PLAYER 1',70,42,12,'#a7eefa','left');text('RIVAL',890,42,12,'#d9c4ff','right');
    drawFighterPerson(state.player,state.player.facing,'YOU');drawFighterPerson(state.cpu,state.cpu.facing,'CPU');
    text('SHADOW DUEL',W/2,510,15,'#a995cb');
  }

  // ---------- Snake Lab ----------
  function initSnake() {
    state.cols=30;state.rows=16;state.cell=26;state.sx=90;state.sy=62;
    state.snake=[{x:14,y:8},{x:13,y:8},{x:12,y:8}];state.dir={x:1,y:0};state.food=spawnSnakeFood();
    state.snakeAcc=0;state.score=0;state.over=false;setScore(0,' · BEST '+(highScores.snake||0));
  }
  function spawnSnakeFood() {
    const free=[];
    for(let y=0;y<state.rows;y++)for(let x=0;x<state.cols;x++)
      if(!state.snake.some(p=>p.x===x&&p.y===y))free.push({x,y});
    return free.length?free[Math.floor(Math.random()*free.length)]:null;
  }
  function updateSnake(dt) {
    state.snakeAcc+=dt;
    while(state.snakeAcc>=.105){
      state.snakeAcc-=.105;
      if(state.nextDir){state.dir=state.nextDir;state.nextDir=null;}
      const head={x:state.snake[0].x+state.dir.x,y:state.snake[0].y+state.dir.y};
      const eating=head.x===state.food.x&&head.y===state.food.y;
      if(!Physics.snakeMoveIsSafe(head,state.snake,state.cols,state.rows,eating)){
        finishGame('Snake crashed', 'Final score: '+state.score+'. Best: '+(highScores.snake||0)+'.');return;
      }
      state.snake.unshift(head);
      if(eating){
        state.score+=10;setScore(state.score,' · BEST '+Math.max(highScores.snake||0,state.score));
        state.food=spawnSnakeFood();beep(720,.04,'square');
        if(!state.food){finishGame('Grid completed!','You filled every square. Final score: '+state.score+'.');return;}
      }
      else state.snake.pop();
    }
  }
  function drawSnake() {
    clear('#07111d');
    const c=state.cell,ox=state.sx,oy=state.sy;
    for(let y=0;y<state.rows;y++)for(let x=0;x<state.cols;x++){ctx.strokeStyle='rgba(112,160,205,.06)';ctx.strokeRect(ox+x*c,oy+y*c,c,c);}
    if(state.food){ctx.save();ctx.shadowColor='#ff69c8';ctx.shadowBlur=17;rounded(ox+state.food.x*c+5,oy+state.food.y*c+5,c-10,c-10,7,'#ff69c8');ctx.restore();}
    state.snake.forEach((p,i)=>rounded(ox+p.x*c+2,oy+p.y*c+2,c-4,c-4,6,i===0?'#b8fbff':'#42cfe8'));
    text('ENERGY CELLS',W/2,515,12,'#87a0c4');
  }

  function update(dt) {
    if(!running||!state||state.over)return;
    if(current==='maze')updateMaze(dt);
    if(current==='pong')updatePong(dt);
    if(current==='space')updateSpace(dt);
    if(current==='fighter')updateFighter(dt);
    if(current==='snake')updateSnake(dt);
  }
  function frame(now) {
    const dt=lastFrame?Math.min((now-lastFrame)/1000,.05):0;
    lastFrame=now;
    update(dt);
    if(current)drawGame();
    requestAnimationFrame(frame);
  }


  // ---------- Chess Arena ----------
  const ChessReviewUtils = window.ChessReviewUtils;
  const chessPieceNames = {p:'pawn',r:'rook',n:'knight',b:'bishop',q:'queen',k:'king'};
  function makeChessPieceIcon(color,type,extraClass='') {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('aria-hidden','true');
    svg.classList.add('chess-piece-svg');if(extraClass)svg.classList.add(extraClass);
    const use=document.createElementNS('http://www.w3.org/2000/svg','use');
    use.setAttribute('href','chess-pieces.svg#'+(color==='w'?'white-':'black-')+(chessPieceNames[type]||'pawn'));
    svg.appendChild(use);return svg;
  }

  function showChessModeScreen() {
    chessJob++;
    if(stockfishWorker)stockfishWorker.postMessage('stop');
    chessModeScreen.hidden=false; chessGameScreen.hidden=true; chessPromotion.hidden=true;
    chessPassOverlay.hidden=true; chessGameOver.hidden=true; chessThinking=false;
    document.getElementById('chess-review-screen').hidden=true;chessGameScreen.classList.remove('reviewing');
    chessSelected=null;chessPendingPromotion=null;chessMode=null;chessResignation=null;chessReviewData=null;
    chessStatusEl.textContent='Choose your opponent';
    chessSideStatusEl.textContent='Select computer or local two-player mode.';
  }

  async function startChess(mode) {
    const requestId=++chessJob;
    if(chessAiTimer)clearTimeout(chessAiTimer);
    chessMode=mode; chessModeScreen.hidden=true; chessGameScreen.hidden=false; chessGameOver.hidden=true;
    chessStatusEl.textContent='Loading chess rules…'; chessSideStatusEl.textContent='Preparing the board.';
    document.getElementById('chess-mode-label').textContent=mode==='cpu'?'VS COMPUTER · YOU ARE WHITE':'LOCAL PASS & PLAY · TWO PLAYERS';
    document.getElementById('chess-white-label').textContent=mode==='cpu'?'White · You':'White · Player 1';
    document.getElementById('chess-black-label').textContent=mode==='cpu'?'Black · Computer':'Black · Player 2';
    document.getElementById('chess-white-avatar').textContent=mode==='cpu'?'YOU':'P1';
    document.getElementById('chess-black-avatar').textContent=mode==='cpu'?'CPU':'P2';
    document.getElementById('chess-white-subtitle').textContent=mode==='cpu'?'PLAYING WHITE':'PLAYER ONE · WHITE';
    document.getElementById('chess-black-subtitle').textContent=mode==='cpu'?'CASUAL COMPUTER':'PLAYER TWO · BLACK';
    document.getElementById('chess-help-text').textContent=mode==='cpu'
      ?'You control White. Click or drag a piece to a highlighted legal square. The computer responds as Black.'
      :'White moves first. Click or drag a piece to a legal square; after each move, pass the device to the next player.';
    try {
      await loadChessEngine();
      if(requestId!==chessJob||!chessView.classList.contains('active'))return;
      chessGame=new ChessEngine(); chessSelected=null; chessPendingPromotion=null; chessLastMove=null;
      chessFlipped=false; chessThinking=false; chessPassColor=null;chessResignation=null;chessReviewData=null;
      document.getElementById('chess-review-screen').hidden=true;chessGameScreen.classList.remove('reviewing');updateChessEvaluation(0,null);
      if(chessAiTimer)clearTimeout(chessAiTimer); renderChess();
    } catch(_) {
      if(requestId!==chessJob||!chessView.classList.contains('active'))return;
      chessStatusEl.textContent='Chess engine unavailable';
      chessSideStatusEl.textContent='The chess rules module could not load. Check your connection and reload the arcade.';
      chessModeScreen.hidden=false; chessGameScreen.hidden=true;
    }
  }

  function chessStatusText() {
    if(!chessGame)return 'Choose your opponent';
    if(chessResignation)return (chessResignation.resigned==='w'?'White':'Black')+' resigned — '+(chessResignation.winner==='w'?'White':'Black')+' wins.';
    if(chessGame.isCheckmate())return 'Checkmate — '+(chessGame.turn()==='w'?'Black':'White')+' wins.';
    if(chessGame.isStalemate())return 'Draw — stalemate.';
    if(chessGame.isInsufficientMaterial())return 'Draw — insufficient material.';
    if(chessGame.isThreefoldRepetition())return 'Draw — threefold repetition.';
    if(chessGame.isDraw())return 'Draw — no legal win available.';
    return (chessGame.turn()==='w'?'White':'Black')+' to move'+(chessGame.isCheck()?' · Check':'');
  }
  function chessIsOver(){return !!chessGame&&(!!chessResignation||chessGame.isGameOver());}

  function renderChessMoves() {
    const history=chessGame.history({verbose:true});
    const latest=history.length-1;
    chessMoveCountEl.textContent=history.length+' PLIES';
    chessMovesEl.replaceChildren();
    if(!history.length){
      const empty=document.createElement('span');
      empty.className='empty-moves';
      empty.textContent='Your opening move will appear here.';
      chessMovesEl.appendChild(empty);
      return;
    }
    for(let i=0;i<history.length;i+=2){
      const row=document.createElement('div');
      row.className='move-row';
      const number=document.createElement('span');
      number.className='move-number';
      number.textContent=(Math.floor(i/2)+1)+'.';
      const white=document.createElement('span');
      white.className='move-white';
      white.textContent=history[i]?.san||'';
      const black=document.createElement('span');
      black.className='move-black';
      black.textContent=history[i+1]?.san||'';
      if(i===latest)white.classList.add('latest-ply');
      if(i+1===latest)black.classList.add('latest-ply');
      row.append(number,white,black);
      chessMovesEl.appendChild(row);
    }
    chessMovesEl.scrollTop=chessMovesEl.scrollHeight;
  }

  function renderChessPlayers() {
    const history=chessGame.history({verbose:true});
    const captured={w:[],b:[]};
    history.forEach(move=>{
      if(move.captured)captured[move.color].push(move.captured);
    });
    function fillTray(id,playerColor) {
      const tray=document.getElementById(id);
      tray.replaceChildren();
      const pieces=captured[playerColor];
      if(!pieces.length){
        const empty=document.createElement('span');
        empty.className='empty-captures';
        empty.textContent='—';
        tray.appendChild(empty);
        return;
      }
      pieces.forEach(type=>{
        const icon=makeChessPieceIcon(playerColor==='w'?'b':'w',type,'captured-piece');
        icon.classList.add(playerColor==='w'?'captured-black':'captured-white');
        icon.setAttribute('aria-label',(playerColor==='w'?'Black ':'White ')+type+' captured');
        tray.appendChild(icon);
      });
    }
    fillTray('chess-white-captures','w');
    fillTray('chess-black-captures','b');

    const live=!chessIsOver();
    const whiteActive=live&&chessGame.turn()==='w';
    const blackActive=live&&chessGame.turn()==='b';
    document.getElementById('chess-white-player').classList.toggle('is-active',whiteActive);
    document.getElementById('chess-black-player').classList.toggle('is-active',blackActive);
    const whiteTurn=document.getElementById('chess-white-turn');
    const blackTurn=document.getElementById('chess-black-turn');
    whiteTurn.textContent=chessPassColor==='w'?'PASS DEVICE':whiteActive?'TO MOVE':'WHITE';
    blackTurn.textContent=chessPassColor==='b'?'PASS DEVICE':chessThinking?'THINKING':blackActive?'TO MOVE':'BLACK';
    whiteTurn.hidden=!(whiteActive||chessPassColor==='w');
    blackTurn.hidden=!(blackActive||chessThinking||chessPassColor==='b');
    document.getElementById('chess-white-player').setAttribute('aria-current',whiteActive?'true':'false');
    document.getElementById('chess-black-player').setAttribute('aria-current',blackActive?'true':'false');
  }

  function renderChess() {
    if(!chessGame)return;
    const board=chessGame.board(), legalTargets=new Map();
    if(chessSelected&&!chessIsOver())chessGame.moves({square:chessSelected,verbose:true}).forEach(m=>legalTargets.set(m.to,!!m.captured||m.flags.includes('e')));
    const fragment=document.createDocumentFragment();
    for(let dr=0;dr<8;dr++)for(let df=0;df<8;df++){
      const rank=chessFlipped?7-dr:dr, file=chessFlipped?7-df:df;
      const square=String.fromCharCode(97+file)+(8-rank), piece=board[rank][file];
      const button=document.createElement('button');button.type='button';
      button.className='chess-square '+((rank+file)%2===0?'light':'dark');button.dataset.square=square;
      button.setAttribute('aria-label',square+(piece?' '+(piece.color==='w'?'White ':'Black ')+piece.type:' empty'));
      if(square===chessSelected)button.classList.add('selected');
      if(chessLastMove&&(square===chessLastMove.from||square===chessLastMove.to))button.classList.add('last-move');
      if(legalTargets.has(square))button.classList.add(legalTargets.get(square)?'legal-capture':'legal-target');
      if(piece&&piece.type==='k'&&piece.color===chessGame.turn()&&chessGame.isCheck())button.classList.add('check-square');
      if(df===0){const coord=document.createElement('span');coord.className='square-coord';coord.textContent=String(8-rank);button.appendChild(coord);}
      if(dr===7){const coord=document.createElement('span');coord.className='square-coord';coord.style.cssText='left:auto;top:auto;right:4px;bottom:2px';coord.textContent=String.fromCharCode(97+file);button.appendChild(coord);}
      if(chessLastMove?.capture&&square===chessLastMove.to)button.classList.add('capture-landing');
      if(piece){const icon=makeChessPieceIcon(piece.color,piece.type,'chess-piece');icon.classList.add(piece.color==='w'?'white-piece':'black-piece');button.appendChild(icon);}
      button.draggable=!!piece&&piece.color===chessGame.turn()&&!chessIsOver()&&!chessThinking&&!chessPassColor&&!(chessMode==='cpu'&&chessGame.turn()==='b');
      button.addEventListener('click',()=>handleChessSquare(square));
      button.addEventListener('dragstart',event=>{
        if(!button.draggable){event.preventDefault();return;}
        chessSelected=square;
        if(event.dataTransfer){event.dataTransfer.setData('text/plain',square);event.dataTransfer.effectAllowed='move';}
      });
      button.addEventListener('dragover',event=>{if(chessSelected)event.preventDefault();});
      button.addEventListener('drop',event=>{
        event.preventDefault();
        const from=event.dataTransfer?.getData('text/plain')||chessSelected;
        handleChessDrop(from,square);
      });
      fragment.appendChild(button);
    }
    chessBoardEl.replaceChildren(fragment);
    const status=chessStatusText();
    chessStatusEl.textContent=chessThinking?'Computer thinking…':status;
    chessSideStatusEl.textContent=chessThinking?'The computer is calculating a move.':status;
    const statePill=document.getElementById('chess-turn-state');
    statePill.textContent=chessIsOver()?'FINISHED':chessThinking?'THINKING':chessGame.isCheck()?'CHECK':'LIVE';
    statePill.classList.toggle('is-check',chessGame.isCheck()&&!chessIsOver());
    renderChessPlayers();
    renderChessMoves();
    document.getElementById('chess-undo').disabled=!chessGame.history().length||chessThinking;
    document.getElementById('chess-resign').disabled=chessIsOver()||chessThinking||!chessGame.history().length;
    document.getElementById('chess-review-open').disabled=!chessGame.history().length;
    if(chessIsOver()){
      chessGameOver.hidden=false;chessGameOverTitle.textContent=chessResignation?'Game resigned':chessGame.isCheckmate()?'Checkmate!':'Game drawn';
      chessGameOverCopy.textContent=status;document.getElementById('chess-review-result').hidden=!chessGame.history().length;
    }else{chessGameOver.hidden=true;document.getElementById('chess-review-result').hidden=true;}
  }

  function requestChessMove(from,to) {
    const moves=chessGame.moves({square:from,verbose:true}).filter(move=>move.to===to);
    if(!moves.length)return false;
    if(moves.some(move=>!!move.promotion)){
      chessPendingPromotion={from,to};
      chessPromotion.hidden=false;
      renderChess();
      return true;
    }
    playChessMove({from,to});
    return true;
  }

  function handleChessSquare(square) {
    if(!chessGame||chessIsOver()||chessThinking||chessPassColor)return;
    if(chessMode==='cpu'&&chessGame.turn()==='b')return;
    const piece=chessGame.get(square);
    if(chessSelected&&requestChessMove(chessSelected,square))return;
    if(piece&&piece.color===chessGame.turn()){
      chessSelected=square;
      renderChess();
    }else{
      chessSelected=null;
      renderChess();
    }
  }

  function handleChessDrop(from,to) {
    if(!chessGame||!from||chessIsOver()||chessThinking||chessPassColor)return;
    if(chessMode==='cpu'&&chessGame.turn()==='b')return;
    const piece=chessGame.get(from);
    if(!piece||piece.color!==chessGame.turn())return;
    chessSelected=from;
    if(!requestChessMove(from,to)){
      chessSelected=null;
      renderChess();
    }
  }

  function playChessMove(move) {
    try{
      const result=chessGame.move(move);
      if(!result)return;
      chessLastMove={from:result.from,to:result.to,capture:!!result.captured||String(result.flags||'').includes('e')};
      chessSelected=null;chessPendingPromotion=null;chessPromotion.hidden=true;
      playChessSound(chessLastMove.capture?'capture':chessGame.isCheck()?'check':'move');
      if(chessIsOver()){
        renderChess();
        return;
      }
      if(chessMode==='local'){
        // Keep the player whose turn it is at the bottom edge of the board.
        chessFlipped=chessGame.turn()==='b';
        chessPassColor=chessGame.turn();
        document.getElementById('chess-pass-title').textContent=chessPassColor==='b'?'Pass to Player 2':'Pass to Player 1';
        document.getElementById('chess-pass-copy').textContent=(chessPassColor==='b'?'Black':'White')+' is up next. Pass the device, then press Ready.';
        chessPassOverlay.hidden=false;
        renderChess();
        refreshChessEvaluation(chessGame.fen(),9);
      }else if(chessMode==='cpu'&&chessGame.turn()==='b'){
        chessThinking=true;
        renderChess();
        const job=++chessJob;
        chessAiTimer=setTimeout(()=>computerChessMove(job),180);
      }else{
        renderChess();
        refreshChessEvaluation(chessGame.fen(),9);
      }
    }catch(error){console.warn('Rejected chess move:',error);}
  }

  function chessMoveRequest(move) {
    const request={from:move.from,to:move.to};
    if(move.promotion)request.promotion=move.promotion;
    return request;
  }

  function ensureStockfish() {
    if(stockfishReadyPromise)return stockfishReadyPromise;
    stockfishReadyPromise=new Promise((resolve,reject)=>{
      stockfishReadyResolve=resolve;stockfishReadyReject=reject;
      const initTimeout=setTimeout(()=>reject(new Error('Stockfish initialization timed out.')),45000);
      try{
        stockfishWorker=new Worker('stockfish-loader.js');
        stockfishWorker.onmessage=event=>{
          const line=String(event.data||'').trim();
          if(line==='uciok'){
            stockfishWorker.postMessage('setoption name Hash value 32');
            stockfishWorker.postMessage('isready');
            return;
          }
          if(line==='readyok'){
            clearTimeout(initTimeout);
            if(stockfishReadyResolve){stockfishReadyResolve(true);stockfishReadyResolve=null;stockfishReadyReject=null;}
            return;
          }
          if(line.startsWith('info ')&&stockfishActiveSearch){
            const cp=/\\bscore cp (-?\\d+)/.exec(line);
            const mate=/\\bscore mate (-?\\d+)/.exec(line);
            const depth=/\\bdepth (\\d+)/.exec(line);
            const pv=/\\bpv (.+)$/.exec(line);
            if(cp){stockfishActiveSearch.scoreCp=Number(cp[1]);stockfishActiveSearch.mate=null;}
            if(mate){stockfishActiveSearch.mate=Number(mate[1]);stockfishActiveSearch.scoreCp=Number(mate[1])>0?100000:-100000;}
            if(depth)stockfishActiveSearch.depth=Number(depth[1]);
            if(pv)stockfishActiveSearch.pv=pv[1].trim();
            return;
          }
          if(line.startsWith('bestmove ')&&stockfishActiveSearch){
            const active=stockfishActiveSearch;stockfishActiveSearch=null;clearTimeout(active.timeout);
            const turn=active.fen.split(/\\s+/)[1]||'w';
            active.resolve({
              bestmove:line.split(/\\s+/)[1]||'0000',
              scoreWhiteCp:ChessReviewUtils.whiteCentipawns(active.scoreCp||0,turn),
              mateWhite:active.mate===null?null:(turn==='w'?active.mate:-active.mate),
              depth:active.depth||0,pv:active.pv||''
            });
            return;
          }
          if(line.startsWith('error ')){
            const error=new Error(line.slice(6));
            if(stockfishReadyReject){clearTimeout(initTimeout);stockfishReadyReject(error);stockfishReadyResolve=null;stockfishReadyReject=null;}
            if(stockfishActiveSearch){const active=stockfishActiveSearch;stockfishActiveSearch=null;clearTimeout(active.timeout);active.reject(error);}
          }
        };
        stockfishWorker.onerror=event=>{
          const error=new Error(event.message||'Stockfish worker could not load.');
          if(stockfishReadyReject){clearTimeout(initTimeout);stockfishReadyReject(error);stockfishReadyResolve=null;stockfishReadyReject=null;}
          if(stockfishActiveSearch){const active=stockfishActiveSearch;stockfishActiveSearch=null;clearTimeout(active.timeout);active.reject(error);}
        };
        stockfishWorker.postMessage('uci');
      }catch(error){clearTimeout(initTimeout);reject(error);}
    }).catch(error=>{stockfishReadyPromise=null;throw error;});
    return stockfishReadyPromise;
  }

  function stockfishSearch(fen,depth=12) {
    const queued=stockfishQueue.then(async()=>{
      await ensureStockfish();
      return new Promise((resolve,reject)=>{
        const active={
          fen,resolve,reject,scoreCp:0,mate:null,depth:0,pv:'',
          timeout:setTimeout(()=>{
            if(stockfishActiveSearch===active){
              stockfishWorker.postMessage('stop');stockfishActiveSearch=null;
              reject(new Error('Stockfish search timed out.'));
            }
          },90000)
        };
        stockfishActiveSearch=active;
        stockfishWorker.postMessage('position fen '+fen);
        stockfishWorker.postMessage('go depth '+Math.max(6,Math.min(18,Number(depth)||12)));
      });
    });
    stockfishQueue=queued.catch(()=>{});
    return queued;
  }

  function updateChessEvaluation(whiteCp=0,mate=null) {
    chessEvaluationCp=Number(whiteCp)||0;chessEvaluationMate=mate;
    const chance=ChessReviewUtils.whiteWinChance(chessEvaluationCp);
    const fill=document.getElementById('chess-eval-fill'),label=document.getElementById('chess-eval-number');
    if(fill)fill.style.height=Math.max(3,Math.min(97,chance))+'%';
    if(label){label.textContent=ChessReviewUtils.formatEvaluation(chessEvaluationCp,mate);label.title='Stockfish evaluation from White’s perspective';}
    const reviewEval=document.getElementById('chess-review-current-eval');
    if(reviewEval)reviewEval.textContent=ChessReviewUtils.formatEvaluation(chessEvaluationCp,mate);
  }

  async function refreshChessEvaluation(fen,depth=9) {
    try{
      const result=await stockfishSearch(fen,depth);
      if(chessGame&&chessGame.fen()===fen&&!chessIsOver())updateChessEvaluation(result.scoreWhiteCp,result.mateWhite);
    }catch(error){console.warn('Stockfish evaluation unavailable:',error);}
  }

  function getChessEngineDepth() {
    const value=Number(document.getElementById('chess-engine-strength')?.value||13);
    return Number.isFinite(value)?value:13;
  }

  async function computerChessMove(job) {
    if(job!==chessJob||chessMode!=='cpu'||!chessGame||chessGame.turn()!=='b'||chessIsOver())return;
    document.getElementById('chess-side-status').textContent='Stockfish 19 is calculating the move…';
    const fen=chessGame.fen();
    try{
      const analysis=await stockfishSearch(fen,getChessEngineDepth());
      if(job!==chessJob||!chessGame||chessGame.fen()!==fen||chessIsOver())return;
      chessThinking=false;updateChessEvaluation(analysis.scoreWhiteCp,analysis.mateWhite);
      const move=ChessReviewUtils.parseUci(analysis.bestmove);
      if(move)playChessMove(move);else renderChess();
    }catch(error){
      if(job!==chessJob||!chessGame||chessIsOver())return;
      console.warn('Stockfish failed; using a legal fallback move:',error);
      chessThinking=false;
      const legal=chessGame.moves({verbose:true});
      const fallback=legal.sort((a,b)=>(b.captured?1:0)-(a.captured?1:0))[0];
      if(fallback)playChessMove(chessMoveRequest(fallback));
      document.getElementById('chess-side-status').textContent='Stockfish could not load. A legal fallback move was played.';
    }
  }

  function playChessSound(kind='move') {
    if(!chessSoundOn)return;
    try{
      const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
      chessAudioContext=chessAudioContext||new Audio();
      if(chessAudioContext.state==='suspended')chessAudioContext.resume();
      const ctx=chessAudioContext,now=ctx.currentTime,duration=kind==='capture'?.105:kind==='check'?.13:.065;
      const length=Math.floor(ctx.sampleRate*duration),buffer=ctx.createBuffer(1,length,ctx.sampleRate),data=buffer.getChannelData(0);
      for(let i=0;i<length;i++)data[i]=(Math.random()*2-1)*(1-i/length);
      const noise=ctx.createBufferSource();noise.buffer=buffer;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=kind==='capture'?1250:kind==='check'?1800:950;
      const gain=ctx.createGain();gain.gain.setValueAtTime(kind==='capture'?.2:.13,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
      noise.connect(filter);filter.connect(gain);gain.connect(ctx.destination);noise.start(now);
      if(kind==='capture'||kind==='check'){
        const osc=ctx.createOscillator(),tone=ctx.createGain();osc.type='sine';
        osc.frequency.setValueAtTime(kind==='check'?620:185,now);
        osc.frequency.exponentialRampToValueAtTime(kind==='check'?840:95,now+.09);
        tone.gain.setValueAtTime(kind==='check'?.045:.07,now);tone.gain.exponentialRampToValueAtTime(.001,now+.11);
        osc.connect(tone);tone.connect(ctx.destination);osc.start(now);osc.stop(now+.12);
      }
    }catch(error){console.debug('Chess sound unavailable:',error);}
  }

  function resignChess() {
    if(!chessGame||chessIsOver()||!chessGame.history().length||chessThinking)return;
    if(!window.confirm('Resign this game? The current player will lose.'))return;
    const resigned=chessGame.turn();chessResignation={resigned,winner:resigned==='w'?'b':'w'};
    chessThinking=false;chessPassColor=null;chessJob++;
    chessPassOverlay.hidden=true;chessPromotion.hidden=true;
    if(stockfishWorker)stockfishWorker.postMessage('stop');
    renderChess();
  }

  function undoChess() {
    if(!chessGame||chessThinking)return;
    const history=chessGame.history();if(!history.length)return;
    chessPassColor=null;chessPassOverlay.hidden=true;chessJob++;
    if(stockfishWorker)stockfishWorker.postMessage('stop');
    if(chessMode==='cpu'&&history.length>=2&&chessGame.turn()==='w'){chessGame.undo();chessGame.undo();}
    else chessGame.undo();
    chessResignation=null;
    chessLastMove=null;const verbose=chessGame.history({verbose:true});
    if(verbose.length){const last=verbose[verbose.length-1];chessLastMove={from:last.from,to:last.to,capture:!!last.captured||String(last.flags||'').includes('e')};}
    chessSelected=null;
    chessFlipped=chessMode==='local'&&chessGame.turn()==='b';
    chessGameOver.hidden=true;renderChess();
  }
  function restartChess() {
    if(!ChessEngine||!chessMode)return;
    if(chessAiTimer)clearTimeout(chessAiTimer);chessJob++;
    chessGame=new ChessEngine();chessSelected=null;chessPendingPromotion=null;chessLastMove=null;
    chessThinking=false;chessPassColor=null;chessResignation=null;chessPassOverlay.hidden=true;chessPromotion.hidden=true;chessGameOver.hidden=true;
    document.getElementById('chess-review-screen').hidden=true;chessGameScreen.classList.remove('reviewing');chessReviewData=null;updateChessEvaluation(0,null);
    renderChess();
  }

  function showChessReview() {
    if(!chessGame||!chessGame.history().length)return;
    const moves=chessGame.history({verbose:true}),replay=new ChessEngine(),fens=[replay.fen()];
    for(const move of moves){
      const applied=replay.move({from:move.from,to:move.to,...(move.promotion?{promotion:move.promotion}:{})});
      if(!applied)throw new Error('Could not replay this game for analysis.');
      fens.push(replay.fen());
    }
    chessReviewData={pgn:chessGame.pgn(),moves,fens,positions:[],analysis:[],index:moves.length,depth:0,running:false,completed:false};
    chessReviewCancelled=false;
    chessGameScreen.classList.add('reviewing');
    document.getElementById('chess-review-screen').hidden=false;
    renderChessReview();
  }

  function renderChessReviewBoard() {
    if(!chessReviewData)return;
    const game=new ChessEngine(chessReviewData.fens[chessReviewData.index]);
    const board=game.board(),host=document.getElementById('chess-review-board'),fragment=document.createDocumentFragment();
    for(let rank=0;rank<8;rank++)for(let file=0;file<8;file++){
      const square=document.createElement('div');
      square.className='review-square '+((rank+file)%2===0?'light':'dark');
      const coordinate=(file===0?String(8-rank):'')+(rank===7?String.fromCharCode(97+file):'');
      if(coordinate){const label=document.createElement('span');label.className='review-coordinate';label.textContent=coordinate;square.appendChild(label);}
      const piece=board[rank][file];if(piece)square.appendChild(makeChessPieceIcon(piece.color,piece.type,'review-piece'));
      fragment.appendChild(square);
    }
    host.replaceChildren(fragment);
  }

  function renderChessReviewGraph() {
    const svg=document.getElementById('chess-review-graph'),NS='http://www.w3.org/2000/svg';
    while(svg.firstChild)svg.removeChild(svg.firstChild);
    [25,85,145].forEach(y=>{
      const line=document.createElementNS(NS,'line');
      line.setAttribute('x1','18');line.setAttribute('x2','582');line.setAttribute('y1',String(y));line.setAttribute('y2',String(y));
      line.setAttribute('class','review-gridline');svg.appendChild(line);
    });
    const values=chessReviewData?.positions||[];
    if(!values.length)return;
    const points=values.map((position,index)=>{
      const x=18+(values.length===1?0:index/(values.length-1))*564;
      const cp=Math.max(-700,Math.min(700,position.scoreWhiteCp||0));
      return [x,85-cp/700*60];
    });
    const path=document.createElementNS(NS,'polyline');
    path.setAttribute('points',points.map(point=>point.join(',')).join(' '));
    path.setAttribute('class','review-eval-line');svg.appendChild(path);
    const current=points[Math.min(chessReviewData.index,points.length-1)];
    if(current){const dot=document.createElementNS(NS,'circle');dot.setAttribute('cx',String(current[0]));dot.setAttribute('cy',String(current[1]));dot.setAttribute('r','5');dot.setAttribute('class','review-eval-dot');svg.appendChild(dot);}
  }

  function renderChessReviewMoves() {
    const host=document.getElementById('chess-review-moves');host.replaceChildren();
    if(!chessReviewData.moves.length){host.textContent='No moves to review.';return;}
    for(let i=0;i<chessReviewData.moves.length;i+=2){
      const row=document.createElement('div');row.className='review-move-row';
      const number=document.createElement('span');number.className='review-move-number';number.textContent=(Math.floor(i/2)+1)+'.';row.appendChild(number);
      for(let ply=i;ply<Math.min(i+2,chessReviewData.moves.length);ply++){
        const move=chessReviewData.moves[ply],analysis=chessReviewData.analysis[ply],button=document.createElement('button');
        button.type='button';button.className='review-move-button';
        if(chessReviewData.index===ply+1)button.classList.add('active');
        button.textContent=move.san+(analysis?' · '+analysis.classification:'');
        if(analysis)button.dataset.quality=analysis.classification.toLowerCase();
        button.addEventListener('click',()=>{chessReviewData.index=ply+1;renderChessReview();});
        row.appendChild(button);
      }
      host.appendChild(row);
    }
  }

  function renderChessReview() {
    if(!chessReviewData)return;
    renderChessReviewBoard();renderChessReviewGraph();renderChessReviewMoves();
    const index=chessReviewData.index,move=chessReviewData.analysis[index-1],position=chessReviewData.positions[index];
    document.getElementById('chess-review-current-eval').textContent=position?ChessReviewUtils.formatEvaluation(position.scoreWhiteCp,position.mateWhite):'—';
    document.getElementById('chess-review-ply').textContent=index===0?'START POSITION':'AFTER '+chessReviewData.moves[index-1].color.toUpperCase()+' MOVE '+index;
    document.getElementById('chess-review-note-title').textContent=move?move.classification+' · '+move.san:'Review the opening position';
    document.getElementById('chess-review-note-copy').textContent=move
      ?(move.bestSan?'Engine choice: '+move.bestSan+'. ':'')+'Estimated loss: '+Math.round(move.loss)+' cp. '+(move.classification==='Blunder'||move.classification==='Mistake'?'Compare the played move with the engine suggestion.':'Check the best line to understand the position.')
      :'Run a full Stockfish review to evaluate every move and reveal stronger alternatives.';
    document.getElementById('chess-review-best').textContent=move?.bestSan?'Best move: '+move.bestSan:'Best move: —';
    document.getElementById('chess-review-prev').disabled=index<=0||chessReviewData.running;
    document.getElementById('chess-review-next').disabled=index>=chessReviewData.moves.length||chessReviewData.running;
    document.getElementById('chess-review-progress').textContent=chessReviewData.running
      ?'Analysing '+chessReviewData.positions.length+' / '+chessReviewData.fens.length+' positions…'
      :chessReviewData.completed?'Full game review completed.':chessReviewData.analysis.length?'Review partially analysed.':'Ready to analyse '+chessReviewData.moves.length+' half-moves.';
    document.getElementById('chess-review-run').disabled=chessReviewData.running;
    document.getElementById('chess-review-cancel').hidden=!chessReviewData.running;
    document.getElementById('chess-review-ply-count').textContent=chessReviewData.moves.length+' PLIES';
    const white=chessReviewData.analysis.filter(item=>item.color==='w');
    const black=chessReviewData.analysis.filter(item=>item.color==='b');
    const whiteAccuracy=ChessReviewUtils.accuracyFromLosses(white.map(item=>item.loss));
    const blackAccuracy=ChessReviewUtils.accuracyFromLosses(black.map(item=>item.loss));
    document.getElementById('chess-review-white-accuracy').textContent=whiteAccuracy===null?'—':whiteAccuracy+'%';
    document.getElementById('chess-review-black-accuracy').textContent=blackAccuracy===null?'—':blackAccuracy+'%';
    const mistakes=chessReviewData.analysis.filter(item=>item.classification==='Mistake').length;
    const blunders=chessReviewData.analysis.filter(item=>item.classification==='Blunder').length;
    document.getElementById('chess-review-errors').textContent=mistakes+' mistakes · '+blunders+' blunders';
  }

  async function runChessReview() {
    if(!chessReviewData||chessReviewData.running)return;
    const runId=++chessReviewRunId,review=chessReviewData,depth=Number(document.getElementById('chess-review-depth').value)||10;
    review.depth=depth;review.running=true;review.completed=false;review.analysis=[];review.positions=[];
    chessReviewCancelled=false;document.getElementById('chess-review-progress-fill').style.width='0%';
    document.getElementById('chess-review-note-copy').textContent='Stockfish is evaluating every position. You can cancel at any time.';
    renderChessReview();
    try{
      for(let index=0;index<review.fens.length;index++){
        if(chessReviewCancelled||runId!==chessReviewRunId)break;
        const result=await stockfishSearch(review.fens[index],depth);
        if(chessReviewCancelled||runId!==chessReviewRunId)break;
        review.positions.push(result);
        if(index>0){
          const move=review.moves[index-1],before=review.positions[index-1],after=result;
          const loss=ChessReviewUtils.centipawnLoss(before.scoreWhiteCp,after.scoreWhiteCp,move.color);
          let bestSan='';
          const best=ChessReviewUtils.parseUci(before.bestmove);
          if(best){try{bestSan=new ChessEngine(review.fens[index-1]).move(best)?.san||'';}catch(_){}}
          review.analysis.push({color:move.color,san:move.san,loss,classification:ChessReviewUtils.classifyLoss(loss),bestSan,bestUci:before.bestmove,beforeCp:before.scoreWhiteCp,afterCp:after.scoreWhiteCp});
        }
        const percent=Math.round((index+1)/review.fens.length*100);
        document.getElementById('chess-review-progress-fill').style.width=percent+'%';
        document.getElementById('chess-review-progress').textContent='Analysing '+(index+1)+' / '+review.fens.length+' positions · depth '+depth;
      }
      review.completed=!chessReviewCancelled&&review.positions.length===review.fens.length;
      document.getElementById('chess-review-note-copy').textContent=review.completed
        ?'Review completed locally with Stockfish. Classifications and accuracy are educational estimates based on centipawn loss.'
        :'Review stopped before every position was analysed. Run it again to complete the report.';
    }catch(error){
      console.error('Chess review failed:',error);
      document.getElementById('chess-review-note-copy').textContent='Stockfish could not complete the review: '+error.message+'. Check your connection and try again.';
    }finally{
      if(runId===chessReviewRunId){review.running=false;renderChessReview();}
    }
  }

  function cancelChessReview() {
    if(!chessReviewData?.running)return;
    chessReviewCancelled=true;
    if(stockfishWorker)stockfishWorker.postMessage('stop');
    document.getElementById('chess-review-progress').textContent='Cancelling after the current engine search…';
  }

  function exitChessReview() {
    chessReviewCancelled=true;chessReviewRunId++;
    if(chessReviewData)chessReviewData.running=false;
    document.getElementById('chess-review-screen').hidden=true;
    chessGameScreen.classList.remove('reviewing');renderChess();
  }

  function importChessPgn() {
    const pgn=document.getElementById('chess-pgn-input').value.trim();
    if(!pgn){document.getElementById('chess-pgn-error').textContent='Paste a PGN first.';return;}
    try{
      const candidate=new ChessEngine();candidate.loadPgn(pgn);
      if(!candidate.history().length)throw new Error('The PGN does not contain any moves.');
      chessGame=candidate;chessMode='review';chessResignation=null;chessSelected=null;chessPendingPromotion=null;chessLastMove=null;chessThinking=false;chessPassColor=null;
      document.getElementById('chess-pgn-error').textContent='';
      chessModeScreen.hidden=true;chessGameScreen.hidden=false;
      document.getElementById('chess-mode-label').textContent='IMPORTED PGN · GAME REVIEW';
      document.getElementById('chess-white-label').textContent='White · PGN';document.getElementById('chess-black-label').textContent='Black · PGN';
      showChessReview();
    }catch(error){document.getElementById('chess-pgn-error').textContent='Could not read this PGN: '+error.message;}
  }

  async function copyChessPgn() {
    if(!chessGame)return;const pgn=chessGame.pgn();
    try{await navigator.clipboard.writeText(pgn);document.getElementById('chess-side-status').textContent='PGN copied to clipboard.';}
    catch(_){
      const field=document.createElement('textarea');field.value=pgn;document.body.appendChild(field);field.select();
      const ok=document.execCommand('copy');field.remove();
      document.getElementById('chess-side-status').textContent=ok?'PGN copied to clipboard.':'Could not copy PGN on this browser.';
    }
  }

  document.querySelectorAll('[data-game]').forEach(button=>button.addEventListener('click',()=>openGame(button.dataset.game)));
  document.getElementById('start-arcade').addEventListener('click',()=>document.querySelector('.section-head').scrollIntoView({behavior:'smooth'}));
  document.getElementById('back-to-menu').addEventListener('click',setMenu);
  document.getElementById('restart-game').addEventListener('click',setupGame);
  document.getElementById('pause-game').addEventListener('click',pauseGame);
  overlayStart.addEventListener('click',()=>{if(state&&state.over)setupGame();beginGame();});
  soundButton.addEventListener('click',()=>{
    soundOn=!soundOn;soundButton.textContent=soundOn?'♫ SOUND ON':'♫ SOUND OFF';soundButton.setAttribute('aria-pressed',String(soundOn));if(soundOn)beep(520,.06);
  });

  document.addEventListener('keydown',event=>{
    if(chessView.classList.contains('active')&&event.code==='Escape'){
      event.preventDefault();
      setMenu();
      return;
    }
    if(!current)return;
    const mapped=keyMap[event.code];
    if(mapped){
      if(current==='maze'||current==='snake')queueGameDirection(mapped);
      else keys.add(mapped);
      event.preventDefault();
    }
    if(event.code==='Escape'){setMenu();}
    if(event.code==='Enter'&&overlay.hidden===false){if(state&&state.over)setupGame();beginGame();}
  });
  document.addEventListener('keyup',event=>{const mapped=keyMap[event.code];if(mapped)keys.delete(mapped);});
  window.addEventListener('blur',()=>{keys.clear();if(running)pauseGame();});

  document.querySelectorAll('[data-key]').forEach(button=>{
    const key=button.dataset.key;
    const down=e=>{
      e.preventDefault();
      if(current==='maze'||current==='snake')queueGameDirection(key);
      else keys.add(key);
      if(key==='fire'&&!running&&current==='space')beginGame();
    };
    const up=e=>{e.preventDefault();keys.delete(key);};
    button.addEventListener('pointerdown',down);
    button.addEventListener('pointerup',up);
    button.addEventListener('pointerleave',up);
    button.addEventListener('pointercancel',up);
    button.addEventListener('contextmenu',e=>e.preventDefault());
  });

  document.getElementById('chess-vs-cpu').addEventListener('click',()=>startChess('cpu'));
  document.getElementById('chess-local').addEventListener('click',()=>startChess('local'));
  document.getElementById('chess-back').addEventListener('click',setMenu);
  document.getElementById('chess-new').addEventListener('click',showChessModeScreen);
  document.getElementById('chess-change-mode').addEventListener('click',showChessModeScreen);
  document.getElementById('chess-restart').addEventListener('click',restartChess);
  document.getElementById('chess-play-again').addEventListener('click',restartChess);
  document.getElementById('chess-undo').addEventListener('click',undoChess);
  document.getElementById('chess-flip').addEventListener('click',()=>{chessFlipped=!chessFlipped;renderChess();});
  document.getElementById('chess-resign').addEventListener('click',resignChess);
  document.getElementById('chess-review-open').addEventListener('click',showChessReview);
  document.getElementById('chess-review-result').addEventListener('click',showChessReview);
  document.getElementById('chess-review-back').addEventListener('click',exitChessReview);
  document.getElementById('chess-review-run').addEventListener('click',runChessReview);
  document.getElementById('chess-review-cancel').addEventListener('click',cancelChessReview);
  document.getElementById('chess-review-prev').addEventListener('click',()=>{if(chessReviewData){chessReviewData.index=Math.max(0,chessReviewData.index-1);renderChessReview();}});
  document.getElementById('chess-review-next').addEventListener('click',()=>{if(chessReviewData){chessReviewData.index=Math.min(chessReviewData.moves.length,chessReviewData.index+1);renderChessReview();}});
  document.getElementById('chess-sound').addEventListener('click',()=>{
    chessSoundOn=!chessSoundOn;const button=document.getElementById('chess-sound');
    button.textContent=chessSoundOn?'♫ SOUND ON':'♫ SOUND OFF';button.setAttribute('aria-pressed',String(chessSoundOn));
    if(chessSoundOn)playChessSound('move');
  });
  document.getElementById('chess-export-pgn').addEventListener('click',copyChessPgn);
  document.getElementById('chess-load-pgn').addEventListener('click',importChessPgn);
  document.getElementById('chess-pass-ready').addEventListener('click',()=>{chessPassColor=null;chessPassOverlay.hidden=true;renderChess();});
  document.getElementById('chess-promotion-cancel').addEventListener('click',()=>{chessPendingPromotion=null;chessPromotion.hidden=true;});
  document.querySelectorAll('[data-promotion]').forEach(button=>{
    button.replaceChildren(makeChessPieceIcon('w',button.dataset.promotion,'promotion-piece'));
    button.addEventListener('click',()=>{
      if(!chessPendingPromotion)return;
      playChessMove({from:chessPendingPromotion.from,to:chessPendingPromotion.to,promotion:button.dataset.promotion});
    });
  });

  requestAnimationFrame(frame);
})();
