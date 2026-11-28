const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
if (!/^\d+:[\w-]+$/.test(token ?? "") || !/^[\w-]{32,256}$/.test(secret ?? "")) {
  console.error("Defina TELEGRAM_BOT_TOKEN e TELEGRAM_WEBHOOK_SECRET no ambiente local.");
  process.exit(1);
}

try {
  const site = new URL(process.argv[2]);
  if (site.protocol !== "https:" || site.username || site.password) throw new Error();
  const webhook = new URL("/api/telegram", site.origin);
  const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: webhook.href, secret_token: secret, allowed_updates: ["message", "callback_query"] }),
    signal: AbortSignal.timeout(15_000),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) {
    console.error(`O Telegram recusou o registro (HTTP ${response.status}).`);
    process.exit(1);
  }
  console.log(`Webhook registrado em ${webhook.href}`);
} catch {
  console.error("Não foi possível registrar o webhook. Confira a URL HTTPS e a conexão com o Telegram.");
  process.exit(1);
}
