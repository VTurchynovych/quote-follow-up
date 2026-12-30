const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { reviewBatch } = require('./policy.js');
const src = process.argv[2] || join(__dirname, '../examples/batch.json');
const data = JSON.parse(readFileSync(src, 'utf8'));
console.log(JSON.stringify(reviewBatch(data), null, 2));
