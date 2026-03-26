'use strict';

require('dotenv').config();
const readline = require('readline');
const { getPolicyData } = require('./services/mongoPolicies.js');
const { getMongoProductData } = require('./services/mongoProducts.js');
const { askClaude } = require('./services/claudeAI.js');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const customerName = 'Developer (Simulator)';

/**
 * Terminal-based Bot Simulator
 * Replicates the logic in server.js without needing WhatsApp credentials.
 */
async function runSimulator() {
    console.clear();
    console.log('='.repeat(60));
    console.log('      🚀 UNILIGHTS BOT SIMULATOR (CLI VERSION) 🚀      ');
    console.log('   (Test your AI response logic without WhatsApp)    ');
    console.log('='.repeat(60));
    console.log('\nType "exit" to quit.\n');

    const chatLoop = () => {
        rl.question('👤 CUSTOMER: ', async (customerText) => {
            if (customerText.toLowerCase() === 'exit') {
                console.log('\n😴 Simulator turning off...');
                rl.close();
                process.exit(0);
            }

            console.log('\n💡 [Thinking...] Searching MongoDB clusters...');

            try {
                // Same logic as handleIncomingMessage in server.js
                const [policyData, productData] = await Promise.all([
                    getPolicyData(customerText).catch(() => ''),
                    getMongoProductData(customerText).catch(() => '')
                ]);

                const combinedContext = `${policyData}\n\n${productData}`.trim();
                
                // Show debug info (optional)
                // console.log(`🔍 [Context Debug]: Found ${combinedContext.length} chars of data.`);

                const botReply = await askClaude(combinedContext, customerName, customerText);

                console.log(`\n🤖 BOT (Claude): \n${botReply}\n`);
                console.log('-'.repeat(60));
                
                chatLoop(); // Recursive loop
            } catch (err) {
                console.error('❌ Error generating reply:', err.message);
                chatLoop();
            }
        });
    };

    chatLoop();
}

runSimulator().catch(err => {
    console.error('💥 Simulator Start Error:', err);
    process.exit(1);
});
