/** Western grouping, as in the officers' message: 100,000. */
export const taka = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Bangladeshi grouping for on-screen amounts: ৳1,00,000. */
export const takaBD = (n: number) => `৳${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
export const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
