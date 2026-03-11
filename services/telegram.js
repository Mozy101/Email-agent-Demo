require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');

function createBot() {
  return new TelegramBot(process.env.TELEGRAM_BOT_TOKEN, { polling: true });
}

async function sendMessage(text) {
  try {
    const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN);
    const res = await bot.sendMessage(process.env.TELEGRAM_CHAT_ID, text);
    return res;
  } catch (err) {
    console.error('sendMessage error:', err.message);
    return null;
  }
}

module.exports = { sendMessage, createBot };
