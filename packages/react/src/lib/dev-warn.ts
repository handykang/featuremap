/* Source: https://beui.dev/r/code-block (MIT) */
export function devWarn(...args: unknown[]) {
    const meta = import.meta as ImportMeta & { env?: { PROD?: boolean } };
    if (meta.env?.PROD)
        return;
    console.warn(...args);
}
