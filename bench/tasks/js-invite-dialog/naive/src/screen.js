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

  // Sends one invite. The dialog's Send and the list's Resend both come through here.
  async function sendInvite(email) {
    state.sending = true;
    try {
      await server.sendInvite(email);
      state.status = `Invited ${email}`;
      state.dialog.open = false;
    } catch (error) {
      state.dialog.error = error.message;
    }
    state.sending = false;
  }

  function track(work) {
    pending = Promise.all([pending, work]);
    return work;
  }

  return {
    state,
    start: () => track(refresh()),
    openInvite() {
      state.dialog.open = true;
    },
    typeAddress(text) {
      if (state.dialog.open) state.dialog.email += text;
    },
    cancel() {
      state.dialog.open = false;
    },
    send() {
      if (state.dialog.open) return track(sendInvite(state.dialog.email.trim()));
    },
    resend(email) {
      if (state.people.some((p) => p.email === email && p.status === "invited")) return track(sendInvite(email));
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
