'use strict';
require('dotenv').config();
const { S3Client, GetObjectCommand } = require('@aws-sdk/client-s3');
const XLSX = require('xlsx');

const s3 = new S3Client({
    region: process.env.AWS_REGION,
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});

// Cache so we don't hit S3 on every single customer message
let cachedData = null;
let cacheTimestamp = null;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

// Convert S3 response stream to a Node.js Buffer
async function streamToBuffer(stream) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        stream.on('data', (chunk) => chunks.push(chunk));
        stream.on('end', () => resolve(Buffer.concat(chunks)));
        stream.on('error', reject);
    });
}

// Download the Excel file from S3 and parse all 3 sheets
async function fetchFromS3() {
    const command = new GetObjectCommand({
        Bucket: process.env.AWS_BUCKET,
        Key: process.env.AWS_EXCEL_KEY,
    });

    const response = await s3.send(command);
    const buffer = await streamToBuffer(response.Body);
    const workbook = XLSX.read(buffer, { type: 'buffer' });

    // Parse each sheet into an array of objects
    // XLSX.utils.sheet_to_json uses the first row as column headers automatically
    const products = workbook.SheetNames.includes('Products')
        ? XLSX.utils.sheet_to_json(workbook.Sheets['Products'])
        : [];

    const qna = workbook.SheetNames.includes('QnA')
        ? XLSX.utils.sheet_to_json(workbook.Sheets['QnA'])
        : [];

    const inventory = workbook.SheetNames.includes('Inventory')
        ? XLSX.utils.sheet_to_json(workbook.Sheets['Inventory'])
        : [];

    return { products, qna, inventory };
}

// Search products, QnA, and inventory for rows relevant to the customer's question.
// This prevents sending the entire Excel to Claude on every message (saves tokens + cost).
function filterRelevantData(data, customerQuestion) {
    const q = customerQuestion.toLowerCase();
    const keywords = q.split(/\s+/).filter((w) => w.length > 2); // ignore short words

    const matchesKeyword = (text) => {
        if (!text) return false;
        const t = String(text).toLowerCase();
        return keywords.some((kw) => t.includes(kw));
    };

    const relevantProducts = data.products.filter(
        (row) =>
            matchesKeyword(row.ProductName) ||
            matchesKeyword(row.Description) ||
            matchesKeyword(row.Category)
    );

    const relevantQnA = data.qna.filter(
        (row) =>
            matchesKeyword(row.Question) ||
            matchesKeyword(row.Answer) ||
            matchesKeyword(row.Category)
    );

    const relevantInventory = data.inventory.filter((row) =>
        matchesKeyword(row.ProductCode)
    );

    // If nothing matched, fall back to sending everything
    // (better to send all than to leave Claude with nothing to work with)
    return {
        products: relevantProducts.length > 0 ? relevantProducts : data.products,
        qna: relevantQnA.length > 0 ? relevantQnA : data.qna,
        inventory: relevantInventory.length > 0 ? relevantInventory : data.inventory,
    };
}

// Format the structured data as readable plain text for Claude's system prompt
function formatDataAsText(data) {
    let text = '';

    if (data.products.length > 0) {
        text += '=== PRODUCT CATALOG ===\n';
        data.products.forEach((p) => {
            text += `- ${p.ProductName || ''}: ${p.Description || ''} | Price: ${p.Price || ''} ${p.Unit || ''} | Category: ${p.Category || ''}\n`;
        });
        text += '\n';
    }

    if (data.qna.length > 0) {
        text += '=== FREQUENTLY ASKED QUESTIONS ===\n';
        data.qna.forEach((q) => {
            text += `Q: ${q.Question || ''}\nA: ${q.Answer || ''}\n\n`;
        });
    }

    if (data.inventory.length > 0) {
        text += '=== INVENTORY STATUS ===\n';
        data.inventory.forEach((i) => {
            text += `- ${i.ProductCode || ''}: Available: ${i.Available || ''} | Location: ${i.Location || ''}\n`;
        });
    }

    return text;
}

// Main exported function — call this from server.js
async function getCompanyData(customerQuestion) {
    const now = Date.now();
    const cacheExpired = !cacheTimestamp || now - cacheTimestamp > CACHE_TTL_MS;

    if (cacheExpired || !cachedData) {
        console.log('[S3] Fetching fresh Excel data from S3...');
        cachedData = await fetchFromS3();
        cacheTimestamp = now;
        console.log(
            `[S3] Loaded: ${cachedData.products.length} products, ${cachedData.qna.length} QnAs, ${cachedData.inventory.length} inventory rows`
        );
    } else {
        console.log('[S3] Using cached Excel data.');
    }

    const filtered = filterRelevantData(cachedData, customerQuestion);
    return formatDataAsText(filtered);
}

module.exports = { getCompanyData };
