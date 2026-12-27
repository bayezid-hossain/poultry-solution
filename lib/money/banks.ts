export type Bank = { code: string; name: string; short: string };

export const BANKS: Bank[] = [
    // State-owned
    { code: "SONALI", name: "Sonali Bank", short: "Sonali" },
    { code: "JANATA", name: "Janata Bank", short: "Janata" },
    { code: "AGRANI", name: "Agrani Bank", short: "Agrani" },
    { code: "RUPALI", name: "Rupali Bank", short: "Rupali" },
    { code: "BASIC", name: "BASIC Bank", short: "Basic" },
    { code: "BDBL", name: "Bangladesh Development Bank", short: "BDBL" },
    // Specialised
    { code: "BKB", name: "Bangladesh Krishi Bank", short: "Krishi" },
    { code: "RAKUB", name: "Rajshahi Krishi Unnayan Bank", short: "Rakub" },
    { code: "PKB", name: "Probashi Kallyan Bank", short: "Probashi" },
    // Private
    { code: "DBBL", name: "Dutch-Bangla Bank", short: "Dutch" },
    { code: "BRAC", name: "BRAC Bank", short: "Brac" },
    { code: "IBBL", name: "Islami Bank Bangladesh", short: "Islami" },
    { code: "CITY", name: "The City Bank", short: "City" },
    { code: "PUBALI", name: "Pubali Bank", short: "Pubali" },
    { code: "ABBL", name: "AB Bank", short: "AB" },
    { code: "ALARAFAH", name: "Al-Arafah Islami Bank", short: "Al-Arafah" },
    { code: "BCBL", name: "Bangladesh Commerce Bank", short: "BCBL" },
    { code: "BANKASIA", name: "Bank Asia", short: "Asia" },
    { code: "BENGAL", name: "Bengal Commercial Bank", short: "Bengal" },
    { code: "CITIZENS", name: "Citizens Bank", short: "Citizens" },
    { code: "COMMUNITY", name: "Community Bank Bangladesh", short: "Community" },
    { code: "DHAKA", name: "Dhaka Bank", short: "Dhaka" },
    { code: "EBL", name: "Eastern Bank", short: "EBL" },
    { code: "EXIM", name: "EXIM Bank (now Sammilito)", short: "EXIM" },
    { code: "FSIBL", name: "First Security Islami Bank (now Sammilito)", short: "First Security" },
    { code: "GIBL", name: "Global Islami Bank (now Sammilito)", short: "Global" },
    { code: "ICBIB", name: "ICB Islamic Bank", short: "ICB Islamic" },
    { code: "IFIC", name: "IFIC Bank", short: "IFIC" },
    { code: "JAMUNA", name: "Jamuna Bank", short: "Jamuna" },
    { code: "MEGHNA", name: "Meghna Bank", short: "Meghna" },
    { code: "MERCANTILE", name: "Mercantile Bank", short: "Mercantile" },
    { code: "MIDLAND", name: "Midland Bank", short: "Midland" },
    { code: "MODHUMOTI", name: "Modhumoti Bank", short: "Modhumoti" },
    { code: "MTB", name: "Mutual Trust Bank", short: "MTB" },
    { code: "NBL", name: "National Bank", short: "National" },
    { code: "NCC", name: "National Credit & Commerce Bank", short: "NCC" },
    { code: "NRB", name: "NRB Bank", short: "NRB" },
    { code: "NRBC", name: "NRBC Bank", short: "NRBC" },
    { code: "ONE", name: "ONE Bank", short: "ONE" },
    { code: "PADMA", name: "Padma Bank", short: "Padma" },
    { code: "PREMIER", name: "The Premier Bank", short: "Premier" },
    { code: "PRIME", name: "Prime Bank", short: "Prime" },
    { code: "SBAC", name: "South Bangla Agriculture & Commerce Bank", short: "SBAC" },
    { code: "SJIBL", name: "Shahjalal Islami Bank", short: "Shahjalal" },
    { code: "SHIMANTO", name: "Shimanto Bank", short: "Shimanto" },
    { code: "SOCIAL", name: "Social Islami Bank (now Sammilito)", short: "Social" },
    { code: "SOUTHEAST", name: "Southeast Bank", short: "Southeast" },
    { code: "STANDARD", name: "Standard Bank", short: "Standard" },
    { code: "TRUST", name: "Trust Bank", short: "Trust" },
    { code: "UNION", name: "Union Bank (now Sammilito)", short: "Union" },
    { code: "UCB", name: "United Commercial Bank", short: "UCB" },
    { code: "UTTARA", name: "Uttara Bank", short: "Uttara" },
    // 2025 merger of First Security Islami, Social Islami, Union, Global Islami and EXIM.
    // The five old banks stay above so older statements still resolve.
    { code: "SAMMILITO", name: "Sammilito Islami Bank", short: "Sammilito" },
    // Foreign
    { code: "SCB", name: "Standard Chartered Bank", short: "StanChart" },
    { code: "HSBC", name: "HSBC", short: "HSBC" },
    { code: "CITIBANK", name: "Citibank N.A.", short: "Citibank" },
    { code: "CEYLON", name: "Commercial Bank of Ceylon", short: "Ceylon" },
    { code: "SBI", name: "State Bank of India", short: "SBI" },
    { code: "HABIB", name: "Habib Bank", short: "Habib" },
    { code: "NBP", name: "National Bank of Pakistan", short: "NBP" },
    { code: "WOORI", name: "Woori Bank", short: "Woori" },
];

export const POPULAR_BANK_CODES = ["DBBL", "BRAC", "IBBL", "SONALI", "CITY", "PUBALI", "BKB"];

const byCode = new Map(BANKS.map((b) => [b.code, b]));
export const bankByCode = (code: string | null | undefined) => (code ? byCode.get(code) : undefined);

export function searchBanks(q: string) {
    const t = q.trim().toLowerCase();
    const match = (b: Bank) => !t || b.name.toLowerCase().includes(t) || b.code.toLowerCase().includes(t) || b.short.toLowerCase().includes(t);
    const popular = POPULAR_BANK_CODES.map((c) => byCode.get(c)!).filter(match);
    const all = BANKS.filter((b) => !POPULAR_BANK_CODES.includes(b.code) && match(b)).sort((a, b) => a.name.localeCompare(b.name));
    return { popular, all };
}

/** Statement bank text: "Dutch", or "Dutch-Brac" when money came from another bank. */
export function statementDescription(bankCode: string, fromBankCode: string | null) {
    const s = (c: string) => bankByCode(c)?.short ?? c;
    return fromBankCode && fromBankCode !== bankCode ? `${s(bankCode)}-${s(fromBankCode)}` : s(bankCode);
}

/** Message "Bank Name" value: "DBBL" or "DBBL (NPSB from BRAC Bank)". */
export function messageBankLine(bankCode: string, fromBankCode: string | null, bankNote: string | null) {
    if (!fromBankCode || fromBankCode === bankCode) return bankCode;
    const from = bankByCode(fromBankCode)?.name ?? fromBankCode;
    return `${bankCode} (${bankNote ? `${bankNote} from ` : "from "}${from})`;
}
