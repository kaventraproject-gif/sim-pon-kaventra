import { GraduationCap, Users } from 'lucide-react';

import { isActiveStudent } from '../lib/student-profile';

type Student = { gender?: string; status?: string };

function summarize(group: Student[]) {
  const boys = group.filter(student => student.gender === 'Laki-laki').length;
  const girls = group.filter(student => student.gender === 'Perempuan').length;
  return { total: group.length, boys, girls, unknown: group.length - boys - girls };
}

export default function StudentComposition({ students }: { students: Student[] }) {
  const active = summarize(students.filter(student => isActiveStudent(student.status)));
  const alumni = summarize(students.filter(student => student.status === 'Alumni'));
  const boysEnd = active.total ? 100 * active.boys / active.total : 0;
  const girlsEnd = active.total ? 100 * (active.boys + active.girls) / active.total : 0;

  return <section className="glass status-panel composition-card" aria-label="Komposisi Santri">
    <header className="composition-header">
      <div><h3>Komposisi Santri</h3><small>Santri aktif</small></div>
      <span className="composition-icon"><Users size={18} aria-hidden="true"/></span>
    </header>

    <div className="donut composition-ring" style={{ background: active.total
      ? `conic-gradient(#168569 0 ${boysEnd}%, #b96b86 ${boysEnd}% ${girlsEnd}%, #9b9b89 ${girlsEnd}% 100%)`
      : '#9b9b89' }}>
      <div><strong>{active.total}</strong><small>Total aktif</small></div>
    </div>

    <dl className="composition-metrics">
      <div><dt><i className="composition-dot putra"/>Putra</dt><dd>{active.boys}</dd></div>
      <div><dt><i className="composition-dot putri"/>Putri</dt><dd>{active.girls}</dd></div>
      {active.unknown > 0 && <div className="composition-unknown"><dt>Jenis kelamin belum diisi</dt><dd>{active.unknown}</dd></div>}
    </dl>

    <section className="composition-alumni" aria-label="Rekap alumni">
      <header className="composition-header">
        <h4><GraduationCap size={18} aria-hidden="true"/>Alumni</h4>
        <span className="composition-total">{alumni.total} total</span>
      </header>
      <dl className="composition-metrics">
        <div><dt>Putra</dt><dd>{alumni.boys}</dd></div>
        <div><dt>Putri</dt><dd>{alumni.girls}</dd></div>
        {alumni.unknown > 0 && <div className="composition-unknown"><dt>Jenis kelamin belum diisi</dt><dd>{alumni.unknown}</dd></div>}
      </dl>
    </section>
  </section>;
}
