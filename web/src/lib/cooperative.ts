export function calculateCooperative(principal: number, rate: number, months: number, turnover: number, days: number, margin: number) {
  const interest = rate / 1200;
  const monthly = Number.isFinite(principal) && principal > 0 && Number.isFinite(rate) && rate >= 0 && Number.isInteger(months) && months > 0
    ? (interest ? principal * interest / (1 - (1 + interest) ** -months) : principal / months) : null;
  const profit = Number.isFinite(turnover) && turnover >= 0 && Number.isInteger(days) && days >= 0 && days <= 31 && Number.isFinite(margin) && margin >= 0 && margin <= 100
    ? turnover * days * margin / 100 : null;
  return { monthly, profit, ratio: monthly && profit !== null ? profit / monthly : null, principalMonths: principal > 0 && profit ? principal / profit : null };
}
