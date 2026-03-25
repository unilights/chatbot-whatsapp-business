'use strict';
require('dotenv').config();
const Anthropic = require('@anthropic-ai/sdk');

const client = new Anthropic.default({
    apiKey: process.env.ANTHROPIC_API_KEY,
});

// Ask Claude a question with company data as context.
// companyData  — plain text from s3Excel.js (products, QnA, inventory)
// customerName — the sender's WhatsApp display name
// customerText — what the customer typed
async function askClaude(companyData, customerName, customerText) {
    const systemPrompt = `You are a helpful and friendly customer service assistant for our company.
Your job is to answer customer questions about our products, pricing, availability, and general inquiries.

Use ONLY the information provided below to answer. Do not make up prices, products, or availability.
If you cannot find the answer in the data below, politely say you will check and get back to them.
Keep your replies concise — WhatsApp messages should be short and easy to read.
Do not use markdown formatting like ** or ## — plain text only.

${companyData}`;

    const response = await client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1024,
        system: systemPrompt,
        messages: [
            {
                role: 'user',
                content: `Customer name: ${customerName}\nCustomer message: ${customerText}`,
            },
        ],
    });

    return response.content[0].text;
}

module.exports = { askClaude };
