import type { Campaign, CampaignBenefit, FinanceData } from "./finance";

export function normalizeName(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("es").replace(/\s+/g, " ");
}

export function isPersonalIncome(campaign: Campaign) {
  return campaign.incomeType === "personal";
}

export function brandRanking(campaigns: Campaign[], paymentPeriod?: string, throughDate?: string) {
  const brands = new Map<string, { brand: string; received: number; agreed: number; count: number }>();
  for (const campaign of campaigns) {
    if (isPersonalIncome(campaign) || isBarterCampaign(campaign) || campaign.value <= 0) continue;
    const payments = campaign.payments.filter((payment) => (!paymentPeriod || payment.date.startsWith(paymentPeriod)) && (!throughDate || payment.date <= throughDate));
    if (paymentPeriod && !payments.some((payment) => payment.amount > 0)) continue;
    const key = normalizeName(campaign.brand);
    const row = brands.get(key) ?? { brand: campaign.brand.trim() || "Sin marca", received: 0, agreed: 0, count: 0 };
    row.received += payments.reduce((sum, payment) => sum + payment.amount, 0);
    row.agreed += campaign.value;
    row.count += 1;
    brands.set(key, row);
  }
  return [...brands.values()].sort((a, b) => b.received - a.received || b.agreed - a.agreed || a.brand.localeCompare(b.brand));
}

export function previousPendingCampaigns(campaigns: Campaign[], selectedPeriod: string) {
  return campaigns.filter((campaign) => !isBarterCampaign(campaign)).map((campaign) => ({
    campaign,
    pending: Math.max(campaign.value - campaign.payments.reduce((sum, payment) => sum + payment.amount, 0), 0),
    period: campaign.month ?? campaign.dueDate.slice(0, 7),
  })).filter((item) => item.period < selectedPeriod && item.pending > 0)
    .sort((a, b) => a.campaign.dueDate.localeCompare(b.campaign.dueDate));
}

export type FinanceArea = "finances" | "content";

export function selectFinanceArea(data: FinanceData, area: FinanceArea): FinanceData {
  const content = area === "content";
  return {
    ...data,
    campaigns: data.campaigns.filter((campaign) => isPersonalIncome(campaign) !== content),
    bills: content ? [] : data.bills,
    expenses: content ? [] : data.expenses,
  };
}

