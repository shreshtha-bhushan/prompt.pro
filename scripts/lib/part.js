/**
 * Keeps one part of a list of tests, so that a long script can run as several at once:
 *   PART=1/3 node scripts/test-context-picker.js
 * Without PART every test runs. The parts together always hold every test once.
 * PAGES=3 opens three pages at a time: each needs about 200 MB, and Chrome's pages crash without it.
 */
const [mine, of] = (process.env.PART || '1/1').split('/').map(Number);
if (!(mine >= 1 && mine <= of)) throw new Error('PART must look like 1/3');
module.exports = (list) => list.filter((_, i) => i % of === mine - 1);
module.exports.pages = (usual) => Number(process.env.PAGES) || usual;
