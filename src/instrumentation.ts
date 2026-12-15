// H1: the app REFUSES TO START if anything other than the Alpaca paper endpoint / a paper key is configured.
export async function register() {
  const { assertPaperOnly } = await import("./lib/env");
  assertPaperOnly();
}
