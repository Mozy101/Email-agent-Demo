require('dotenv').config();
const { createBot, sendMessage } = require('./services/telegram');
const { getUnreadCount, getUnreadEmails } = require('./services/gmail');
const { runResponseDrafter } = require('./agents/responseDrafter');

const bot = createBot();
console.log('Telegram bot started and listening...');

bot.on('message', async (msg) => {
  const command = msg.text?.trim().toLowerCase();

  if (command === 'check unread') {
    const count = await getUnreadCount();
    if (count === null) return bot.sendMessage(msg.chat.id, 'Failed to fetch unread count.');
    const reply = count === 0 ? 'You have no unread emails.' : `You have ${count} unread emails.`;
    bot.sendMessage(msg.chat.id, reply);

  } else if (command === 'show unread') {
    const emails = await getUnreadEmails(10);
    if (emails === null) return bot.sendMessage(msg.chat.id, 'Failed to fetch emails.');
    if (emails.length === 0) return bot.sendMessage(msg.chat.id, 'You have no unread emails.');

    const lines = [`You have ${emails.length} unread emails.`];
    emails.forEach((email, i) => {
      lines.push(`${i + 1}. ${email.from} - ${email.subject}`);
    });
    bot.sendMessage(msg.chat.id, lines.join('\n'));

  } else if (command === 'draft replies') {
    bot.sendMessage(msg.chat.id, 'Fetching unread emails...');
    const emails = await getUnreadEmails(10);
    if (emails === null) return bot.sendMessage(msg.chat.id, 'Failed to fetch emails.');
    if (emails.length === 0) return bot.sendMessage(msg.chat.id, 'You have no unread emails to draft replies for.');

    bot.sendMessage(msg.chat.id, `Found ${emails.length} unread email(s). Drafting replies...`);
    const summary = await runResponseDrafter(emails);

    const lines = [
      'Drafting complete.',
      `Drafts created: ${summary.drafted}`,
      `Needs human review: ${summary.escalated}`,
      `Errors: ${summary.errors}`,
    ];

    if (summary.escalatedEmails.length > 0) {
      lines.push('');
      lines.push('Escalated emails:');
      summary.escalatedEmails.forEach((e) => lines.push(`- ${e.from} | ${e.subject}`));
    }

    bot.sendMessage(msg.chat.id, lines.join('\n'));

  } else {
    bot.sendMessage(msg.chat.id, 'Available commands: check unread, show unread, draft replies');
  }
});
