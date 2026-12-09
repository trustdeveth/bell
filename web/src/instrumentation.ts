// Warm the board (prices, vol, last closes) and start the background loops when the server boots.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") (await import("./lib/server/board")).warmBoard();
}
