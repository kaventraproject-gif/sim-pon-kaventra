export function roomNameKey(name:string) {
 return name.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
}

type RoomChange = {date:string;classId?:string;room?:string;newClassId?:string;newRoom?:string};

export function changeStudentRoom(student:{room?:string;classId?:string;history?:RoomChange[]},room:string) {
 student.history=[...(Array.isArray(student.history)?student.history:[]),{
  date:new Date().toISOString(),classId:student.classId,room:student.room,newClassId:student.classId,newRoom:room,
 }];
 student.room=room;
}
