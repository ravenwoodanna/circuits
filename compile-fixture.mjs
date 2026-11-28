import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve("node_modules/@horang-corp/avr-gcc-wasm");
const mime = {".js":"text/javascript",".mjs":"text/javascript",".json":"application/json",".wasm":"application/wasm",".h":"text/plain",".o":"application/octet-stream",".a":"application/octet-stream"};
let count=0;
const server = http.createServer((req,res)=>{
  count++;
  const u = decodeURIComponent(req.url.split("?")[0]);
  const p = path.join(root, u);
  fs.readFile(p,(err,data)=>{ if(err){res.statusCode=404;res.end("no");return;} res.setHeader("content-type", mime[path.extname(p)]||"application/octet-stream"); res.end(data); });
});
await new Promise(r=>server.listen(8934,"127.0.0.1",r));
let active=0; const queue=[]; const realFetch=globalThis.fetch;
globalThis.fetch = async (...args) => { while(active>=12) await new Promise(r=>queue.push(r)); active++; try { return await realFetch(...args); } finally { active--; queue.shift()?.(); } };
const { buildFirmware } = await import("@horang-corp/avr-gcc-wasm");
const source = `#include <Arduino.h>
// Bench fixture: blink D13 at 5 Hz and print over serial.
void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
  Serial.println("boot");
}
void loop() {
  digitalWrite(13, HIGH);
  delay(100);
  digitalWrite(13, LOW);
  delay(100);
}
`;
const r = await buildFirmware({ source, assetsBase: "http://127.0.0.1:8934/" });
fs.mkdirSync("src/engine/__tests__", {recursive:true});
fs.writeFileSync("src/engine/__tests__/blink.hex", r.hex);
fs.writeFileSync("src/engine/__tests__/blink.meta.json", JSON.stringify({flashBytes:r.flashBytes, timings:r.timings}, null, 2));
console.log("OK flashBytes", r.flashBytes, "requests", count, "ms", r.timings.totalMs.toFixed(0));
server.close();
