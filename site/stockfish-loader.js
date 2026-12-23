/* Stockfish.js 19.0.2 — GPL-3.0 engine loaded from the official Stockfish.js GitHub release assets.
   This is a small same-origin worker bootstrap so GitHub Pages can load the WASM files
   from the matching CDN directory without requiring COOP/COEP response headers. */
"use strict";
const ENGINE_BASE="https://github.com/nmrugg/stockfish.js/releases/download/v19.0.2/";
self.Module=self.Module||{};
self.Module.locateFile=function(path){return ENGINE_BASE+path;};
try{
  importScripts(ENGINE_BASE+"stockfish-19-lite-single.js");
}catch(error){
  self.postMessage("error "+(error&&error.message?error.message:String(error)));
}
