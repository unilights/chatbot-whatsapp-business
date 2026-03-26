'use strict';
require('dotenv').config();
const { MongoClient } = require('mongodb');

// MongoDB Configuration
const uri = process.env.MONGODB_URI;
const S3_BASE_URL = process.env.S3_IMAGE_BASE_URL || 'https://your-bucket.s3.amazonaws.com/products';
let client = null;
let db = null;
let collection = null;

/**
 * Connect to MongoDB and return the collection handle.
 */
async function getCollection() {
    if (!client) {
        client = new MongoClient(uri);
        await client.connect();
        db = client.db(); // Uses default DB from URI
        collection = db.collection('products');
        console.log('[MongoDB] Connected to Atlas "products" collection.');
    }
    return collection;
}

/**
 * Searches MongoDB for products relevant to the user query.
 * Uses a simple keyword-based filter on Name, Description, and Category.
 */
async function getMongoProductData(customerQuestion) {
    try {
        const col = await getCollection();
        const q = customerQuestion.toLowerCase();
        
        // Split query into keywords (longer than 2 chars)
        const keywords = q.split(/\s+/).filter(w => w.length > 2);
        
        if (keywords.length === 0) return '';

        // Simple OR search across searchable fields
        const searchConditions = keywords.map(kw => ({
            $or: [
                { name: { $regex: kw, $options: 'i' } },
                { description: { $regex: kw, $options: 'i' } },
                { category_l3: { $regex: kw, $options: 'i' } },
                { product_code: { $regex: kw, $options: 'i' } },
                { keywords: { $regex: kw, $options: 'i' } }
            ]
        }));

        const cursor = col.find({ $or: searchConditions }).limit(10);
        const results = await cursor.toArray();

        if (results.length === 0) return '';

        let text = '=== PRODUCT CATALOG (FROM DATABASE) ===\n';
        results.forEach(p => {
            const s3ImageUrl = `${S3_BASE_URL}/${p.product_code}/1.jpg`;
            text += `- ${p.name} (Code: ${p.product_code}): ${p.description}\n`;
            text += `  Price: ${p.price_inr} | Power: ${p.input_power_watts} | Color: ${p.color_temp}\n`;
            text += `  Specs: ${p.ip_rating}, ${p.beam_angle}, CRI: ${p.cri}, Warranty: ${p.warranty}\n`;
            text += `  Image: ${s3ImageUrl}\n\n`;
        });

        return text;
    } catch (err) {
        console.error('[MongoDB] Error querying products:', err);
        return '';
    }
}

module.exports = { getMongoProductData };
