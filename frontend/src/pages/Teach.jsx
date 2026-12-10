import { useState } from 'react';
import { PageHeader, Segmented } from '../components/ui/kit';
import Roster from '../components/school/Roster';
import Banks from '../components/school/Banks';
import Results from '../components/school/Results';
import useAuthStore from '../store/authStore';

// Teacher workspace: roster, approved question banks, department results.
export default function Teach() {
  const [tab, setTab] = useState('banks');
  const school = useAuthStore((s) => s.profile?.school);
  return (
    <div className="p-5 sm:p-8">
      <PageHeader title="Teach" sub={school?.schoolName ? `${school.schoolName}. Students only see questions you have approved.` : 'Students only see questions you have approved.'}>
        <Segmented
          className="print:hidden"
          value={tab}
          onChange={setTab}
          options={[['banks', 'Question banks'], ['students', 'Students'], ['results', 'Results']]}
        />
      </PageHeader>
      <div className="mt-6">
        {tab === 'banks' && <Banks />}
        {tab === 'students' && <Roster />}
        {tab === 'results' && <Results />}
      </div>
    </div>
  );
}
