/** Western grouping, as in the officers' message: 100,000. */
export const taka = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** Bangladeshi grouping for on-screen amounts: ৳1,00,000. */
export const takaBD = (n: number) => `৳${Math.abs(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
export const ddmmyyyy = (d: Date) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
/** Short form for chips: ৳7.39L (lakh), ৳87.9K, ৳950. Sign dropped. */
export const takaShort = (n: number) => {
    const a = Math.abs(n);
    const trim = (x: number, d: number) => String(Number(x.toFixed(d)));
    if (a >= 100000) return `৳${trim(Math.floor((a / 100000) * 100) / 100, 2)}L`;
    if (a >= 1000) return `৳${trim(a / 1000, 1)}K`;
    return `৳${Math.round(a)}`;
};
