'use strict';

require('dotenv').config();
const { getPolicyData } = require('./services/mongoPolicies.js');
const { getMongoProductData } = require('./services/mongoProducts.js');

async function testRAG() {
    const testQueries = [
        "What is your return policy?",
        "Tell me about the Zoom Spot",
        "How much does the Down Focus cost and what is your privacy policy?",
        "Do you have any 3W lights?"
    ];

    console.log("🔍 STARTING RAG VERIFICATION TEST...");
    console.log("=".repeat(50));

    for (const query of testQueries) {
        console.log(`\n📥 QUERY: "${query}"`);
        
        try {
            const [policyData, productData] = await Promise.all([
                getPolicyData(query),
                getMongoProductData(query)
            ]);

            console.log("\n📄 POLICY CONTEXT FOUND:");
            console.log(policyData || "(None)");

            console.log("\n📦 PRODUCT CONTEXT FOUND:");
            console.log(productData || "(None)");

            console.log("-".repeat(50));
        } catch (err) {
            console.error(`❌ Error testing query "${query}":`, err);
        }
    }

    console.log("\n✅ RAG VERIFICATION COMPLETE.");
    process.exit(0);
}

testRAG().catch(err => {
    console.error("💥 Fatal Test Error:", err);
    process.exit(1);
});
