(function(root,factory){
  const api=factory();
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.ChessReviewUtils=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  function parseUci(uci){
    const match=/^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(String(uci||""));
    return match?{from:match[1],to:match[2],...(match[3]?{promotion:match[3]}:{})}:null;
  }
  function whiteCentipawns(score,turn){
    const value=Number(score);
    if(!Number.isFinite(value))return 0;
    return turn==="w"?value:-value;
  }
  function centipawnLoss(beforeWhite,afterWhite,mover){
    const before=Number(beforeWhite)||0,after=Number(afterWhite)||0;
    return Math.max(0,mover==="w"?before-after:after-before);
  }
  function classifyLoss(loss){
    const cp=Math.max(0,Number(loss)||0);
    if(cp<=15)return "Best";
    if(cp<=45)return "Excellent";
    if(cp<=90)return "Good";
    if(cp<=180)return "Inaccuracy";
    if(cp<=350)return "Mistake";
    return "Blunder";
  }
  function accuracyFromLosses(losses){
    if(!Array.isArray(losses)||!losses.length)return null;
    const mean=losses.reduce((sum,value)=>sum+Math.max(0,Number(value)||0),0)/losses.length;
    return Math.max(0,Math.min(100,Math.round(100*Math.exp(-mean/350))));
  }
  function whiteWinChance(cp){
    const score=Math.max(-1200,Math.min(1200,Number(cp)||0));
    return 100/(1+Math.pow(10,-score/400));
  }
  function parseStockfishInfo(line,turn="w"){
    const text=String(line||"");
    if(!/^info\s/.test(text))return null;
    const multipvMatch=/\bmultipv\s+(\d+)/.exec(text);
    const multipv=multipvMatch?Number(multipvMatch[1]):1;
    if(multipv!==1)return null;
    const scoreMatch=/\bscore\s+(cp|mate)\s+(-?\d+)/.exec(text);
    if(!scoreMatch)return null;
    const depthMatch=/\bdepth\s+(\d+)/.exec(text);
    const pvMatch=/\bpv\s+(.+)$/.exec(text);
    const boundMatch=/\b(lowerbound|upperbound)\b/.exec(text);
    const scoreType=scoreMatch[1],score=Number(scoreMatch[2]);
    const mateWhite=scoreType==="mate"?(turn==="w"?score:-score):null;
    const scoreWhiteCp=scoreType==="cp"
      ?whiteCentipawns(score,turn)
      :(score>0?100000:score<0?-100000:0)*(turn==="w"?1:-1);
    return {
      depth:depthMatch?Number(depthMatch[1]):0,
      multipv,bound:boundMatch?boundMatch[1]:null,
      scoreType,score,scoreWhiteCp,mateWhite,
      pv:pvMatch?pvMatch[1].trim():""
    };
  }
  function formatEvaluation(cp,mate){
    if(mate!==null&&mate!==undefined&&Number.isFinite(Number(mate))){
      const value=Number(mate);
      return value>0?"M"+Math.abs(value):value<0?"-M"+Math.abs(value):"M0";
    }
    const value=(Number(cp)||0)/100;
    return (value>0?"+":"")+value.toFixed(1);
  }
  return {parseUci,whiteCentipawns,centipawnLoss,classifyLoss,accuracyFromLosses,whiteWinChance,parseStockfishInfo,formatEvaluation};
});
