import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("node_modules/@horang-corp/avr-gcc-wasm");
const mime = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".wasm": "application/wasm",
  ".h": "text/plain",
  ".o": "application/octet-stream",
  ".a": "application/octet-stream",
};

let count = 0;
const server = http.createServer((req, res) => {
  count++;
  const u = decodeURIComponent(req.url.split("?")[0]);
  const p = path.join(root, u);
  fs.readFile(p, (err, data) => {
    if (err) {
      res.statusCode = 404;
      res.end("no");
      return;
    }
    res.setHeader("content-type", mime[path.extname(p)] || "application/octet-stream");
    res.end(data);
  });
});
await new Promise((r) => server.listen(8935, "127.0.0.1", r));

let active = 0;
const queue = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (...args) => {
  while (active >= 12) await new Promise((r) => queue.push(r));
  active++;
  try {
    return await realFetch(...args);
  } finally {
    active--;
    queue.shift()?.();
  }
};

const { buildFirmware } = await import("@horang-corp/avr-gcc-wasm");

const source = `#include <Arduino.h>

// CircuitLab bench default firmware.
// Reads the 10k pot on A0, uses it to set the LED blink rate on D13,
// and reports the reading over the serial port.
const int LED = 13;
const int POT = A0;

void setup() {
  pinMode(LED, OUTPUT);
  Serial.begin(9600);
  Serial.println("CircuitLab bench ready");
}

void loop() {
  int v = analogRead(POT);
  int d = map(v, 0, 1023, 60, 500);
  digitalWrite(LED, HIGH);
  delay(d);
  digitalWrite(LED, LOW);
  delay(d);

  static unsigned long last = 0;
  if (millis() - last > 250) {
    last = millis();
    Serial.print("A0=");
    Serial.print(v);
    Serial.print("  blink=");
    Serial.print(1000.0 / (2 * d), 1);
    Serial.println(" Hz");
  }
}
`;

const r = await buildFirmware({ source, assetsBase: "http://127.0.0.1:8935/" });
fs.mkdirSync("src/data", { recursive: true });
fs.writeFileSync("src/data/default.hex", r.hex);
fs.writeFileSync(
  "src/data/default.meta.json",
  JSON.stringify({ flashBytes: r.flashBytes, timings: r.timings }, null, 2),
);
console.log("OK flashBytes", r.flashBytes, "requests", count, "ms", r.timings.totalMs.toFixed(0));
server.close();
