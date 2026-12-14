'use client';

import {useState} from 'react';
import SearchBox from './search-box';
import type {SearchEntry} from '../lib/search';

type StudentChoice = {id:string;name:string;room?:string};

export default function DisciplineStudentSearch({entries}: {entries:SearchEntry<StudentChoice>[]}) {
  const [query,setQuery]=useState('');
  const [student,setStudent]=useState<SearchEntry<StudentChoice>|null>(null);

  return <div className="discipline-student-search full">
    <span className="discipline-student-label">Santri</span>
    <SearchBox entries={entries} label="Cari nama, NIS, kelas, atau kamar" value={query}
      emptyMessage="Santri tidak ditemukan." onChange={value=>{setQuery(value);setStudent(null);}}
      onSelect={entry=>{setStudent(entry);setQuery(entry.label);}}/>
    <input type="hidden" name="studentId" value={student?.row.id||''}/>
    <p aria-live="polite">{student?.detail||'Pilih santri dari saran pencarian.'}</p>
  </div>;
}
