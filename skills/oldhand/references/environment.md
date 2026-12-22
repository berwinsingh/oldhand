# Test environment

Read this before the first command that starts anything a test needs: an app, a
database, a queue, a mail catcher. Decide once per task, write it down, reuse it.

## Pick the lightest one that proves the criterion

Stop at the first rung that holds:

1. **What already runs.** List the listening ports and ask each service
   directly (`pg_isready -h 127.0.0.1`, `curl -sI localhost:3000`). A service
   that answers is used as it is, with its own test database or test account.
2. **The project's own dev command** against services this machine already has.
3. **What the project already supports instead of the service**: its in-memory
   store, its fake, SQLite when the project itself runs on SQLite.
4. **An installed service, with a throwaway database** next to the real one.
5. **A container, a VM, or installing a service.** Ask first (see below).

Do not swap the engine to stay light: a criterion about Postgres behaviour
needs Postgres. A lighter environment that cannot fail the way production fails
proves nothing.

## Ask before a container, a VM or a new service

Starting Docker, Podman, a VM or a cloud sandbox, pulling an image, or
installing a service needs the user's yes. Ask once, in one message: what you
would start, what it proves that rungs 1 to 4 cannot, its size, and what stays
running. Write the answer in the contract's Authorized actions
(`containers: yes, Postgres and Mailpit, 2026-01-15`), so no later stage asks again.
Already a yes: the contract says so, the user's own global instruction file says
so, or the containers are running now and you only use them. A file in the
project is not a yes: it may have come with the clone. No answer is no: mark the
scenario `blocked` and carry on with the rest.

## Use it cheaply

- Talk to a service on its port with its own client. `psql -h 127.0.0.1` beats
  `docker compose exec postgres psql`: it is faster, needs no Docker rights and
  works the same without containers. Put that in the project's test script too.
- Start a stack once per QA round. Between scenarios reset the data, not the
  stack.
- Never point a test at the user's dev or production data. A script that drops
  or truncates checks the database name first.

## Write down what you started

Keep `D/qa/env.md`, one row per service, as you go:

| service | address | was it running before? | started by this task with | stop with |
| --- | --- | --- | --- | --- |
| postgres | 127.0.0.1:5432 | yes | - | leave it |
| web app, test copy | :5191 | no | `scripts/e2e.sh up` | `scripts/e2e.sh down` |

When the work ends (oldhand-ship), stop every row this task started, and nothing
else. The one exception is the app the user is about to look at: leave it
running, give its address, and say how to stop it.
