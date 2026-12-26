export type SaleOrderMessageItem = {
    farmer: { name: string; location?: string | null; mobile?: string | null };
    totalWeight?: number | string | null;
    totalDoc?: number | string | null;
    avgWeight?: number | string | null;
    age?: number | string | null;
};

/** Builds the shareable sale order text. Each farm's average weight is marked "(+-)". */
export function saleOrderMessage(o: {
    dateStr: string;
    branchName?: string | null;
    items: SaleOrderMessageItem[];
}): string {
    let text = `Date:  ${o.dateStr}\n`;
    text += `Broiler Sale Plan for ${o.branchName || "___"} Branch\n\n`;

    let farmCounter = 1;
    let grandTotalWeight = 0;
    let grandTotalDoc = 0;

    o.items.forEach((item) => {
        const weight = Number(item.totalWeight) || 0;
        const doc = Number(item.totalDoc) || 0;
        if (doc <= 0 && weight <= 0) return;

        text += `${farmCounter}. ${item.farmer.name} \n`;
        if (item.farmer.location) text += `Location: ${item.farmer.location} \n`;
        text += `Total: ${weight} kg.\n`;
        text += `Total: ${doc} PCs \n`;
        if (item.avgWeight) text += `Avg: ${item.avgWeight}kg (+-) \n`;
        if (Number(item.age) > 0) text += `Age: ${item.age} days\n`;
        if (item.farmer.mobile) {
            let formattedMobile = item.farmer.mobile;
            if (formattedMobile.startsWith("0")) {
                formattedMobile = "+880 " + formattedMobile.substring(1);
            }
            text += `Mobile:  ${formattedMobile}\n`;
        }
        text += `\n`;

        grandTotalWeight += weight;
        grandTotalDoc += doc;
        farmCounter++;
    });

    text += `\nTotal Weight: ${grandTotalWeight} kg  \n`;
    text += `Total Birds : ${grandTotalDoc} PCs \n`;
    text += `\nThanks`;

    return text;
}
