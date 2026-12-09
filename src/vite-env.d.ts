/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __DEMO_MODE__: boolean;

declare module '../../server/index.mjs' {
  export function initServer(): Promise<void>;
  export function handleRequest(req: unknown, res: unknown): Promise<void>;
}
