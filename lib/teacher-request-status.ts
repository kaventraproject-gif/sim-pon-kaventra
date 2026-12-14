export const teacherRequestMenu = 'Pengajuan Izin dan Pengajar Pengganti';
export const waitingForSubstitute = 'Menunggu Konfirmasi Pengganti';
export const rejectedBySubstitute = 'Ditolak Pengganti';
export const waitingForAdmin = 'Menunggu Persetujuan';

type RequestStatus = {status:string;type:string;substituteId?:string;substituteResponse?:string};

export function isAwaitingAdmin(request: RequestStatus) {
 return ['Menunggu',waitingForAdmin].includes(request.status) && !isAwaitingSubstitute(request);
}

export function isAwaitingSubstitute(request: RequestStatus) {
 return request.status===waitingForSubstitute || (['Menunggu',waitingForAdmin].includes(request.status) &&
  request.type==='Guru pengganti' && Boolean(request.substituteId) && !request.substituteResponse);
}

export function teacherRequestStatus(request: RequestStatus) {
 if(isAwaitingSubstitute(request))return waitingForSubstitute;
 return request.status==='Menunggu'?waitingForAdmin:request.status;
}
 
export function canChangeSubstitute(request:RequestStatus) {
 return request.type==='Guru pengganti'&&(isAwaitingSubstitute(request)||isAwaitingAdmin(request));
}

export function newestTeacherRequests<T extends {submittedAt?:string}>(requests:readonly T[]) {
 return [...requests].reverse().sort((a,b)=>(b.submittedAt||'').localeCompare(a.submittedAt||''));
}

export function teacherRequestNoticeKey(request:RequestStatus & {id:string;submittedAt?:string;substituteRespondedAt?:string;reviewedAt?:string}) {
 return [request.id,teacherRequestStatus(request),request.reviewedAt||request.substituteRespondedAt||request.submittedAt||'',request.substituteId||''].join('|');
}
