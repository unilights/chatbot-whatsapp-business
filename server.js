'use strict';
require('dotenv').config();

const express = require('express');
const WhatsappCloud = require('./index.js');
const { getPolicyData } = require('./services/mongoPolicies.js');
const { getMongoProductData } = require('./services/mongoProducts.js');
const { askClaude } = require('./services/claudeAI.js');

const app = express();
app.use(express.json());

// Initialise the WhatsApp Cloud API wrapper
const Whatsapp = new WhatsappCloud({
    accessToken: process.env.WA_TOKEN,
    senderPhoneNumberId: process.env.WA_PHONE_ID,
    WABA_ID: process.env.WA_WABA_ID,
    graphAPIVersion: 'v21.0',
});

// Track processed message IDs to avoid handling duplicates
// (Meta sometimes retries webhook deliveries)
const processedMessageIds = new Set();

// ─────────────────────────────────────────────────────────────
// GET /webhook — one-time verification by Meta Developer Portal
// ─────────────────────────────────────────────────────────────
app.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === process.env.VERIFY_TOKEN) {
        console.log('[Webhook] Verification successful.');
        return res.status(200).send(challenge);
    }

    console.warn('[Webhook] Verification failed. Check your VERIFY_TOKEN.');
    return res.sendStatus(403);
});

// ─────────────────────────────────────────────────────────────
// POST /webhook — every incoming customer message arrives here
// ─────────────────────────────────────────────────────────────
app.post('/webhook', (req, res) => {
    // Always respond 200 immediately so Meta does not retry the delivery.
    // All actual processing happens asynchronously below.
    res.sendStatus(200);

    handleIncomingMessage(req.body).catch((err) => {
        console.error('[Handler] Uncaught error:', err);
    });
});

async function handleIncomingMessage(body) {
    let parsedMessage;

    try {
        parsedMessage = Whatsapp.parseMessage(body);
    } catch (err) {
        // Invalid payload or message not for this WABA — ignore silently
        console.warn('[Parser] Ignored payload:', err.message);
        return;
    }

    // Ignore delivery/read status notifications — only handle real messages
    if (!parsedMessage.isMessage) {
        return;
    }

    const incomingMessage = parsedMessage.message;
    const messageId = incomingMessage.message_id;
    const recipientPhone = incomingMessage.from.phone;
    const customerName = incomingMessage.from.name || 'Customer';
    const messageType = incomingMessage.type;

    // Skip already-processed messages (duplicate webhook delivery protection)
    if (processedMessageIds.has(messageId)) {
        console.log(`[Handler] Duplicate message ${messageId} — skipped.`);
        return;
    }
    processedMessageIds.add(messageId);

    // Keep the set from growing forever — trim oldest entries after 500
    if (processedMessageIds.size > 500) {
        const first = processedMessageIds.values().next().value;
        processedMessageIds.delete(first);
    }

    // Only handle plain text messages for now
    // (audio, image, etc. are ignored with a polite reply)
    if (messageType !== 'text_message') {
        console.log(`[Handler] Unsupported message type: ${messageType}`);
        await Whatsapp.sendText({
            recipientPhone,
            message: 'Sorry, I can only read text messages right now. Please type your question.',
        });
        return;
    }

    const customerText = incomingMessage.text?.body;
    if (!customerText) return;

    console.log(`[Handler] Message from ${customerName} (${recipientPhone}): ${customerText}`);

    // Mark the message as read (shows double blue tick on customer's phone)
    await Whatsapp.markMessageAsRead({ message_id: messageId }).catch(() => {});

    try {
        // 2. FETCH CONTEXT (Parallel from MongoDB: Products AND Policies)
        const [policyData, productData] = await Promise.all([
            getPolicyData(customerText).catch(() => ''),
            getMongoProductData(customerText).catch(() => '')
        ]);

        const combinedContext = `${policyData}\n\n${productData}`.trim();

        // 2. Ask Claude with the combined company data + customer question
        const claudeReply = await askClaude(combinedContext, customerName, customerText);

        // 3. Send Claude's reply back to the customer on WhatsApp
        await Whatsapp.sendText({
            recipientPhone,
            message: claudeReply,
        });

        console.log(`[Handler] Reply sent to ${recipientPhone}.`);
    } catch (err) {
        console.error('[Handler] Error generating reply:', err);

        // Send a fallback message so the customer is not left hanging
        await Whatsapp.sendText({
            recipientPhone,
            message: 'Sorry, I am having trouble right now. Please try again in a moment.',
        }).catch(() => {});
    }
}

// ─────────────────────────────────────────────────────────────
// Start server
// ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`[Server] Running on port ${PORT}`);
    console.log(`[Server] Webhook URL: http://localhost:${PORT}/webhook`);
});
