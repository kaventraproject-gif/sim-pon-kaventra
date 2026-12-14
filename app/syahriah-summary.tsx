'use client';

import {Fragment,useId,useState} from 'react';
import {ChevronDown,CircleCheck,Clock3,ReceiptText} from 'lucide-react';
import {groupStudentPayments,paymentBalance,paymentMoney,paymentStatus,summarizePayments,type StudentPayment} from '../lib/payment-summary';
import SearchBox from './search-box';
import {rankSearch} from '../lib/search';

type PaymentView = 'total'|'paid'|'balance';
const labels:Record<PaymentView,string>={total:'Semua tagihan',paid:'Santri yang sudah membayar',balance:'Santri dengan sisa tagihan'};

export default function SyahriahSummary({records,students}: {
  records:readonly StudentPayment[];
  students:readonly {id:string;name:string}[];
}) {
  const panelId=useId();
  const [view,setView]=useState<PaymentView|null>(null);
  const [query,setQuery]=useState('');
  const [expandedStudent,setExpandedStudent]=useState<string|null>(null);
  const {amount,paid,remaining,outstanding}=summarizePayments(records);
  const metrics = [
    {key:'total',label:'Total tagihan',value:amount,icon:ReceiptText,detail:records.length+' tagihan tercatat'},
    {key:'paid',label:'Sudah dibayar',value:paid,icon:CircleCheck,detail:'Termasuk pembayaran sebagian'},
    {key:'balance',label:'Sisa tagihan',value:remaining,icon:Clock3,detail:!records.length?'Belum ada tagihan':
      outstanding?outstanding+' tagihan masih bersisa':'Semua tagihan lunas'},
  ] as const;
  const studentById=new Map(students.map(student=>[student.id,student.name]));
  const entries=view?groupStudentPayments(records).filter(group=>
    view==='total'||(view==='paid'?group.paid>0:group.remaining>0)
  ).map(group=>({
    row:group,label:studentById.get(group.studentId)||'Nama tidak tersedia',
    ids:[group.studentId],detail:'NIS '+group.studentId,
  })).sort((a,b)=>(view==='balance'?b.row.remaining-a.row.remaining:0)||a.label.localeCompare(b.label,'id')):[];
  const matches=rankSearch(entries,query);

  return <>
    <div className="syahriah-summary" role="group" aria-label="Ringkasan tagihan Sahriyah">
      {metrics.map(({key,label,value,icon:Icon,detail})=><button type="button" className={'syahriah-metric syahriah-metric-'+key} key={key}
        aria-expanded={view===key} aria-controls={panelId} onClick={()=>{setView(view===key?null:key);setQuery('');setExpandedStudent(null);}}>
        <span className="syahriah-metric-header"><span>{label}</span><span className="syahriah-metric-icon"><Icon size={18} aria-hidden="true"/></span></span>
        <span className="syahriah-metric-value"><strong aria-live="polite">{paymentMoney(value)}</strong><small>{detail}</small></span>
        <ChevronDown size={18} className="syahriah-metric-chevron" aria-hidden="true"/>
      </button>)}
    </div>
    <section id={panelId} className="syahriah-breakdown" hidden={!view} aria-labelledby={panelId+'-title'}>
      {view&&<>
        <h3 id={panelId+'-title'}>{labels[view]}</h3>
        <div className="syahriah-breakdown-tools">
          <SearchBox key={view} entries={entries} label="Cari nama atau NIS pada rincian Sahriyah" value={query}
            onChange={value=>{setQuery(value);setExpandedStudent(null);}} onSelect={entry=>{setQuery(entry.row.studentId);setExpandedStudent(entry.row.studentId);}}/>
          <span role="status">{matches.length} santri</span>
        </div>
        {matches.length?<div className="table-scroll syahriah-breakdown-table" tabIndex={0} role="region" aria-label="Rincian tagihan per santri">
          <table>
            <thead><tr><th scope="col">Santri</th><th scope="col">Total tagihan</th><th scope="col">Sudah dibayar</th><th scope="col">Sisa tagihan</th><th scope="col">Rincian</th></tr></thead>
            <tbody>{matches.map(({row,label,detail},index)=>{
              const open=expandedStudent===row.studentId;
              const itemId=panelId+'-months-'+index;
              return <Fragment key={row.studentId}>
                <tr>
                  <th scope="row"><b>{label}</b><small>{detail}</small></th>
                  <td>{paymentMoney(row.amount)}</td><td>{paymentMoney(row.paid)}</td>
                  <td><strong className={row.remaining?'syahriah-unpaid':''}>{paymentMoney(row.remaining)}</strong></td>
                  <td><button type="button" className="btn" aria-expanded={open} aria-controls={itemId}
                    aria-label={(open?'Tutup rincian ':'Lihat rincian ')+label} onClick={()=>setExpandedStudent(open?null:row.studentId)}>
                    {open?'Tutup':'Lihat per bulan'}
                  </button></td>
                </tr>
                <tr id={itemId} hidden={!open} className="syahriah-month-detail">
                  <td colSpan={5}>{open&&<ul aria-label={'Riwayat bulanan '+label}>
                    {row.records.slice().sort((a,b)=>String(b.month||'').localeCompare(String(a.month||''))).map(invoice=><li key={invoice.id}>
                      <b>{invoice.month||'Bulan belum tercatat'}</b><span>{paymentStatus(invoice)}</span>
                      <span>Tagihan {paymentMoney(invoice.amount)}</span>
                      <span>Dibayar {paymentMoney(invoice.paid)}</span>
                      <span>Sisa {paymentMoney(paymentBalance(invoice))}</span>
                    </li>)}
                  </ul>}</td>
                </tr>
              </Fragment>;
            })}</tbody>
          </table>
        </div>:<p className="empty">{query?'Tidak ada santri yang cocok.':view==='balance'?'Tidak ada sisa tagihan.':
          view==='paid'?'Belum ada pembayaran tercatat.':'Belum ada tagihan tercatat.'}</p>}
      </>}
    </section>
  </>;
}