export function campaignsByBrand(campaigns: Campaign[]) {
  const brands = new Map<string, { id: string; name: string; campaigns: Campaign[] }>();
  for (const campaign of campaigns) {
    if (isPersonalIncome(campaign)) continue;
    const id = `brand:${normalizeName(campaign.brand)}`;
    const brand = brands.get(id) ?? { id, name: campaign.brand.trim() || "Sin marca", campaigns: [] };
    brand.campaigns.push(campaign);
    brands.set(id, brand);
  }
  return [...brands.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export function dashboardSummary(data: FinanceData, year: number, month?: string) {
  const prefix = month ? `${year}-${month}` : `${year}-`;
  const selected = data.campaigns.filter((campaign) => (campaign.month ?? campaign.dueDate.slice(0, 7)).startsWith(prefix));
  const campaigns = selected.filter((campaign) => !isBarterCampaign(campaign));
  const contentCampaigns = selected.filter((campaign) => !isPersonalIncome(campaign));
  const salaries = campaigns.filter(isPersonalIncome);
  const brandCampaigns = campaigns.filter((campaign) => !isPersonalIncome(campaign));
  const generated = campaigns.reduce((sum, campaign) => sum + campaign.value, 0);
  const received = campaigns.reduce((sum, campaign) => sum + campaign.payments.reduce((total, payment) => total + payment.amount, 0), 0);
  const pending = campaigns.reduce((sum, campaign) => sum + Math.max(campaign.value - campaign.payments.reduce((total, payment) => total + payment.amount, 0), 0), 0);
  const bills = data.bills.filter((bill) => bill.dueDate.startsWith(prefix));
  const extras = data.expenses.filter((expense) => expense.date.startsWith(prefix));
  const expenses = bills.filter((bill) => bill.paid).reduce((sum, bill) => sum + bill.amount, 0) + extras.filter((expense) => expense.status === "Comprado").reduce((sum, expense) => sum + expense.amount, 0);
  const pendingExpenses = bills.filter((bill) => !bill.paid).reduce((sum, bill) => sum + bill.amount, 0) + extras.filter((expense) => expense.status === "Pendiente").reduce((sum, expense) => sum + expense.amount, 0);
  return { generated, received, pending, expenses, pendingExpenses, balance: received - expenses, salaries, brandCampaigns, contentCampaigns, benefits: benefitSummary(contentCampaigns) };
}

export function collaborationKind(campaign: Pick<Campaign, "collaborationType">): "paid" | "barter" | "mixed" | "video" {
  const type = normalizeName(campaign.collaborationType ?? "Paga");
  return type === "canje" ? "barter" : type === "paga y canje" || type === "mixta" ? "mixed" : type === "por video" ? "video" : "paid";
}

export function isBarterCampaign(campaign: Pick<Campaign, "collaborationType">) {
  return collaborationKind(campaign) === "barter";
}

export function validateCampaignBenefit(campaign: Campaign) {
  const benefit = campaign.benefit;
  if (benefit == null) return true; // Old records can be completed later without rewriting their history.
  if (collaborationKind(campaign) === "paid" || collaborationKind(campaign) === "video" || typeof benefit !== "object" || typeof benefit.description !== "string" || !benefit.description.trim() || typeof benefit.received !== "boolean") return false;
  if (isBarterCampaign(campaign) && (campaign.value !== 0 || campaign.currency === "USD" || campaign.payments.length > 0)) return false;
  if (benefit.kind === "products") return Number.isSafeInteger(benefit.quantity) && benefit.quantity > 0 && !("amount" in benefit) && !("value" in benefit) && !("usedAmount" in benefit);
  if (benefit.kind !== "voucher" || !Number.isSafeInteger(benefit.amount) || benefit.amount <= 0 || !Number.isSafeInteger(benefit.usedAmount) || benefit.usedAmount < 0 || benefit.usedAmount > benefit.amount || (!benefit.received && benefit.usedAmount > 0)) return false;
  if (benefit.expiresOn) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(benefit.expiresOn)) return false;
    const date = new Date(`${benefit.expiresOn}T00:00:00Z`);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== benefit.expiresOn) return false;
  }
  return true;
}

export function isBarterComplete(campaign: Campaign) {
  return campaign.status === "Realizado" && Boolean(campaign.benefit?.received) && (campaign.benefit?.kind !== "voucher" || campaign.benefit.usedAmount >= campaign.benefit.amount);
}

export function resetBenefit(benefit?: CampaignBenefit): CampaignBenefit | undefined {
  return !benefit ? undefined : benefit.kind === "voucher" ? { ...benefit, received: false, usedAmount: 0 } : { ...benefit, received: false };
}

export function applyVoucherUsage(campaign: Campaign, amount: number): CampaignBenefit {
  const benefit = campaign.benefit;
  if (benefit?.kind !== "voucher" || !benefit.received || !Number.isSafeInteger(amount) || amount <= 0 || benefit.usedAmount + amount > benefit.amount) throw new Error("El uso debe ser mayor que cero y no superar el saldo del bono recibido");
  return { ...benefit, usedAmount: benefit.usedAmount + amount };
}

export function benefitSummary(campaigns: Campaign[]) {
  const collaborations = campaigns.filter((campaign) => !isPersonalIncome(campaign) && collaborationKind(campaign) !== "paid");
  return {
    count: collaborations.length,
    received: collaborations.filter((campaign) => campaign.benefit?.received).length,
    pending: collaborations.filter((campaign) => !campaign.benefit?.received).length,
    withoutDate: collaborations.filter((campaign) => !campaign.contentDueDate && campaign.status !== "Realizado").length,
    products: collaborations.reduce((sum, campaign) => sum + (campaign.benefit?.kind === "products" && campaign.benefit.received ? campaign.benefit.quantity : 0), 0),
    voucherBalance: collaborations.reduce((sum, campaign) => sum + (campaign.benefit?.kind === "voucher" && campaign.benefit.received ? campaign.benefit.amount - campaign.benefit.usedAmount : 0), 0),
  };
}
