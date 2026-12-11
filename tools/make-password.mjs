import { stdin as input, stdout as output } from "node:process";
import { bytesToBase64, derivePasswordHash } from "../functions/lib/crypto.js";

/**
 * Usage:
 *   node tools/make-password.mjs
 * Enter the password twice. It is not accepted from argv and is not written to files.
 * Pipe-only (non-TTY) input is allowed for local automation; prefer an interactive TTY.
 */

if (process.argv.length > 2) {
  console.error("Пароль через аргументы командной строки не принимается.");
  console.error("Запустите: node tools/make-password.mjs");
  console.error("Затем введите пароль скрыто в терминале.");
  process.exit(1);
}

function readAllStdin() {
  return new Promise((resolve, reject) => {
    let data = "";
    input.setEncoding("utf8");
    input.on("data", (chunk) => {
      data += chunk;
    });
    input.on("end", () => resolve(data));
    input.on("error", reject);
  });
}

function readHidden(prompt) {
  return new Promise((resolve) => {
    output.write(prompt);
    let value = "";
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");

    const onData = (char) => {
      if (char === "\n" || char === "\r" || char === "\u0004") {
        input.setRawMode(false);
        input.pause();
        input.removeListener("data", onData);
        output.write("\n");
        resolve(value);
        return;
      }
      if (char === "\u0003") {
        input.setRawMode(false);
        output.write("\n");
        process.exit(1);
      }
      if (char === "\u007f" || char === "\b") {
        value = value.slice(0, -1);
        return;
      }
      if (char < " " && char !== "\t") return;
      value += char;
    };

    input.on("data", onData);
  });
}

let first;
let second;
if (input.isTTY) {
  first = await readHidden("Пароль администратора: ");
  second = await readHidden("Повтор пароля: ");
} else {
  const lines = (await readAllStdin()).split(/\r?\n/);
  first = String(lines[0] || "");
  second = String(lines[1] || "");
}

if (!first || first.length < 12) {
  console.error("Пароль слишком короткий. Нужно не меньше 12 символов.");
  process.exit(1);
}
if (first !== second) {
  console.error("Пароли не совпали. Значения Secrets не создавались.");
  process.exit(1);
}
if (first.length > 200) {
  console.error("Пароль слишком длинный.");
  process.exit(1);
}

// Must stay at 100000: hosted Cloudflare Workers reject higher PBKDF2 iteration counts.
const iterations = 100000;
const salt = bytesToBase64(crypto.getRandomValues(new Uint8Array(16)));
const hash = await derivePasswordHash(first, salt, iterations);

console.log("Добавьте только эти значения в Cloudflare Pages → Variables and Secrets.");
console.log("Открытый пароль никуда не записывайте.");
console.log("");
console.log(`ADMIN_PASSWORD_SALT=${salt}`);
console.log(`ADMIN_PASSWORD_HASH=${hash}`);
console.log(`ADMIN_PASSWORD_ITERATIONS=${iterations}`);
console.log("ADMIN_PASSWORD_VERSION=1");
console.log("ADMIN_LABEL=Администратор");
console.log("");
console.log("После смены пароля увеличьте ADMIN_PASSWORD_VERSION, например до 2.");
console.log("Это сделает недействительными все прежние сессии.");
