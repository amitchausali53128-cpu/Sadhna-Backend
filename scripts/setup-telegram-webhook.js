require("dotenv").config();

const { callTelegramApi } = require("../services/telegramService");

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--info") args.info = true;
    else if (arg === "--delete") args.delete = true;
    else if (arg === "--url" && argv[i + 1]) {
      args.url = argv[++i];
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const me = await callTelegramApi("getMe");
  console.log(`Bot verified: @${me.username} (id: ${me.id}, name: ${me.first_name})`);

  if (args.delete) {
    await callTelegramApi("deleteWebhook", { drop_pending_updates: false });
    console.log("Webhook deleted.");
  } else if (args.url) {
    const webhookUrl = args.url.endsWith("/api/telegram/webhook")
      ? args.url
      : `${args.url.replace(/\/+$/, "")}/api/telegram/webhook`;

    const payload = {
      url: webhookUrl,
      allowed_updates: ["message"],
    };
    if (process.env.TELEGRAM_WEBHOOK_SECRET) {
      payload.secret_token = process.env.TELEGRAM_WEBHOOK_SECRET;
    }

    await callTelegramApi("setWebhook", payload);
    console.log(`Webhook registered: ${webhookUrl}`);
  }

  const info = await callTelegramApi("getWebhookInfo");
  console.log("Current webhook info:", {
    url: info.url || "(none)",
    pending_update_count: info.pending_update_count,
    last_error_message: info.last_error_message || null,
  });
}

main().catch((err) => {
  console.error("Telegram setup error:", err.message);
  process.exit(1);
});
