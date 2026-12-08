/**
 * True when this bundle was built for static hosting (Cloudflare Pages),
 * where no Bun bridge server exists. The Pages build sets VITE_DEMO_STATIC=1;
 * local `bun run dev` never does, so dev behavior is unchanged.
 */
export const STATIC_DEMO = import.meta.env.VITE_DEMO_STATIC === '1'
