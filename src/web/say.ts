// Answers to the pages.
/** An answer the page shows as it is. */
export class Say extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
