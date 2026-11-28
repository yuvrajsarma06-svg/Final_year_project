import { useEffect, useRef, useState } from 'react';
import { DashboardPages } from './DashboardPages.jsx';
import { dispatchDashboardAction } from './dashboardActions.js';
import { createDashboardController } from './dashboardController.js';

export default function App() {
  const controller = useRef(null);
  const [analytics, setAnalytics] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    controller.current = createDashboardController({
      onAnalyticsUpdate: setAnalytics,
      onComparisonUpdate: setComparison,
      onConnectionChange: setConnected,
    });
    return () => {
      controller.current?.dispose();
      controller.current = null;
    };
  }, []);

  function dispatchAction(event, attribute) {
    dispatchDashboardAction(event, attribute, controller.current?.actions || {});
  }

  return (
    <div
      id="dashboard-root"
      style={{ display: 'contents' }}
      onClick={(event) => dispatchAction(event, 'data-action')}
      onChange={(event) => dispatchAction(event, 'data-change')}
    >
      <DashboardPages
        analytics={analytics}
        comparison={comparison}
        connected={connected}
        onRunComparison={() => controller.current?.actions.startAnalyticsComparison()}
      />
    </div>
  );
}
