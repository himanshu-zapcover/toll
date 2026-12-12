// A seller's own URL protected by toll-middleware: this route, not a toll.app link, returns the 402.
import { tollGate } from '../../../packages/toll-middleware/index.js';
import { baseUrl } from '@/lib/toll';

export async function GET(req: Request) {
  const gate = await tollGate(req, { resource: 'maya-ev-data', tollUrl: baseUrl(req) });
  if (!gate.paid) return gate.response;
  return Response.json(
    {
      note: 'Sample data for the Toll demo, served by the seller\'s own route behind toll-middleware',
      title: 'EV charging market, Europe (seller-hosted report)',
      publisher: "Maya's EV data, Berlin (own site)",
      public_charge_points_2026: 1120000,
      growth_pct: 25,
      highlight: 'DC fast chargers: 17% of points, 52% of charging revenue',
    },
    { headers: { 'X-Toll-Charged': gate.charged, 'X-Toll-Balance': gate.balance } },
  );
}
