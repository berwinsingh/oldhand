// The server side of the People screen, in memory. Every call takes a moment, like a real one.
export function createServer({ delay = 20 } = {}) {
  const people = [{ email: "ana@example.test", status: "active" }];
  const refused = new Set();
  let requests = 0;

  const later = () => new Promise((done) => setTimeout(done, delay));

  return {
    get requests() {
      return requests;
    },
    async listPeople() {
      await later();
      return people.map((p) => ({ ...p }));
    },
    async sendInvite(email) {
      requests += 1;
      await later();
      if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new Error("That is not an email address");
      if (email.endsWith("@blocked.test") && !(email.includes("once") && refused.has(email))) {
        refused.add(email);
        throw new Error("The mail server refused " + email);
      }
      if (!people.some((p) => p.email === email)) people.push({ email, status: "invited" });
      return { email };
    },
  };
}
