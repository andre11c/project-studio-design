import { clickPower, upgradeCost, STUDIO_HASH } from "../functions/lib/studio-hash.js";

const errors = [];
if (clickPower(0) !== 1) errors.push("power 0");
if (clickPower(4) !== 5) errors.push("power 4");
if (upgradeCost(0) !== 100) errors.push(`cost 0 = ${upgradeCost(0)}`);
if (upgradeCost(1) !== Math.round(100 * 1.65)) errors.push(`cost 1 = ${upgradeCost(1)}`);

let previous = 0;
let clicks = 0;
let balance = 0;
for (let level = 0; level < 40; level += 1) {
  const power = clickPower(level);
  const cost = upgradeCost(level);
  if (power !== 1 + level) errors.push(`formula power ${level}`);
  if (cost == null || cost <= previous) errors.push(`cost did not grow at ${level}: ${cost}`);
  const needed = Math.ceil(cost / power);
  clicks += needed;
  balance += needed * power - cost;
  previous = cost;
  if (level < 8 || level % 10 === 0) {
    console.log(`L${level} power ${power} cost ${cost} clicks-to-buy ${needed} spent-clicks ${clicks}`);
  }
}

if (clicks < 400) errors.push(`pace too fast: ${clicks} clicks to level 40`);
if (STUDIO_HASH.costGrowth !== 1.65) errors.push("growth config");
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log(`ok: level 40 takes about ${clicks} clicks from zero`);
