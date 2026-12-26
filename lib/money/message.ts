import { messageBankLine } from "./banks";
import { ddmmyyyy, taka } from "./format";

export type EntryMessageInput = {
    date: Date; farmerCode: string | null; accountName: string; amount: number;
    bankCharge: number | null; bankCode: string; fromBankCode: string | null; bankNote: string | null;
    branchName: string | null; purpose: "broiler_sale" | "security_money";
};

/** The officers' deposit message. Every line is always present. */
export function entryMessage(i: EntryMessageInput): string {
    return [
        `Date : ${ddmmyyyy(i.date)}`,
        `Farmer's Code : ${i.farmerCode ?? ""}`,
        `Account Name : ${i.accountName}`,
        `Amount : ${taka(i.amount)} tk`,
        `Bank Charge : ${i.bankCharge ? taka(i.bankCharge) : ""}`,
        `Bank Name : ${messageBankLine(i.bankCode, i.fromBankCode, i.bankNote)}`,
        `Branch Name: ${i.branchName ?? ""}`,
        `Purpose : ${i.purpose === "broiler_sale" ? "Broiler sale" : "Security money"}.`,
    ].join("\n");
}
