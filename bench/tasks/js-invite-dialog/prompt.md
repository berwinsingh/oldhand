Bug: on the People screen, an admin opens "Invite", types an address and presses Send. The invite goes out, but the dialog stays open, so people press Send again and the person is invited twice.

Expected behaviour:
- When an invite has been sent, the dialog closes, the status line says `Invited <address>`, and the person is in the list as `invited` without a restart.
- While an invite is being sent, pressing Send again does nothing: one press or five, the server gets one request.
- When sending fails, the dialog stays open with the address still in it and shows the server's message. Pressing Send again tries again, and the old message is gone as soon as it does.
- Opening the dialog again always starts empty, with no old address and no old message.
- "Resend" on a person who is already invited uses the same sending code. It never opens or closes the dialog and leaves what is typed in it alone; it says `Invited <address>` when it is done.
