import assert from "node:assert/strict";
import { test } from "node:test";
import { createScreen } from "../src/screen.js";
import { createServer } from "../src/server.js";
import { render } from "../src/view.js";

async function open() {
  const server = createServer({ delay: 1 });
  const screen = createScreen(server);
  await screen.start();
  return { server, screen };
}

test("the list shows who has access", async () => {
  const { screen } = await open();
  assert.match(render(screen.state), /ana@example\.test \(active\)/);
});

test("sending an invite reaches the server and says so", async () => {
  const { server, screen } = await open();
  screen.openInvite();
  screen.typeAddress("ben@example.test");
  await screen.send();
  assert.equal(server.requests, 1);
  assert.equal(screen.state.status, "Invited ben@example.test");
});

test("cancel closes the dialog", async () => {
  const { screen } = await open();
  screen.openInvite();
  screen.cancel();
  assert.equal(screen.state.dialog.open, false);
});
