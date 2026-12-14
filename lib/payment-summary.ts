export type PaymentAmounts = {amount:number; paid:number};

const rupiah = new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',minimumFractionDigits:0,maximumFractionDigits:2});
export const paymentMoney = (value:number) => rupiah.format(value);
const cents = (value:number) => Math.round(value*100);

export function paymentBalance({amount,paid}: PaymentAmounts) {
  return Math.max(0,cents(amount)-cents(paid))/100;
}

export function paymentStatus(record: PaymentAmounts) {
  if (paymentBalance(record) === 0) return 'Lunas';
  return record.paid > 0 ? 'Dibayar sebagian' : 'Belum dibayar';
}

export function summarizePayments(records: readonly PaymentAmounts[]) {
  let amount=0, paid=0, remaining=0, outstanding=0;
  for (const record of records) {
    const billed=cents(record.amount), received=cents(record.paid);
    amount+=billed;
    paid+=received;
    const balance=Math.max(0,billed-received);
    remaining+=balance;
    if (balance>0) outstanding++;
  }
  return {amount:amount/100,paid:paid/100,remaining:remaining/100,outstanding};
}

export type StudentPayment = PaymentAmounts & {id:string; studentId:string; month:string};

export function groupStudentPayments(records: readonly StudentPayment[]) {
  const grouped=new Map<string,StudentPayment[]>();
  for (const record of records) {
    const group=grouped.get(record.studentId);
    if (group) group.push(record);
    else grouped.set(record.studentId,[record]);
  }
  return Array.from(grouped,([studentId,invoices])=>({studentId,records:invoices,...summarizePayments(invoices)}));
}
