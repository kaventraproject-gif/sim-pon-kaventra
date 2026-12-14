'use client';

import { useId, useState } from 'react';
import { rankSearch, type SearchEntry } from '../lib/search';

export default function SearchBox<T>({entries,value,onChange,onSelect,label,emptyMessage}:{
  entries:SearchEntry<T>[]; value:string; onChange:(value:string)=>void; onSelect?:(entry:SearchEntry<T>)=>void; label:string; emptyMessage?:string;
}) {
  const id = useId();
  const [open,setOpen] = useState(false);
  const [active,setActive] = useState(-1);
  const results = value.trim() && open ? rankSearch(entries,value).slice(0,7) : [];
  const options = Array.isArray(results) ? results : [];
  function choose(index:number) {
    const option = options[index];
    if (!option) return;
    if (onSelect) onSelect(option);
    else onChange(option.ids?.[0] || option.label);
    setOpen(false);
    setActive(-1);
  }
  return <div className="record-search">
    <input type="search" role="combobox" aria-label={label} placeholder={label}
      aria-expanded={options.length>0} aria-controls={id} aria-autocomplete="list"
      aria-activedescendant={options[active] ? id+'-'+active : undefined}
      value={value} autoComplete="off" onFocus={()=>setOpen(true)} onBlur={()=>setOpen(false)}
      onChange={e=>{onChange(e.target.value);setActive(-1);setOpen(true)}}
      onKeyDown={e=>{
        if(e.key==='Escape'){setOpen(false);setActive(-1);}
        if(e.key==='ArrowDown'||e.key==='ArrowUp'){
          e.preventDefault();setOpen(true);
          if(options.length)setActive(index=>e.key==='ArrowDown'?(index+1)%options.length:index<0?options.length-1:(index-1+options.length)%options.length);
        }
        if(e.key==='Enter'&&options.length){e.preventDefault();choose(active<0?0:active);}
      }}/>
    {open&&value.trim()&&!options.length&&emptyMessage&&<small className="record-search-empty" role="status">{emptyMessage}</small>}
    {options.length>0&&<ul id={id} role="listbox" aria-label="Saran pencarian">
      {options.map((option,index)=><li key={index} id={id+'-'+index} role="option" aria-selected={active===index}
        onMouseDown={e=>e.preventDefault()} onClick={()=>choose(index)}>
        <strong>{option.label}</strong>{option.detail&&<small>{option.detail}</small>}
      </li>)}
    </ul>}
  </div>;
}
