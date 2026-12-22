// Draws the state as text. It decides nothing: everything it shows is in the state.
export function render(state) {
  const lines = ["People", ...state.people.map((p) => `  ${p.email} (${p.status})`)];
  if (state.dialog.open) {
    lines.push("[ Invite someone ]", `  Address: ${state.dialog.email}`);
    if (state.dialog.error) lines.push(`  ! ${state.dialog.error}`);
    lines.push(state.sending ? "  (sending)" : "  <Send> <Cancel>");
  }
  if (state.status) lines.push(`* ${state.status}`);
  return lines.join("\n");
}
