require('dotenv').config();
const Anthropic = require('@anthropic-ai/sdk');
const { createDraft } = require('../services/gmail');
const kb = require('../knowledge/client_kb.json');

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

function hasEscalationTrigger(text) {
  const lower = text.toLowerCase();
  return kb.escalation_triggers.some((trigger) => lower.includes(trigger.toLowerCase()));
}

function buildSystemPrompt() {
  const faq = kb.common_questions
    .map((q) => `Q: ${q.question}\nA: ${q.answer}`)
    .join('\n\n');

  return `You are an email assistant for ${kb.business_name}.
${kb.business_description}

Tone: ${kb.tone}
Business hours: ${kb.business_hours}

Frequently asked questions:
${faq}

Rules:
- Write only the reply body text, nothing else (no subject line, no "From:", no greeting header)
- Start with a greeting like "Hi," or "Hello,"
- Match the tone described above
- If the email matches a common question, use that answer
- If unsure how to answer, say someone will follow up within 1 business day
- Do not invent facts about the business
- End with this signature exactly:
${kb.signature}`;
}

async function draftReply(email) {
  const userPrompt = `Draft a reply to this email:

From: ${email.from}
Subject: ${email.subject}

${email.body}`;

  const message = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 1024,
    system: buildSystemPrompt(),
    messages: [{ role: 'user', content: userPrompt }],
  });

  return message.content[0].text;
}

async function runResponseDrafter(emails) {
  const summary = {
    drafted: 0,
    escalated: 0,
    errors: 0,
    draftedEmails: [],
    escalatedEmails: [],
  };

  for (const email of emails) {
    const triggerFound = hasEscalationTrigger(email.subject + ' ' + email.body);

    if (triggerFound) {
      summary.escalated++;
      summary.escalatedEmails.push({ id: email.id, from: email.from, subject: email.subject });
      continue;
    }

    try {
      const replyBody = await draftReply(email);
      const replySubject = email.subject.startsWith('Re:')
        ? email.subject
        : `Re: ${email.subject}`;

      const draftId = await createDraft(email.from, replySubject, replyBody, email.threadId);

      if (draftId) {
        summary.drafted++;
        summary.draftedEmails.push({ id: email.id, from: email.from, subject: email.subject, draftId });
      } else {
        summary.errors++;
      }
    } catch (err) {
      console.error(`Error drafting reply for email ${email.id}:`, err.message);
      summary.errors++;
    }
  }

  return summary;
}

module.exports = { runResponseDrafter };
