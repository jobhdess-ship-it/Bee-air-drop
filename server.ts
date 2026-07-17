import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import TelegramBot from "node-telegram-bot-api";
import dotenv from "dotenv";

dotenv.config();

const token = process.env.TELEGRAM_BOT_TOKEN || "8945060776:AAGYSTjnzhGK2Z48yruNBkDvE5dA-rKjafU";
const webAppUrl = process.env.WEBAPP_URL || "https://ais-pre-j5theapxwtr6r7hycl2y6t-370307513775.us-east1.run.app";

// Initialize Telegram Bot
let bot: TelegramBot | null = null;
try {
  bot = new TelegramBot(token, { polling: true });

  bot.onText(/\/start(.*)/, (msg, match) => {
    const chatId = msg.chat.id;
    const refCode = match ? match[1].trim() : '';

    const webAppUrlWithRef = refCode ? `${webAppUrl}?startapp=${refCode}` : webAppUrl;

    bot?.sendMessage(chatId, "Welcome to the Bee Airdrop! 🐝\n\nTap the button below to start mining $BEE and earn rewards.", {
      reply_markup: {
        inline_keyboard: [
          [{ text: "Start Mining ⛏️", web_app: { url: webAppUrlWithRef } }]
        ]
      }
    });
  });

  bot.on('message', (msg) => {
    if (msg.text && !msg.text.startsWith('/start')) {
      bot?.sendMessage(msg.chat.id, "Use the button below to open the Bee Airdrop Mini App!", {
        reply_markup: {
          inline_keyboard: [
            [{ text: "Open App 🐝", web_app: { url: webAppUrl } }]
          ]
        }
      });
    }
  });
  console.log("Telegram Bot started successfully!");
} catch (err) {
  console.error("Failed to start Telegram Bot:", err);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
