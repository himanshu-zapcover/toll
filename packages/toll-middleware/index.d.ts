export type TollOptions = { resource: string; tollUrl?: string };
export function tollCheck(o: TollOptions & { authorization?: string | null }): Promise<{ paid: boolean; status: number; body: Record<string, unknown> }>;
export function toll(o: TollOptions): (req: { headers: Record<string, string | string[] | undefined> }, res: any, next: () => void) => Promise<void>;
export function tollGate(request: Request, o: TollOptions): Promise<{ paid: true; charged: string; balance: string } | { paid: false; response: Response }>;
