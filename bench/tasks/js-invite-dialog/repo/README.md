# People screen

A terminal screen for managing who has access. It has no dependencies.

    node bin/people.js             start it (type a command, press Enter)
    node --test                    run the tests

| command | does |
| --- | --- |
| `invite` | open the invite dialog |
| `type <text>` | type into the dialog's address field |
| `send` | press Send |
| `cancel` | close the dialog |
| `resend <address>` | send the invite of an invited person again |
| `wait` | wait until nothing is being sent |
| `show` | print the screen |
| `requests` | print how many requests the server has had |
| `quit` | stop |

`src/screen.js` holds the state and what each command does, `src/view.js` draws it, and
`src/server.js` is the server the screen talks to. The server is slow on purpose, and it
refuses any address at `blocked.test`. `blocked.test` addresses that contain `once` are
refused only the first time.
