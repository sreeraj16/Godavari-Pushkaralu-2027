/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __DEMO_MODE__: boolean;
declare const __ASSISTANT_ENABLED__: boolean;
declare const __INTEL_ENABLED__: boolean;
declare const __CROWD_ENABLED__: boolean;
declare const __TRAFFIC_ENABLED__: boolean;
declare const __AMBULANCE_ENABLED__: boolean;
declare const __FAMILY_QR_V2__: boolean;
declare const __FOLLOWUP_ENABLED__: boolean;
declare const __GPS_CROWD_ENABLED__: boolean;
declare const __I18N_V2__: boolean;
declare const __SUPABASE_URL__: string;
declare const __SUPABASE_KEY__: string;

declare module '../../server/index.mjs' {
  export function initServer(): Promise<void>;
  export function handleRequest(req: unknown, res: unknown): Promise<void>;
}

declare module '../../server/intelEngine.mjs' {
  export function classifyIncidentText(description?: string, requestedCategory?: string, requestedSeverity?: string, source?: string): { category: string; severity: string };
  export function computeIncidentPriorityScore(incident: Record<string, unknown>, nowMs?: number): number;
  export function computeBackoffDelayMs(attempts: number, baseMs?: number, maxMs?: number, rng?: () => number): number;
  export function enqueueOutboxEvent(db: Record<string, unknown>, opts: Record<string, unknown>): { deduplicated: boolean; row: Record<string, unknown> };
  export function processOutboxEvents(db: Record<string, unknown>, opts?: Record<string, unknown>): { delivered: number; retried: number; deadLettered: number };
  export function computeRoadNetworkRoutes(roads: unknown[], fromLat: number, fromLng: number, toLat: number, toLng: number): Record<string, unknown>;
}
