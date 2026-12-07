import { useSearchParams } from 'react-router-dom';
import { reportId } from './dashboardLinks.js';
import MyDashboard from './MyDashboard.jsx';

export default function Dashboard({ account }) {
  const [query] = useSearchParams();
  return (
    <div className="shell py-9 sm:py-12">
      <MyDashboard requested={reportId(query.get('report'))} accountId={account.id} />
    </div>
  );
}
