// A seller's own site with one paid route. Run: npm i express && node server.js
import express from 'express';
import { toll } from '../../packages/toll-middleware/index.js';

const app = express();
app.get('/', (_req, res) => res.send('Maya\'s market data. Humans browse free.'));
app.use('/ev-report', toll({ resource: 'maya-ev-data' })); // AI agents pay $0.02 per request
app.get('/ev-report', (_req, res) => res.json({ title: 'EV charging market, Europe', served_by: 'the seller\'s own server' }));
app.listen(4000, () => console.log('Seller site on http://localhost:4000  (try: curl -i localhost:4000/ev-report)'));
