import type { inferRouterOutputs } from "@trpc/server";
import type { LedgerEntry } from "../../../feed-reminder-up/modules/money/lib/ledger";
import type { AppRouter } from "../../../feed-reminder-up/trpc/routers/_app";

type MoneyOutputs = inferRouterOutputs<AppRouter>["officer"]["money"];

// The backend's own "@/..." imports don't resolve from the app, so some inferred outputs come out as `any`.
// When that happens, fall back to the same shape spelled out from the backend's pure types.
// (Tuple-wrapped check: the usual `0 extends 1 & T` test misses the unresolved-import `any`.)
type OrElse<T, Fallback> = [T] extends [{ readonly __surelyNotAKey__: "money-types-probe" }] ? Fallback : T;

export type { LedgerEntry, LedgerSale, Purpose } from "../../../feed-reminder-up/modules/money/lib/ledger";

/** One statement row of the farmer detail: `{ entry, amount, balanceAfter }`, newest first. */
export type FarmerRow = OrElse<MoneyOutputs["farmer"]["rows"][number], { entry: LedgerEntry; amount: number; balanceAfter: number }>;

/** One history row of an entry (`farmer.logs[entryId]`), newest first. */
export type LogRow = OrElse<
    MoneyOutputs["farmer"]["logs"][string][number],
    { kind: string; reason: string | null; changedAt: Date; changedByName: string | null }
>;

/** A sale offered by `availableSales`. */
export type AvailableSale = OrElse<
    MoneyOutputs["availableSales"][number],
    {
        saleEventId: string; saleDate: Date; kg: number; amount: number; saleType: string;
        cycleName: string | null; doc: number | null; olderThanCutoff: boolean; inThisEntry: boolean;
    }
>;

/** A branch suggestion from `branches`. */
export type BranchSuggestion = { name: string };
