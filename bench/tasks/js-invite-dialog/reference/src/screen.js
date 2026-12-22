// The People screen: its state and what each action does to it.
export function createScreen(server) {
  const state = {
    people: [],
    dialog: { open: false, email: "", error: "" },
    sending: false,
    status: "",
  };
  let pending = Promise.resolve();

  async function refresh() {
    state.people = await server.listPeople();
  }

  // Sends one invite and shows the result in the list. The dialog's Send and the list's Resend both come
  // through here; each decides for itself what happens to the dialog. Throws the server's error.
  async function sendInvite(email) {
    await server.sendInvite(email);
    state.status = `Invited ${email}`;
    await refresh();
  }

  async function sendFromDialog() {
    const dialog = state.dialog;
    state.sending = true;
    dialog.error = "";
    try {
      await sendInvite(dialog.email.trim());
      dialog.open = false;
    } catch (error) {
      dialog.error = error.message;
    }
    state.sending = false;
  }

  async function resendTo(email) {
    try {
      await sendInvite(email);
    } catch (error) {
      state.status = error.message;
    }
  }

  function track(work) {
    pending = Promise.all([pending, work]);
    return work;
  }

  return {
    state,
    start: () => track(refresh()),
    openInvite() {
      if (!state.dialog.open) state.dialog = { open: true, email: "", error: "" };
    },
    typeAddress(text) {
      if (state.dialog.open) state.dialog.email += text;
    },
    cancel() {
      state.dialog.open = false;
    },
    send() {
      if (state.dialog.open && !state.sending) return track(sendFromDialog());
    },
    resend(email) {
      if (state.people.some((p) => p.email === email && p.status === "invited")) return track(resendTo(email));
    },
    idle: async () => {
      let seen;
      do {
        seen = pending;
        await seen;
      } while (seen !== pending);
    },
  };
}
