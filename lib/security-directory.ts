export type SecurityStaff={id:string;name:string;nik:string;nick:string;phone:string;address:string;email:string;responsibility:string};

export function securityRecord(value:unknown):SecurityStaff|null {
 if(!value||typeof value!=='object')return null;
 const item=value as Partial<SecurityStaff>;
 const field=(key:keyof SecurityStaff,max:number)=>typeof item[key]==='string'?item[key]!.trim().slice(0,max):'';
 const id=field('id',100),name=field('name',120),nik=field('nik',100),nick=field('nick',100).toLowerCase();
 const email=field('email',100);
 if(!id||!name||! /^[a-z0-9_.-]{3,100}$/i.test(nik)||! /^[a-z0-9_.-]{3,100}$/.test(nick)||
  nick.startsWith('user-')||(email&&! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))return null;
 return {id,name,nik,nick,email,phone:field('phone',40),address:field('address',300),responsibility:field('responsibility',120)};
}
