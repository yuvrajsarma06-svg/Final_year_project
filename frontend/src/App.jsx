import { useEffect, useRef, useState } from 'react';
import parse from 'html-react-parser';
import headerMarkup from './Header.html?raw';
import landingMarkup from './LandingPage.html?raw';
import comparisonMarkup from './ComparisonPage.html?raw';
import simulationMarkup from './SimulationPage.html?raw';
import yoloMarkup from './YoloPage.html?raw';
import AnalyticsPage from './AnalyticsPage.jsx';
import { createDashboardController } from './dashboardController.js';

function PageMarkup({ markup }) {
  return <>{parse(markup.replace(/\r/g, ''))}</>;
}

function Header() {
  return <PageMarkup markup={headerMarkup} />;
}

function LandingPage() {
  return <PageMarkup markup={landingMarkup} />;
}

function ComparisonPage() {
  return <PageMarkup markup={comparisonMarkup} />;
}

function SimulationPage() {
  return <PageMarkup markup={simulationMarkup} />;
}

function YoloPage() {
  return <PageMarkup markup={yoloMarkup} />;
}

function parseArgument(value, target) {
  const argument = value.trim();
  if (argument === 'this') return target;
  if (/^(['"]).*\1$/.test(argument)) return argument.slice(1, -1);
  if (/^-?\d+(\.\d+)?$/.test(argument)) return Number(argument);
  throw new Error(`Unsupported dashboard action argument: ${argument}`);
}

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
    const target = event.target.closest(`[${attribute}]`);
    if (!target) return;

    const expression = target.getAttribute(attribute);
    const match = expression.match(/^([A-Za-z_$][\w$]*)\((.*)\)$/);
    if (!match) throw new Error(`Invalid dashboard action: ${expression}`);

    const [, name, rawArguments] = match;
    const action = controller.current?.actions[name];
    if (typeof action !== 'function') throw new Error(`Unknown dashboard action: ${name}`);

    const args = rawArguments.trim()
      ? rawArguments.split(',').map((value) => parseArgument(value, target))
      : [];
    action(...args);
  }

  return (
    <div
      id="dashboard-root"
      style={{ display: 'contents' }}
      onClick={(event) => dispatchAction(event, 'data-action')}
      onChange={(event) => dispatchAction(event, 'data-change')}
    >
      <Header />
      <LandingPage />
      <ComparisonPage />
      <SimulationPage />
      <YoloPage />
      <AnalyticsPage
        analytics={analytics}
        comparison={comparison}
        connected={connected}
        onRunComparison={() => controller.current?.actions.startAnalyticsComparison()}
      />
    </div>
  );
}
