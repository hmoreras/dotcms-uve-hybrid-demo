import type { IncomingMessage, ServerResponse } from 'node:http';

export interface Pim {
  find(sku: string): Record<string, unknown> | undefined;
  handle(req: IncomingMessage, res: ServerResponse, path: string): boolean;
}

export function createPim(data: Record<string, unknown>, apiKey: string): Pim;
