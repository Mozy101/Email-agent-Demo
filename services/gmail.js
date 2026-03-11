require('dotenv').config();
const { google } = require('googleapis');

function getAuthClient() {
  const auth = new google.auth.OAuth2(
    process.env.GMAIL_CLIENT_ID,
    process.env.GMAIL_CLIENT_SECRET
  );
  auth.setCredentials({ refresh_token: process.env.GMAIL_REFRESH_TOKEN });
  return auth;
}

function extractBody(payload) {
  if (!payload) return '';
  if (payload.body?.data) {
    return Buffer.from(payload.body.data, 'base64').toString('utf-8');
  }
  if (payload.parts) {
    const textPart = payload.parts.find((p) => p.mimeType === 'text/plain');
    const htmlPart = payload.parts.find((p) => p.mimeType === 'text/html');
    const part = textPart || htmlPart;
    if (part?.body?.data) {
      return Buffer.from(part.body.data, 'base64').toString('utf-8');
    }
    for (const part of payload.parts) {
      const body = extractBody(part);
      if (body) return body;
    }
  }
  return '';
}

function getGmailClient() {
  return google.gmail({ version: 'v1', auth: getAuthClient() });
}

async function getUnreadCount() {
  try {
    const gmail = getGmailClient();
    const res = await gmail.users.messages.list({
      userId: process.env.GMAIL_USER,
      q: 'is:unread in:inbox',
      maxResults: 1,
    });
    return res.data.resultSizeEstimate ?? 0;
  } catch (err) {
    console.error('getUnreadCount error:', err.message);
    return null;
  }
}

async function getUnreadEmails(maxResults = 10) {
  try {
    const gmail = getGmailClient();
    const listRes = await gmail.users.messages.list({
      userId: process.env.GMAIL_USER,
      q: 'is:unread in:inbox',
      maxResults,
    });

    const messages = listRes.data.messages || [];
    if (messages.length === 0) return [];

    const emails = await Promise.all(
      messages.map(async ({ id, threadId }) => {
        try {
          const msg = await gmail.users.messages.get({
            userId: process.env.GMAIL_USER,
            id,
            format: 'full',
          });
          const headers = msg.data.payload.headers;
          const get = (name) =>
            headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

          return {
            id,
            threadId,
            from: get('From'),
            subject: get('Subject'),
            body: extractBody(msg.data.payload),
          };
        } catch (err) {
          console.error(`Failed to fetch email ${id}:`, err.message);
          return null;
        }
      })
    );

    return emails.filter(Boolean);
  } catch (err) {
    console.error('getUnreadEmails error:', err.message);
    return null;
  }
}

async function createDraft(to, subject, body, threadId) {
  try {
    const gmail = getGmailClient();
    const from = process.env.GMAIL_USER;
    const lines = [
      `From: ${from}`,
      `To: ${to}`,
      `Subject: ${subject}`,
      'Content-Type: text/plain; charset=utf-8',
      '',
      body,
    ];
    const raw = Buffer.from(lines.join('\r\n')).toString('base64url');
    const res = await gmail.users.drafts.create({
      userId: process.env.GMAIL_USER,
      requestBody: { message: { raw, threadId } },
    });
    return res.data.id;
  } catch (err) {
    console.error('createDraft error:', err.message);
    return null;
  }
}

async function sendDraft(draftId) {
  try {
    const gmail = getGmailClient();
    const res = await gmail.users.drafts.send({
      userId: process.env.GMAIL_USER,
      requestBody: { id: draftId },
    });
    return res.data;
  } catch (err) {
    console.error('sendDraft error:', err.message);
    return null;
  }
}

async function markAsProcessed(emailId) {
  try {
    const gmail = getGmailClient();
    await gmail.users.messages.modify({
      userId: process.env.GMAIL_USER,
      id: emailId,
      requestBody: { removeLabelIds: ['UNREAD'] },
    });
    return true;
  } catch (err) {
    console.error('markAsProcessed error:', err.message);
    return null;
  }
}

module.exports = { getUnreadCount, getUnreadEmails, createDraft, sendDraft, markAsProcessed };
