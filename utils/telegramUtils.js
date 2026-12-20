/**
 * Normalize a Telegram username by trimming whitespace, stripping leading "@",
 * and converting to lowercase.
 *
 * Telegram rules: 5-32 chars, only letters, digits, and underscores.
 */
function normalizeTelegramUsername(input) {
  if (input === null || input === undefined) return null;
  let username = String(input).trim();
  if (!username) return null;

  if (username.startsWith("@")) {
    username = username.slice(1).trim();
  }

  username = username.toLowerCase();
  if (!/^[a-z0-9_]{5,32}$/.test(username)) {
    return null;
  }

  return username;
}

function formatTelegramUsername(username) {
  if (!username) return "";
  return username.startsWith("@") ? username : `@${username}`;
}

module.exports = {
  normalizeTelegramUsername,
  formatTelegramUsername,
};
