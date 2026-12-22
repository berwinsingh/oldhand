import readline from "node:readline";
import { createScreen } from "../src/screen.js";
import { createServer } from "../src/server.js";
import { render } from "../src/view.js";

const server = createServer();
const screen = createScreen(server);
await screen.start();

const actions = {
  invite: () => screen.openInvite(),
  type: (text) => screen.typeAddress(text),
  send: () => void screen.send(),
  cancel: () => screen.cancel(),
  resend: (email) => void screen.resend(email),
  wait: () => screen.idle(),
  show: () => console.log(render(screen.state) + "\n--"),
  requests: () => console.log(`requests: ${server.requests}\n--`),
};

for await (const line of readline.createInterface({ input: process.stdin })) {
  const [name, ...rest] = line.split(" ");
  if (name === "quit") break;
  if (actions[name]) await actions[name](rest.join(" "));
  else if (name) console.log(`unknown command: ${name}\n--`);
}
process.exit(0);
