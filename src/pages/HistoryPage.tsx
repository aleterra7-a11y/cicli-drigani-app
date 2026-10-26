import React from 'react';
import GlobalHistory from '../components/GlobalHistory';
import { useData } from '../contexts/DataContext';
import { useViewNavigate } from '../lib/routes';

const HistoryPage: React.FC = () => {
  const { logs } = useData();
  const go = useViewNavigate();
  return <GlobalHistory logs={logs} onNavigate={go} />;
};

export default HistoryPage;
