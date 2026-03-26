'use strict';

const { MongoClient } = require('mongodb');
require('dotenv').config();

// MongoDB Configuration
const uri = process.env.MONGODB_URI;
let client = null;
let db = null;
let collection = null;

async function connectToMongo() {
    if (!client) {
        client = new MongoClient(uri);
        await client.connect();
        db = client.db('unilights');
        collection = db.collection('policies');
        console.log('✅ Connected to MongoDB Policies collection');
    }
}

/**
 * Fetches relevant policy information based on simple keyword matching.
 * @param {string} query - The customer's question.
 * @returns {string} - Cleaned policy text to provide as context to Claude.
 */
async function getPolicyData(query) {
    try {
        await connectToMongo();
        
        const keywords = ['return', 'exchange', 'privacy', 'terms', 'disclaimer', 'shipping', 'refund', 'cancellation'];
        const foundKeywords = keywords.filter(k => query.toLowerCase().includes(k));

        if (foundKeywords.length === 0) {
            // Default to returning everything for small policy sets, 
            // or just the most common ones.
            const allPolicies = await collection.find({}).toArray();
            let context = "=== COMPANY POLICIES ===\n";
            allPolicies.forEach(p => {
                context += `[${p.title}]\n${p.content}\n\n`;
            });
            return context;
        }

        // Search for specific policies matching the keywords
        const regex = new RegExp(foundKeywords.join('|'), 'i');
        const searchResults = await collection.find({
            $or: [
                { title: { $regex: regex } },
                { content: { $regex: regex } }
            ]
        }).toArray();

        if (searchResults.length === 0) return "No specific company policy found for this query.";

        let context = "=== RELEVANT COMPANY POLICIES ===\n";
        searchResults.forEach(p => {
            context += `[${p.title}]\n${p.content}\n\n`;
        });

        return context;
    } catch (err) {
        console.error('❌ MongoDB Policy Lookup Error:', err);
        return "Error fetching company data.";
    }
}

module.exports = { getPolicyData };
