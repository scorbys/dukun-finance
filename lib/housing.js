export const housingPlan = {status:'Rencana 2027', description:'Pemerintah menyiapkan KPR bersubsidi berbunga 6%; rincian kelayakan dan jangka waktu subsidi perlu keputusan resmi terbaru.', source:'https://www.ekon.go.id/publikasi/detail/7201/ekonomi-indonesia-triwulan-iii-2026-tumbuh-547-fundamental-kuat-jaga-momentum-pertumbuhan', caveat:'Kalkulator adalah simulasi bunga tetap untuk seluruh tenor, bukan penawaran atau kepastian subsidi; biaya lain dan perubahan bunga tidak dihitung.'};
export function calculateHousing({price, downPaymentPercent, annualRatePercent, years, income}) {
 if (![price,downPaymentPercent,annualRatePercent,years].every(Number.isFinite) || price <= 0 || downPaymentPercent < 0 || downPaymentPercent > 100 || annualRatePercent < 0 || annualRatePercent > 100 || years <= 0 || years > 50 || !Number.isInteger(years*12)) throw Object.assign(new Error('Masukan simulasi KPR tidak valid'),{status:400});
 const downPayment=price*downPaymentPercent/100, principal=price-downPayment, months=years*12, rate=annualRatePercent/1200;
 const monthly=rate ? principal*rate/(1-(1+rate)**(-months)) : principal/months;
 const repayment=monthly*months;
 const available = Number.isFinite(income) && income > 0 && downPaymentPercent < 100;
 const maximumPrincipal = available ? (income * .35) * (rate ? (1 - (1 + rate) ** (-months)) / rate : months) : null;
 const maximumHousePrice = maximumPrincipal == null ? null : maximumPrincipal / (1 - downPaymentPercent / 100);
 return {principal,downPayment,monthly,repayment,totalInterest:repayment-principal,totalPaid:repayment+downPayment,minimumIncome30:monthly/0.30,minimumIncome35:monthly/0.35, maximumHousePrice, caveat:housingPlan.caveat};
}
