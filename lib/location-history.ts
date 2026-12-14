import { jakartaDate, leaveStatuses } from './operations';

export type LocationHistoryFilters = {
  kind: string;
  status: string;
  period: string;
  start: string;
  end: string;
};

export const emptyLocationFilters: LocationHistoryFilters = {kind:'',status:'',period:'',start:'',end:''};

export function locationHistoryType(status: string) {
  return leaveStatuses.some(value=>value===status) ? status : 'Lokasi';
}

export function positionRecorder(row: {recorderName?: unknown; recordedBy?: unknown; approver?: unknown}) {
  if (typeof row.recorderName === 'string' && row.recorderName.trim()) return row.recorderName;
  return row.recordedBy && typeof row.approver === 'string' ? row.approver : '';
}

export function locationHistoryRange(filters: LocationHistoryFilters, today: string) {
  if (filters.period === 'today') return {start:today,end:today};
  if (filters.period === 'week') {
    const date=new Date(today+'T12:00:00Z');
    date.setUTCDate(date.getUTCDate()-6);
    return {start:jakartaDate(date),end:today};
  }
  if (filters.period === 'month') return {start:today.slice(0,7)+'-01',end:today};
  return filters.period === 'custom' ? {start:filters.start,end:filters.end} : {start:'',end:''};
}

export function filterLocationRecords<T extends {status:string;date:string}>(
  records: readonly T[], filters: LocationHistoryFilters, today: string,
) {
  const {start,end}=locationHistoryRange(filters,today);
  return records.filter(row=>
    (!filters.kind||locationHistoryType(row.status)===filters.kind)&&
    (!filters.status||row.status===filters.status)&&
    (!start||row.date>=start)&&(!end||row.date<=end));
}
